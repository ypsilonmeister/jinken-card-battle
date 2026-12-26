'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {newMatch}=require('./helpers/load-game');
const {loadCpu}=require('./helpers/load-cpu');
const game=()=>{const events=[];const g=newMatch({Feedback:{create:()=>({show:b=>events.push(b),clear() {}})}});
  const make=id=>g.createCardInstance(id);
  const play=(id,side='player')=>{g.state.active=side;const c=make(id);g.state[side].hand.push(c);g.playCard(side,c.uid);};
  return {g,p:g.state.player,o:g.state.cpu,make,play,events};};
test('防御を対価にした異議：信頼の払い戻しはなく、黙秘なら3→2',()=>{
  const {p,o,play,events}=game();play('kokyo');o.silence=true;play('igi');
  assert.equal(p.shield,false);assert.equal(p.trust,2);assert.equal(o.hp,8);assert.equal(o.silence,false);
  assert.equal(events.at(-1).kind,'combo');
});
test('無効にされた異議は自分の盾を使わず、新パックの演出も出ない',()=>{
  const {p,o,play,events}=game();p.shield=true;o.shield=true;o.trust=2;play('igi');
  assert.equal(o.hp,10);assert.equal(o.shield,false);assert.equal(o.trust,3);assert.equal(p.shield,true);assert.equal(events.length,0);
});
test('休会は一番新しい権利を同一UIDで底へ戻す。少数意見書の判定は直前の場から',()=>{
  const {p,o,play,make,events}=game();p.field=[make('shiso'),make('kinro')];o.field=[make('bocho'),make('shiso')];
  const last=p.field.at(-1);last.kinroCounter=2;p.hp=7;
  play('kyukai');assert.equal(p.deck[0],last);assert.equal(last.kinroCounter,0);assert.equal(p.field.length,1);assert.equal(p.hp,9);
  play('shosu');assert.equal(o.hp,7);assert.equal(events.at(-1).kind,'comeback');
});
test('同数は少数ではない。場が空の休会は尊厳1のみ',()=>{
  const {p,o,play}=game();play('shosu');assert.equal(o.hp,9);
  p.hp=5;const count=p.deck.length;play('kyukai');assert.equal(p.hp,6);assert.equal(p.deck.length,count);
});
test('傍聴で回復するのは出した時かつ相手より低い時だけ',()=>{
  const {g,p,o,play}=game();p.hp=7;o.hp=7;play('bocho');assert.equal(p.hp,7);
  o.hp=8;play('bocho');assert.equal(p.hp,8);assert.equal(p.field.length,2);
  g.startTurn('player');assert.equal(p.hp,8);
});
test('公開討論：自分の信頼が尽きると相手は引かない（同時敗北なし）',()=>{
  const {g,p,o,play}=game();p.deck=[];p.trust=1;o.trust=1;o.deck=[];
  play('toron');assert.equal(p.trust,0);assert.equal(o.trust,1);assert.equal(g.getEngine().state.winner,'cpu');
});
test('公開討論：相手8枚なら新しく引いた札だけが溢れる。自分は先に1枚引く',()=>{
  const {g,p,o,play,make}=game();o.trust=1;o.hand=Array.from({length:8},()=>make('hyogen'));
  const uids=o.hand.map(c=>c.uid),n=p.deck.length;play('toron');
  assert.equal(p.deck.length,n-1);assert.deepEqual(o.hand.map(c=>c.uid),uids);
  assert.equal(o.trust,0);assert.equal(g.getEngine().state.winner,'player');
});
test('CPUは確定した盾→異議の決着を選び、信頼1で防御して自滅はしない',()=>{
  for(const trust of [1,2]){const g=loadCpu();g.context.startGame();g.run(`state.active='cpu';state.cpu.mana=3;state.cpu.trust=${trust};state.cpu.hand=['kokyo','igi'].map(createCardInstance);state.player.hp=3;state.player.shield=false;`);
    assert.equal(g.run('findCpuLethal()?.id'),trust===2?'kokyo':undefined);
    if(trust===2){for(let i=0;i<2;i++)g.run("playCard('cpu',chooseCpuCard().uid)");assert.equal(g.state.player.hp,0);}
  }
});
test('CPUは場を引いて少数を得る勝ち筋を選ぶ（枚数しか参照しない）',()=>{
  const g=loadCpu();g.context.startGame();g.run(`state.active='cpu';state.cpu.hp=10;state.player.hp=3;state.cpu.mana=3;
    state.cpu.field=['shiso'].map(createCardInstance);state.player.field=['seizon'].map(createCardInstance);
    state.cpu.hand=['shosu','kyukai'].map(createCardInstance);`);
  assert.equal(g.run('findCpuLethal().id'),'kyukai');
});
