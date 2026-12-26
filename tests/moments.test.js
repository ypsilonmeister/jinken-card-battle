'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {newMatch} = require('./helpers/load-game');

function setup() {
  const beats=[];
  const g=newMatch({Feedback:{create:()=>({show:b=>beats.push(b), clear:()=>{}})}});
  const play=(side,id)=>{g.state.active=side;const card=g.createCardInstance(id);g.state[side].hand.push(card);g.playCard(side,card.uid);};
  const put=(side,id)=>g.state[side].field.push(g.createCardInstance(id));
  return {g,beats,play,put,recap:g.element('decisivePlay')};
}
test('両陣営の盤面と黙秘による実ダメージを解決後にだけ示す',()=>{
  const {g,beats,play,put}=setup();
  put('cpu','keiyaku');put('player','seizon');put('player','kinro');g.state.player.silence=true;
  play('cpu','leviathan');
  assert.equal(beats.length,1);
  const b=beats[0];assert.equal(b.major,true);assert.match(b.detail,/自分が積んだ権利/);
  assert.deepEqual(Array.from(b.changes,d=>[d.label,d.before,d.after]),[['CPUの権利',1,0],['あなたの権利',2,0],['あなたの尊厳',10,7]]);
});
test('大技が防御されると消えなかった権利や失われなかった尊厳を損失として表示しない',()=>{
  const {g,beats,play,put}=setup();put('cpu','kinro');g.state.cpu.shield=1;g.state.cpu.trust=2;
  play('player','leviathan');const b=beats[0];assert.match(b.title,/止めた/);assert.equal(b.tone,'bad');
  assert.deepEqual(Array.from(b.changes,d=>[d.label,d.before,d.after]),[['CPUの信頼',2,3]]);
  assert.equal(g.state.cpu.field.length,1);assert.equal(g.state.cpu.hp,10);
});
test('尊厳1からの一度きりの復帰と実際の打点。降臨不能な札は成功と表示しない',()=>{
  const {g,beats,play}=setup();play('cpu','umaregu');assert.equal(beats.length,0);
  g.state.cpu.hp=1;g.state.player.silence=true;play('cpu','umaregu');
  assert.match(beats[0].detail,/CPUの尊厳が全回復/);
  assert.deepEqual(Array.from(beats[0].changes,d=>[d.before,d.after]),[[1,10],[10,9]]);
  g.state.cpu.hp=2;play('cpu','umaregu');assert.equal(beats.length,1);
});
test('残り信頼1の窮地から情報公開で決着した一手を表示し、再戦で消す',()=>{
  const {g,beats,play,recap}=setup();g.state.player.trust=2;play('player','kokyo');
  assert.match(beats[0].title,/信頼/);assert.deepEqual(Array.from(beats[0].changes,d=>[d.before,d.after]),[[2,1]]);
  play('cpu','disclosure');assert.equal(g.state.gameOver,true);assert.equal(recap.hidden,false);
  assert.match(recap.textContent,/CPUの《情報公開請求》.*あなたの信頼 1 → 0/);assert.equal(beats.length,1);
  g.startGame();assert.equal(recap.hidden,true);assert.equal(recap.textContent,'');
});
test('カード使用者が自滅した決着も取り違えない。ターン効果による決着には直前の札を載せない',()=>{
  const {g,play,put,recap}=setup();g.state.cpu.trust=1;put('player','keiyaku');
  play('cpu','kokyo');assert.match(recap.textContent,/CPUの《公共の福祉》.*CPUの信頼 1 → 0/);
  g.startGame();g.state.player.hp=1;g.dealDamage('player',1,'過労');g.checkGameOver();
  assert.equal(g.state.gameOver,true);assert.equal(recap.hidden,true);
});
