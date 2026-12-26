// One CPU-vs-CPU game per seed (no mirrored duplicates).
// To compare an old checkout, pass its tests/sim/card-balance.js as argument.
'use strict';
const path=require('node:path'), {createEngine,playMatch}=require(path.resolve(process.argv[2]||path.join(__dirname,'card-balance.js')));
const sim=createEngine({}), usage={};
const out={games:0,firstWins:0,turns:0,trustEndings:0,converted:0,usage};
const start=Number(process.argv[3]||3200);
for(let seed=start;seed<start+500;seed++){
 const m=playMatch(sim,{player:{},cpu:{}},seed);out.games++;out.turns+=m.turns;
 out.firstWins+=m.winner==='player';out.trustEndings+=m.byTrust;
 out.converted+=m.log.shields.filter(x=>x.end==='converted').length;
 for(const side of ['player','cpu'])for(const id of ['igi','bocho','shosu','kyukai','toron']){
  usage[id]=(usage[id]||0)+(m.log.cards[side][id]?.used||0);
 }
}
out.turns/=out.games;console.log(JSON.stringify(out));
