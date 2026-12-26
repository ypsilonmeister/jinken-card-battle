// Optional: NODE_PATH=<playwright installation> CHROMIUM_PATH=<Chrome binary> node tests/browser/moments.cjs
'use strict';
const assert=require('node:assert/strict'), path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  try {
    for(const [width,height,seed,mobile] of [[1363,936,1001,false],[360,740,2177,true],[390,844,2177,true]]){
      const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5500);
      await page.goto(process.env.GAME_URL || pathToFileURL(path.resolve(__dirname,'../../index.html')).href);
      await page.waitForSelector('#opponentList button:visible');
      assert.equal(await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--bg-table').trim()),'#161a20','the table and trust labels use the intended dark palette');
      await page.locator('#opponentList button').first().click();
      await page.evaluate(seed=>startGame(seed),seed); // Only control the shuffle, never the draw or CPU choices.
      await page.locator('#playerTrustHelp').click();
      assert.match(await page.locator('#trustGuide').innerText(),/最後の1枚を引いただけでは減りません/);
      await page.locator('#trustGuide button').click();
      const tap=async el=>{if(mobile)await el.tap();else await el.click();};
      const scores=[],previews=[];
      for(let n=0;n<150;n++){
        await page.waitForFunction(()=>state.gameOver||(!state.busy&&state.active==='player'),null,{timeout:12000});
        if(await page.evaluate(()=>state.gameOver))break;
        const uid=await page.evaluate(()=>{
          const cards=state.player.hand.filter(c=>canPlayCard('player',c)&&!(c.id==='kokyo'&&(state.player.trust<3||state.player.hp>6)));
          return cards.sort((a,b)=>Number(b.type==='UR')-Number(a.type==='UR')||b.cost-a.cost)[0]?.uid;
        });
        if(uid){
          const card=page.locator('#playerHand [data-uid="'+uid+'"]');
          if(!mobile&&n===0){await card.focus();await page.keyboard.press('Enter');}else await tap(card);
          previews.push(await page.locator('#decision').innerText());await tap(page.locator('#commit'));
        }else await tap(page.locator('#endTurnBtn'));
        scores.push(await page.evaluate(()=>[state.turn,state.player.hp,state.cpu.hp]));
      }
      assert.ok(await page.locator('#gameOverModal').isVisible());const reason=await page.locator('#gameOverReason').innerText();
      const title=await page.locator('#gameOverTitle').innerText(),recap=await page.locator('#decisivePlay').textContent();
      console.log(JSON.stringify({width,height,seed,actions:scores.length,ending:await page.evaluate(()=>[state.turn,state.player.hp,state.cpu.hp]),title,reason,recap,urPreviews:previews.filter(x=>x.includes('枚・CPU')||x.includes('一度限り'))}));
      await tap(page.locator('#rematchBtn'));assert.ok(await page.locator('#decisivePlay').isHidden());
      // Separate controlled position: no natural draw claims for these specific assertions.
      await page.evaluate(()=>{state.player.hand.length=0;state.player.field.length=0;state.cpu.field.length=0;
        state.player.hand.push(createCardInstance('leviathan'));state.player.field.push(createCardInstance('kinro'));
        state.cpu.field.push(createCardInstance('seizon'));state.cpu.silence=true;state.player.mana=6;render();});
      const silence = page.locator('#cpuSilenceBadge:visible');
      assert.ok(await silence.isVisible());assert.match(await silence.innerText(),/黙秘権[\s\S]*次のダメージ−1/);
      await tap(page.locator('#playerHand .playable'));assert.match(await page.locator('#decision').innerText(),/あなた1枚・CPU1枚.*10 → 7/);
      await tap(page.locator('#commit'));const lane=page.locator('.cb-feedback:visible');
      assert.match(await lane.innerText(),/リヴァイアサン/);assert.match(await lane.innerText(),/10 → 7/);
      assert.equal(await lane.getAttribute('data-motion'),String(!mobile));
      assert.equal(await lane.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
      assert.ok(await silence.isHidden(), 'consumed silence is gone');
      assert.ok(await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const banner=rect('.cb-feedback:not([hidden])');
        const avoid=['.cpu-panel','.player-panel','#endTurnBtn'];
        return document.documentElement.scrollWidth<=innerWidth && avoid.every(s=>{
          const r=rect(s);return banner.right<=r.left||banner.left>=r.right||banner.bottom<=r.top||banner.top>=r.bottom
        });
      }),'inline event does not hide either status or end turn');
      await page.evaluate(()=>{startGame(38);state.player.hand=[createCardInstance('gakumon')];
        state.player.mana=2;state.player.deck=state.player.deck.slice(0,2);state.player.trust=1;render();});
      await tap(page.locator('#playerHand .playable'));
      assert.match(await page.locator('.decision-forecast').innerText(),/次の自分のターン.*信頼0で敗北/);
      await tap(page.locator('#commit'));
      assert.equal(await page.locator('#playerDeckCount').innerText(),'0');
      assert.match(await page.locator('#handHint').innerText(),/次のドローで信頼0で敗北/);
      assert.equal(await page.locator('#gameOverModal').isVisible(),false);
      if(process.env.SHOT_DIR)await page.screenshot({path:path.join(process.env.SHOT_DIR,'jinken-'+width+'.png')});
      assert.deepEqual(errors,[]);await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
