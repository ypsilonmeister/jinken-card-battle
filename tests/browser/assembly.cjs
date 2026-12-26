// Deterministic UI fixtures, not random match outcomes. Checks the same preview/commit buttons used in play.
'use strict';
const {chromium}=require('playwright'), assert=require('node:assert/strict'), path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{for(const [width,height] of [[360,740],[390,844],[1363,936]]){
  const mobile=width<500, page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.GAME_URL||pathToFileURL(path.resolve(__dirname,'../../index.html')).href);
  await page.locator('#opponentList button').first().click();
  const act=async id=>{await page.locator('#playerHand [data-uid="'+(await page.evaluate(id=>state.player.hand.find(c=>c.id===id).uid,id))+'"]').click();
    const preview=await page.locator('#decision').innerText();await page.locator('#commit').click();return preview};
  await page.evaluate(()=>{startGame(2301);state.player.mana=10;state.player.hand=['kokyo','igi'].map(createCardInstance);render()});
  await act('kokyo');assert.match(await act('igi'),/防御を消費.*10 → 7/);
  const panel=page.locator('.cb-moment:visible');
  assert.equal(await panel.getAttribute('data-kind'),'combo');assert.equal(await panel.getAttribute('data-motion'),String(!mobile));
  assert.match(await panel.innerText(),/盾を下ろして異議/);
  assert.equal(await page.locator('.cb-feedback:visible').count(),0);
  assert.ok(await panel.evaluate(e=>{
    const r=e.getBoundingClientRect();
    return r.width>0 && getComputedStyle(e).pointerEvents==='none' && document.documentElement.scrollWidth<=innerWidth &&
      ['#endTurnBtn','.player-panel','.cpu-panel'].every(sel=>{const b=document.querySelector(sel).getBoundingClientRect();
       return r.right<=b.left||r.left>=b.right||r.top>=b.bottom||r.bottom<=b.top;});
  }));
  if(process.env.SHOT_DIR)await page.screenshot({path:path.join(process.env.SHOT_DIR,'assembly-'+width+'.png')});
  const parsed=await page.evaluate(async()=>Promise.all(['igi','shosu','bocho','toron','kyukai'].map(async id=>{const img=new Image();img.src=CARD_ART_IMAGES[id];await img.decode();return img.naturalWidth>0;})));assert.deepEqual(parsed,[true,true,true,true,true]);
  await page.evaluate(()=>{startGame(2302);state.player.mana=10;state.player.hp=7;state.player.field=['shiso'].map(createCardInstance);
    state.cpu.field=['kinro'].map(createCardInstance);state.player.hand=['kyukai','shosu'].map(createCardInstance);render()});
  assert.match(await act('kyukai'),/思想及び良心の自由.*山札の底.*7 → 9/);
  assert.match(await act('shosu'),/自分0：相手1.*10 → 7/);
  assert.equal(await panel.getAttribute('data-kind'),'comeback');assert.match(await panel.innerText(),/尊厳を逆転/);
  await page.evaluate(()=>{startGame(2303);state.player.mana=2;state.player.hand=['toron'].map(createCardInstance);state.cpu.trust=1;state.cpu.deck=[];render()});
  assert.match(await act('toron'),/山札切れ.*1 → 0.*勝利/);assert.ok(await page.locator('#gameOverModal').isVisible());
  await page.locator('#rematchBtn').click();assert.equal(await panel.count(),0);
  assert.deepEqual(errors,[]);console.log(width+': defense conversion, minority comeback, debate win, all five images and rematch OK');await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
