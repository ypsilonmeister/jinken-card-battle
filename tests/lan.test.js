'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {loadGame}=require('./helpers/load-game');
const {create}=require('../js/lan-match');
const {encode,decode}=require('../engine/lan-peer');

function fixture(seed=73){
  const g=loadGame(); g.startGame(seed);
  let n=0;
  const m=create({engineFactory:g.CardBattleEngine,rules:g.JinkenRules,cardDb:g.CARD_DB,deckTemplate:g.DECK_TEMPLATE,
    seed,token:()=> 'l'+(++n).toString(16).padStart(24,'0')});
  return {g,m};
}
const seats=['player','cpu'];
const publicSide=s=>({hp:s.hp,trust:s.trust,mana:s.mana,maxMana:s.maxMana,shield:s.shield,silence:s.silence,
  usedUmaregu:s.usedUmaregu,deckCount:s.deckCount??s.deck.length,handCount:s.handCount??s.hand.length,field:Array.from(s.field,c=>[c.id,c.kinroCounter||0])});
function comparable(v){
  return JSON.parse(JSON.stringify(v));
}
function compare(m,g){
  const h=m.view('player'), b=m.view('cpu');
  assert.deepEqual(comparable(publicSide(h.player)),comparable(publicSide(g.state.player)));
  assert.deepEqual(comparable(publicSide(h.cpu)),comparable(publicSide(g.state.cpu)));
  assert.deepEqual(comparable(publicSide(h.player)),comparable(publicSide(b.cpu)));
  assert.deepEqual(comparable(publicSide(h.cpu)),comparable(publicSide(b.player)));
  assert.deepEqual(Array.from(h.player.hand,c=>c.id),Array.from(g.state.player.hand,c=>c.id));
  assert.deepEqual(Array.from(b.player.hand,c=>c.id),Array.from(g.state.cpu.hand,c=>c.id));
  assert.equal(h.turn,g.state.turn); assert.equal(h.active,g.state.active); assert.equal(h.gameOver,g.state.gameOver);
  assert.equal(h.result?.winner,g.getEngine().state.winner??undefined);
}
test('seat-specific wire view: only own card identities; opponent counts and public field; no engine/seed/uid/order',()=>{
  const {m}=fixture();
  const h=m.view('player'), b=m.view('cpu');
  for(const v of [h,b]) {
    assert.deepEqual(Object.keys(v.cpu).sort(),['deckCount','field','handCount','hp','mana','maxHp','maxMana','maxTrust','shield','silence','trust','usedUmaregu'].sort());
    assert.equal(v.player.deckCount,18);assert.equal(v.player.handCount,5);
    assert.ok(!JSON.stringify(v).includes('defId'));
    for(const c of v.player.hand) assert.match(c.uid,/^l[0-9a-f]{24}$/);
    assert.ok(!Object.hasOwn(v,'seed')); assert.ok(!Object.hasOwn(v,'rng'));
  }
  const a=JSON.stringify(h), z=JSON.stringify(b);
  for(const c of h.player.hand)assert.ok(!z.includes(c.uid));
  for(const c of b.player.hand)assert.ok(!a.includes(c.uid));
  assert.equal(h.active,'player');assert.equal(b.active,'cpu');
});
test('reject wrong seat, opponent/unknown card, stale or duplicate revision, invalid kinds without mutation',()=>{
  const {m}=fixture(); const h=m.view('player'), b=m.view('cpu'), rev=h.revision;
  for(const [seat,action] of [
    ['cpu',{kind:'end',revision:rev}],['other',{kind:'end',revision:rev}],
    ['player',{kind:'play',revision:rev,uid:b.player.hand[0].uid}],
    ['player',{kind:'play',revision:rev,uid:'unknown'}],
    ['player',{kind:'end',revision:rev-1}],['player',{kind:'cheat',revision:rev}],
  ]) assert.equal(m.act(seat,action),false);
  assert.deepEqual(m.view('player'),h);
  const action={kind:'end',revision:rev};
  assert.equal(m.act('player',action),true);const next=m.view('player');
  assert.equal(m.act('player',action),false);assert.deepEqual(m.view('player'),next);
  assert.equal(next.active,'cpu');
});
test('twenty full deterministic matches against existing engine adapter, action-by-action public values and private draws',()=>{
  for(let seed=1;seed<=20;seed++){
    const {m,g}=fixture(seed); compare(m,g);
    let actions=0;
    while(!m.view('player').gameOver && actions++<300){
      const seat=g.state.active, v=m.view(seat);
      // Vary behavior and use actual eligible cards. Includes self-defeating plays.
      const c=v.player.hand.filter(x=>x.playable)[(seed+actions)%Math.max(1,v.player.hand.filter(x=>x.playable).length)];
      if(c && actions%4!==0){
        const idx=v.player.hand.findIndex(x=>x.uid===c.uid);
        const old=g.state[seat].hand[idx];
        assert.equal(m.act(seat,{kind:'play',uid:c.uid,revision:v.revision}),true);
        g.playCard(seat,old.uid);
      }else{
        assert.equal(m.act(seat,{kind:'end',revision:v.revision}),true);
        if(seat==='player'){
          g.onPlayerEndTurn(); if(!g.state.gameOver)g.startTurn('cpu');
        }else g.endCpuTurn();
      }
      compare(m,g);
    }
    assert.equal(m.view('player').gameOver,true,'complete seed '+seed);
    assert.equal(m.act(g.state.active,{kind:'end',revision:m.view('player').revision}),false);
  }
});
test('manual code roundtrip, wrong role, malformed and oversized codes',()=>{
  const offer={type:'offer',sdp:'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'};
  assert.deepEqual(decode(encode(offer),'offer'),offer);
  assert.throws(()=>decode(encode(offer),'answer'));
  for(const x of ['', 'CB-LAN1.bad!', 'x'.repeat(66000)])assert.throws(()=>decode(x,'offer'));
});
