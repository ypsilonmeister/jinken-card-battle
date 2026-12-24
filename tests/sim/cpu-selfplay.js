'use strict';
// 自動対戦。プレイヤー側を固定の方策で動かし、CPUの勝敗と決着原因を数える。
// 使い方: node tests/sim/cpu-selfplay.js [--cpu <file>] [--seeds 1-1000] [--character <id|all>]
const path = require('node:path');
const { loadCpu } = require('../helpers/load-cpu');

const MAX_PLAYS_PER_TURN = 100;
const MAX_TURNS = 500;

// greedy は使えるカードを使い切る。careful はドローと防御を節制する。passive はさらに攻撃しない。
const PLAYER = `
function simPlayerChoose(policy) {
  const me = state.player, opp = state.cpu;
  const score = c => {
    if (c.id === 'disclosure') return opp.shield ? 200 : 55;
    if (opp.shield && c.isAttack) return 40 - c.cost;
    return { umaregu: 100, iken: 95, teiko: 90, leviathan: me.field.length >= 2 ? 88 : 10,
      senkyo: 80, mokuhi: 80, shiso: 75, kinro: 75, keiyaku: 75, hyogen: 65,
      byodo: me.field.length > 0 ? 68 : 10, seizon: 60, gakumon: 58,
      danketsu: 45 + me.field.length * 10, kokyo: me.trust >= 2 ? 40 : -10 }[c.id] ?? 10;
  };
  return me.hand.filter(c => canPlayCard('player', c)).filter(c => {
    if (c.id === 'kokyo') {
      if (me.trust <= 1 || me.shield) return false;
      return policy === 'greedy' || (me.trust === 3 && me.hp <= 3);
    }
    if (policy === 'greedy') return true;
    if (policy === 'passive' && (c.isAttack || (c.id === 'disclosure' && opp.shield))) return false;
    const draws = c.id === 'gakumon' ? 2
      : c.id === 'senkyo' || c.id === 'mokuhi' || (c.id === 'disclosure' && !opp.shield) ? 1 : 0;
    return !draws || (me.hand.length - 1 + draws <= 7 && me.deck.length - draws >= 6);
  }).sort((a, b) => score(b) - score(a))[0] || null;
}`;

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playMatch(cpuFile, policy, seed, character) {
  const game = loadCpu(cpuFile);
  const { context, timers } = game;
  context.random = seededRandom(seed);
  game.run('Math.random = random;');
  game.run(PLAYER);
  game.run(`selectedCpuId = ${JSON.stringify(character)};`);

  // CPUの信頼を最後に減らした原因を追う
  const result = { cause: null, hoards: 0, kokyo: 0, teikoIntoShield: 0, stuck: false };
  // 打ち方の傾向。rightFirst は、最初の攻撃より先に権利を出したか
  Object.assign(result, { draws: 0, earlyAttacks: 0, rightFirst: null });
  const { drawCard, playCard } = context;
  context.drawCard = (side, silent) => {
    if (side === 'cpu') {
      const { deck, hand } = game.state.cpu;
      if (deck.length === 0) result.cause = 'depletion';
      else if (hand.length >= 8) { result.cause = 'hoard'; result.hoards++; }
    }
    drawCard(side, silent);
  };
  context.playCard = (side, uid) => {
    const card = game.state[side].hand.find((c) => c.uid === uid);
    if (side === 'cpu' && card.id === 'kokyo') { result.cause = 'kokyo'; result.kokyo++; }
    if (side === 'cpu' && card.id === 'teiko' && game.state.player.shield) result.teikoIntoShield++;
    if (side === 'cpu') {
      if (['senkyo', 'mokuhi', 'gakumon'].includes(card.id)) result.draws++;
      if (card.isAttack && game.state.turn <= 4) result.earlyAttacks++;
      if (card.isAttack || card.type === '権利') result.rightFirst ??= !card.isAttack;
    }
    if (side === 'player' && card.id === 'disclosure' && game.state.cpu.shield) result.cause = 'disclosure';
    playCard(side, uid);
  };

  context.startGame();
  while (!game.state.gameOver && game.state.turn <= MAX_TURNS && !result.stuck) {
    for (let card; !game.state.gameOver && (card = context.simPlayerChoose(policy));) {
      context.playCard('player', card.uid);
    }
    context.onPlayerEndTurn();
    for (let i = 0; timers.length; i++) {
      if (i > MAX_PLAYS_PER_TURN) { result.stuck = true; break; }
      timers.shift()();
    }
  }

  const { state } = game;
  result.turns = state.turn;
  result.decided = state.gameOver;
  result.cpuWin = state.gameOver && (state.player.trust <= 0 || (state.cpu.trust > 0 && state.player.hp <= 0));
  result.byTrust = state.player.trust <= 0 || state.cpu.trust <= 0;
  result.selfLoss = state.cpu.trust <= 0 && state.player.trust > 0
    && ['hoard', 'depletion', 'kokyo'].includes(result.cause) ? result.cause : null;
  return result;
}

function summarize(cpuFile, policy, from, to, character) {
  const total = {
    games: 0, cpuWins: 0, selfLoss: 0, depletion: 0, hoard: 0, kokyo: 0,
    hoards: 0, kokyoUses: 0, teikoIntoShield: 0, byTrust: 0, byHp: 0,
    undecided: 0, stuck: 0, avgTurns: 0,
    kokyoPerGame: 0, drawsPerGame: 0, earlyAttacksPerGame: 0, rightFirstRate: 0,
  };
  for (let seed = from; seed <= to; seed++) {
    const r = playMatch(cpuFile, policy, seed, character);
    total.drawsPerGame += r.draws;
    total.earlyAttacksPerGame += r.earlyAttacks;
    total.rightFirstRate += r.rightFirst === true;
    total.games++;
    total.cpuWins += r.cpuWin;
    if (r.selfLoss) { total.selfLoss++; total[r.selfLoss]++; }
    total.hoards += r.hoards;
    total.kokyoUses += r.kokyo;
    total.teikoIntoShield += r.teikoIntoShield;
    if (r.decided) total[r.byTrust ? 'byTrust' : 'byHp']++;
    else total.undecided++;
    total.stuck += r.stuck;
    total.avgTurns += r.turns;
  }
  total.avgTurns = Number((total.avgTurns / total.games).toFixed(1));
  total.kokyoPerGame = total.kokyoUses / total.games;
  for (const key of ['kokyoPerGame', 'drawsPerGame', 'earlyAttacksPerGame', 'rightFirstRate']) {
    if (key !== 'kokyoPerGame') total[key] /= total.games;
    total[key] = Number(total[key].toFixed(2));
  }
  return total;
}

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};
const cpuFile = option('--cpu', path.join(__dirname, '..', '..', 'js', 'cpu.js'));
const [from, to] = option('--seeds', '1-1000').split('-').map(Number);

const selected = option('--character', 'standard');
const known = Object.keys(loadCpu().run('CPU_CHARACTERS'));
if (selected !== 'all' && !known.includes(selected)) throw new Error(`unknown character: ${selected}`);
for (const character of selected === 'all' ? known : [selected]) {
  for (const policy of ['greedy', 'careful', 'passive']) {
    console.log(character, policy, JSON.stringify(summarize(cpuFile, policy, from, to, character)));
  }
}
