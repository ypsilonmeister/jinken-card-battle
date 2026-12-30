'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'../..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp'};
(async()=>{
  const server=http.createServer((req,res)=>{
    const f=path.resolve(ROOT,'.'+new URL(req.url,'http://localhost').pathname);
    const file=f===ROOT?path.join(ROOT,'index.html'):f;
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
    res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/';
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const errors=[];
  async function create(mobile){
    const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:800},isMobile:mobile,hasTouch:mobile});
    await c.addInitScript(()=>{
      // Observe the actual DataChannel payload, not a model of the transport.
      window.__wire=[];window.__channel=null;
      const rand=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=a=>{if(a instanceof Uint32Array&&a.length===1){a[0]=73;return a;}return rand(a);};
      const original=RTCDataChannel.prototype.send;
      RTCDataChannel.prototype.send=function(value){window.__channel=this;window.__wire.push(JSON.parse(value));return original.call(this,value);};
    });
    const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);await p.locator('#lanOpenBtn').waitFor({state:'visible'});
    return {c,p};
  }
  async function connect(host,guest,qr=false){
    const a=host.p,b=guest.p;
    await a.locator('#lanOpenBtn').click();await b.locator('#lanOpenBtn').click();
    await a.locator('#lanHost').click();await b.locator('#lanJoin').click();
    await a.waitForFunction(()=>document.querySelector('#lanOutput').value.startsWith('CB-LAN1.'));
    const offer=await a.locator('#lanOutput').inputValue();
    await b.locator('#lanInput').fill('not a code');await b.locator('#lanApply').click();
    assert.match(await b.locator('#lanStatus').innerText(),/コード/);
    if(qr){
      // Use the actual rendered QR pixels (not the code string) through the game
      // camera pipeline. Only replace the hardware camera with a MediaStream.
      const transfer=async(src,dst)=>{
        const png=(await src.locator('#lanQrPicture canvas').screenshot()).toString('base64');
        await dst.evaluate(async png=>{
          const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=canvas.height=640;
          const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
          const draw=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,640,640);ctx.drawImage(img,64,64,512,512);};
          draw();
          Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
            const stream=canvas.captureStream(15);const track=window.__cameraTrack=stream.getVideoTracks()[0];
            const tick=()=>{if(track.readyState!=='ended'){draw();setTimeout(tick,80);}};tick();
            return stream;
          }});
        },png);
        await dst.locator('#lanScan').click();
        await dst.waitForFunction(()=>window.__cameraTrack?.readyState==='ended');
        assert.equal(await dst.evaluate(()=>document.querySelector('#lanVideo').srcObject),null);
      };
      await transfer(a,b);
      await b.waitForFunction(()=>document.querySelector('#lanOutput').value.startsWith('CB-LAN1.'));
      await transfer(b,a);
    }else{
      await b.locator('#lanInput').fill(offer);await b.locator('#lanApply').click();
      await b.waitForFunction(()=>document.querySelector('#lanOutput').value.startsWith('CB-LAN1.'));
      await a.locator('#lanInput').fill('invalid');await a.locator('#lanApply').click();
      assert.match(await a.locator('#lanStatus').innerText(),/コード/);
      await a.locator('#lanInput').fill(await b.locator('#lanOutput').inputValue());
      await a.locator('#lanApply').click();
    }
    await Promise.all([a.waitForFunction(()=>state.lan===true),b.waitForFunction(()=>state.lan===true)]);
    await Promise.all([a,b].map(p=>p.locator('#lanDialog').waitFor({state:'hidden'})));
  }
  function snapshot(p){return p.evaluate(()=>({turn:state.turn,active:state.active,gameOver:state.gameOver,
    me:{hp:state.player.hp,trust:state.player.trust,mana:state.player.mana,hand:state.player.hand.length,deck:state.player.deck.length,field:state.player.field.map(c=>c.id)},
    other:{hp:state.cpu.hp,trust:state.cpu.trust,mana:state.cpu.mana,hand:state.cpu.hand.length,deck:state.cpu.deck.length,field:state.cpu.field.map(c=>c.id)},
    uids:state.player.hand.map(c=>c.uid),
    hidden:state.cpu.hand.every(c=>c===null)&&state.cpu.deck.every(c=>c===null)&&state.player.deck.every(c=>c===null)}));}
  try{
    const host=await create(false),guest=await create(true);
    await connect(host,guest,true);
    const a=host.p,b=guest.p;
    let actions=0, hostPlayed=0,guestPlayed=0, forgedChecked=false;
    while(actions++<250){
      const x=await snapshot(a),y=await snapshot(b);
      assert.deepEqual(x.me,y.other);assert.deepEqual(x.other,y.me);assert.equal(x.turn,y.turn);assert.equal(x.gameOver,y.gameOver);
      assert.ok(x.hidden&&y.hidden);
      const wire=await a.evaluate(()=>__wire.filter(x=>x.type==='view').at(-1).view);
      assert.ok(!('hand' in wire.cpu)&&!('deck' in wire.cpu)&&!('deck' in wire.player));
      for(const uid of x.uids)assert.ok(!JSON.stringify(wire).includes(uid));
      if(x.gameOver)break;
      assert.notEqual(x.active,y.active);
      const p=x.active==='player'?a:b, q=p===a?b:a;
      assert.equal(await q.locator('#endTurnBtn').isDisabled(),true);
      const before=await a.evaluate(()=>__wire.length);
      const cards=p.locator('#playerHand .playable');
      if(await cards.count()&&actions%4!==0) {
        await cards.first().click();await p.locator('#commit').click();
        if(p===a)hostPlayed++;else guestPlayed++;
      } else { await p.locator('#endTurnBtn').click(); }
      await a.waitForFunction(n=>__wire.length>n,before);
      // Both projections must settle on exactly the same public state.
      await b.waitForFunction(expected=>state.lan && !state.busy && state.lanRevision===expected.revision && state.turn===expected.turn && state.active===expected.active &&
         state.player.hp===expected.player.hp&&state.player.trust===expected.player.trust&&state.player.hand.length===expected.player.handCount &&
         state.cpu.hp===expected.cpu.hp&&state.cpu.trust===expected.cpu.trust&&state.cpu.hand.length===expected.cpu.handCount &&
         state.player.mana===expected.player.mana&&state.cpu.mana===expected.cpu.mana&&state.gameOver===expected.gameOver,
         await a.evaluate(()=>__wire.filter(x=>x.type==='view').at(-1).view));
      if(!forgedChecked && guestPlayed>0 && !(await a.evaluate(()=>state.gameOver))){
        // Send a forged stale operation through the actual encrypted channel.
        const prev=await a.evaluate(()=>__wire.filter(x=>x.type==='view').at(-1).view);
        const count=await a.evaluate(()=>__wire.length);
        await b.evaluate(r=>__channel.send(JSON.stringify({version:1,gameId:'jinken-v1',type:'action',action:{kind:'end',revision:r-1}})),prev.revision);
        await a.waitForFunction(n=>__wire.length>n,count);
        const response=await a.evaluate(()=>__wire.filter(x=>x.type==='view').at(-1));
        assert.equal(response.rejected,true);assert.deepEqual(response.view,prev);
        await b.waitForFunction(()=>document.querySelector('#actionBanner').textContent.includes('無効'));
        forgedChecked=true;
      }
    }
    assert.ok(hostPlayed>0&&guestPlayed>0&&forgedChecked);assert.ok(await a.locator('#gameOverModal').isVisible());assert.ok(await b.locator('#gameOverModal').isVisible());
    assert.notEqual(await a.locator('#gameOverTitle').innerText(),await b.locator('#gameOverTitle').innerText());
    assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile horizontal overflow');
    // Closing one peer is reflected at the other, even after a completed match.
    await guest.c.close();
    await a.locator('#lanDialog').waitFor({state:'visible'});
    assert.match(await a.locator('#lanStatus').innerText(),/切れ|切断|終了/);
    await a.locator('#lanBack').click();
    assert.equal(await a.evaluate(()=>!!state.lan),false);
    assert.equal(await a.locator('#endTurnBtn').isEnabled(),true);
    // Another match, disconnect during play (no false victory).
    await a.locator('#opponentBtnTop').click();const guest2=await create(true);
    await connect(host,guest2);await guest2.c.close();
    await a.locator('#lanDialog').waitFor({state:'visible'});
    assert.equal(await a.evaluate(()=>state.gameOver),false);
    assert.equal(await a.locator('#endTurnBtn').isDisabled(),true);
    await a.locator('#lanBack').click();assert.equal(await a.evaluate(()=>!!state.lan),false);
    // LAN is optional: a fresh page without any LAN module still has a playable CPU match.
    const solo=await browser.newContext({viewport:{width:390,height:844}});
    await solo.route('**/lan-*.js',r=>r.abort());
    const soloPage=await solo.newPage();
    soloPage.on('pageerror',e=>errors.push(e.message));
    await soloPage.goto(url);
    await soloPage.locator('#opponentModal').waitFor({state:'visible'});
    assert.equal(await soloPage.locator('#lanOpenBtn').isVisible(),false);
    await soloPage.locator('#closeOpponentBtn').click();
    await soloPage.locator('#endTurnBtn').click();
    await soloPage.waitForFunction(()=>state.turn>1 && !state.lan);
    await solo.close();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({actions,hostPlayed,guestPlayed,fullMatch:true,qrExchange:true,manualReconnect:true,privacy:'wire + view',desktop:'1366x800',mobile:'390x844',disconnect:'during + after',cpuWithoutLan:true,errors}));
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
