'use strict';
// カードバランスの実測 (Issue #18)。js/ は変更せず、読み込んだソースだけをメモリ上で差し替える。
//
// 使い方:
//   node tests/sim/card-balance.js --suite cards [--seeds 1-5000] [--out result.json]
//   suite: issue18 | cards | kokyo | umaregu | variants | followup | all
//   issue18 は変更前（before）と現行の数値（after）を並べて出す。ほかの案スイートは、
//   調査時と同じく変更前の数値を基準にする。
//
// 1条件 = 各シードを席を入れ替えて2局。A だけに条件を付け、B は基準のまま戦わせる。
// A と B が同じ条件なら A の勝率は必ず 50% になるので、50% との差がその条件の効果になる。
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const ROOT_DIR = path.join(__dirname, '..', '..');
const ENGINE_FILE = path.join(ROOT_DIR, 'engine', 'engine.js');
const JS_DIR = path.join(ROOT_DIR, 'js');
const MAX_TURNS = 500;
const other = (key) => (key === 'player' ? 'cpu' : 'player');

// 数値案の既定値 = 現行の数値
const CURRENT = {
  umHeal: 10, umTrust: 0, umDamage: 2, umHp: 2, umCost: 0,
  kokyoCost: 1, kokyoRefund: 1, kokyoDraw: 0,
  discTrust: 1, discCost: 1,
  seizonCost: 4, seizonFloor: 3,
};
// Issue #18 で調整する前の数値
const BEFORE = { umHp: 3, kokyoRefund: 0 };

// 置き換え対象が見つからなければ止める（本体が変わったのに現行のまま測るのを防ぐ）
function patch(source, pairs) {
  for (const [from, to] of pairs) {
    if (source.split(from).length !== 2) throw new Error(`patch target not unique: ${from}`);
    source = source.replace(from, () => to);
  }
  return source;
}

const RULES_PATCH = [
  ['const newHp = Math.max(0, target.resources.hp - finalDmg);\n    if (finalDmg >= 2) h.onShake();\n    if (finalDmg > 0) {\n      h.addLog(`${sourceLabel ? sourceLabel + \'：\' : \'\'}${label}に ${finalDmg} ダメージ！（尊厳 ${newHp}）`);\n    }\n    h.emitFx(\'damage\', { side: target.id, amount: finalDmg, hp: newHp });\n\n    api.setResource(target, \'hp\', newHp);',
    `const newHp = Math.max(0, target.resources.hp - finalDmg);
    if (finalDmg >= 2) h.onShake();
    if (finalDmg > 0) {
      h.addLog(\`\${sourceLabel ? sourceLabel + '：' : ''}\${label}に \${finalDmg} ダメージ！（尊厳 \${newHp}）\`);
    }
    h.emitFx('damage', { side: target.id, amount: finalDmg, hp: newHp });
    const __beforeHp = target.resources.hp;
    onBeforeDamage(target.id);
    api.setResource(target, 'hp', newHp);
    onAfterDamage(target.id, __beforeHp - target.resources.hp);`],
  ["const newTrust = opp.resources.trust - 1;\n          api.setResource(opp, 'shield', 0);\n          h.setTrustLossCause('disclosure');\n          h.addLog(actorName + 'が情報公開を請求。相手の防御解除、信頼 −1。');\n          h.emitFx('trust', { side: opp.id, to: newTrust, cause: 'disclosure' });\n          api.addResource(opp, 'trust', -1);",
    `const newTrust = opp.resources.trust - V.discTrust;
          api.setResource(opp, 'shield', 0);
          h.setTrustLossCause('disclosure');
          h.addLog(actorName + 'が情報公開を請求。相手の防御解除、信頼 −1。');
          h.emitFx('trust', { side: opp.id, to: newTrust, cause: 'disclosure' });
          if (V.discTrust) { onTrust(opp.id, 'disclosure'); api.addResource(opp, 'trust', -V.discTrust); }`],
  ["if (opp.resources.trust < MAX_TRUST) {\n            api.addResource(opp, 'trust', 1);",
    `if (V.kokyoDraw && opp.zones.hand.length < HAND_LIMIT && opp.zones.deck.length) h.drawCard(api, opp, false);
          if (V.kokyoRefund && opp.resources.trust < MAX_TRUST) {
            api.addResource(opp, 'trust', V.kokyoRefund);`],
  ['const healed = MAX_HP - actor.resources.hp;\n        api.setResource(actor, \'hp\', MAX_HP);',
    `const targetHp = Math.max(actor.resources.hp, V.umHeal);
        const healed = targetHp - actor.resources.hp;
        api.setResource(actor, 'hp', targetHp);
        if (V.umTrust) { onTrust(actor.id, 'umaregu'); api.addResource(actor, 'trust', -V.umTrust); }`],
  ['if (hasSeizon && player.resources.hp < 3) {\n      const healed = 3 - player.resources.hp;\n      api.setResource(player, \'hp\', 3);',
    `if (hasSeizon && player.resources.hp < V.seizonFloor) {
      const healed = V.seizonFloor - player.resources.hp;
      api.setResource(player, 'hp', V.seizonFloor);`],
];
// リーサル探索も、同じ数値で読ませる
const CPU_PATCH = [
  ["(s.hp > 2 || cpu.usedUmaregu)", '(s.hp > V.umHp || cpu.usedUmaregu || cpu.trust <= V.umTrust)'],
  ['next.hp = 10; damage = 2;', 'next.hp = Math.max(s.hp, V.umHeal); damage = V.umDamage;'],
  ['next.oppTrust -= 1;', 'next.oppTrust -= V.discTrust;'],
];

function createEngine(variant) {
  const V = { ...CURRENT, ...variant };
  const timers = [];
  const element = { classList: { add() {}, remove() {}, toggle() {} } };
  const context = vm.createContext({
    V, document: { getElementById: () => element }, render() {}, onTrust() {},
    onBeforeDamage() {}, onAfterDamage() {},
    setTimeout(fn) { timers.push(fn); },
  });
  vm.runInContext(fs.readFileSync(ENGINE_FILE, 'utf8'), context, { filename: ENGINE_FILE });
  const load = (name, pairs = []) => vm.runInContext(
    patch(fs.readFileSync(path.join(JS_DIR, name), 'utf8'), pairs), context, { filename: name });
  load('cards.js');
  load('rules.js', RULES_PATCH);
  load('characters.js');
  load('game.js');
  load('cpu.js', CPU_PATCH);
  vm.runInContext(`
    CARD_DB.umaregu.cost = V.umCost;
    CARD_DB.umaregu.playCondition[0].value = V.umHp;
    CARD_DB.umaregu.effects[1].amount = V.umDamage;
    CARD_DB.kokyo.cost = V.kokyoCost;
    CARD_DB.disclosure.cost = V.discCost;
    CARD_DB.seizon.cost = V.seizonCost;
    getState = () => state;
    setRandom = (fn) => { Math.random = fn; };
  `, context);
  return { context, timers, V };
}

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

/**
 * 1局。configs = { player, cpu }。設定できる項目:
 *   ban: [id]        そのカードを使わない（手札には残る）
 *   replace: {id: x} 山札のそのカードを x に置き換える（枚数は変えない）
 *   brain: 'greedy'  #16 より前のCPUと同じ、使えるカードを使い切る判断（既定は現行CPU）
 *   kokyo: { hp, trust, afterDisc }  《公共の福祉》を使う条件（自分の尊厳が hp 以下・信頼が trust 以上・
 *                                    相手が《情報公開請求》を使い終えている）
 */
function playMatch(engine, configs, seed) {
  const { context: g, timers, V } = engine;
  const base = engine.base ||= {
    chooseCpuCard: g.chooseCpuCard, canPlayCard: g.canPlayCard, shouldCpuHold: g.shouldCpuHold,
    findCpuLethal: g.findCpuLethal, drawCard: g.drawCard, dealDamage: g.dealDamage, playCard: g.playCard,
  };
  const log = {
    cards: { player: {}, cpu: {} }, shields: [], cause: { player: null, cpu: null },
    low: { player: null, cpu: null }, discUsed: { player: false, cpu: false },
  };
  const stat = (side, id) => (log.cards[side][id] ||= { drawn: 0, opening: 0, used: 0, voided: 0, damage: 0 });
  let current = null; // 解決中のカード
  let acting = null;  // 判断中の席
  const openShield = { player: null, cpu: null };

  g.setRandom(seededRandom(seed));
  timers.length = 0;

  let savedCause = null;
  g.onTrust = (side, cause) => { log.cause[side] = cause; };
  g.onBeforeDamage = (target) => {
    savedCause = log.cause[target];
    log.cause[target] = current ? current.id : 'overwork';
  };
  g.onAfterDamage = (target, dealt) => {
    if (dealt === 0) log.cause[target] = savedCause;
    if (current) stat(other(target), current.id).damage += dealt;
  };
  g.drawCard = (side, silent) => {
    const s = g.getState()[side];
    const before = s.hand.length;
    if (s.deck.length === 0) log.cause[side] = 'depletion';
    else if (before >= 8) log.cause[side] = 'hoard';
    base.drawCard(side, silent);
    if (s.hand.length > before) stat(side, s.hand[s.hand.length - 1].id).drawn++;
  };
  g.playCard = (side, uid) => {
    const s = g.getState();
    const opp = other(side);
    const card = s[side].hand.find((c) => c.uid === uid);
    const st = stat(side, card.id);
    st.used++;
    if (card.isAttack && s[opp].shield) {
      st.voided++;
      const damage = { hyogen: 2, byodo: 1, iken: 3, teiko: 3, leviathan: 4,
        danketsu: Math.max(1, s[side].field.length),
        igi:s[side].shield?3:1, shosu:s[side].field.length<s[opp].field.length?3:1 }[card.id];
      Object.assign(openShield[opp], { end: 'blocked', by: card.id, damage });
    }
    if (card.id === 'disclosure') {
      log.discUsed[side] = true;
      if (s[opp].shield) openShield[opp].end = 'disclosed';
    }
    if (card.id === 'kokyo') {
      log.cause[side] = 'kokyo';
      openShield[side] = { side, end: 'unused', contract: s[opp].field.some((c) => c.id === 'keiyaku') };
      log.shields.push(openShield[side]);
    }
    const ownGuard = s[side].shield;
    const teiko = s[opp].hand.length;
    current = card;
    base.playCard(side, uid);
    current = null;
    if (card.id === 'igi' && ownGuard && !s[side].shield) openShield[side].end='converted';
    if (card.id === 'kokyo' && s[opp].hand.length > teiko) stat(opp, 'teiko').drawn++;
  };

  // --- 判断。CPUの思考は「自分=state.cpu」で書かれているので、player の番は席を入れ替えて読ませる ---
  const banned = (c) => (configs[acting].ban || []).includes(c.id);
  g.canPlayCard = (side, card) => base.canPlayCard(acting || side, card) && !(acting && banned(card));
  g.findCpuLethal = () => {
    const me = g.getState().cpu;
    const hand = me.hand;
    me.hand = hand.filter((c) => !banned(c));
    try { return base.findCpuLethal(); } finally { me.hand = hand; }
  };
  const kokyoHold = (rule, avoidContract) => {
    const me = g.getState().cpu;
    return me.trust < rule.trust || me.hp > rule.hp || me.shield
      || (rule.afterDisc && !log.discUsed[other(acting)])
      || (avoidContract && g.hasPlayerContract());
  };
  g.shouldCpuHold = (card) => {
    if (card.id === 'umaregu' && g.getState().cpu.trust <= V.umTrust) return true;
    if (card.id === 'kokyo' && configs[acting].kokyo) return kokyoHold(configs[acting].kokyo, true);
    return base.shouldCpuHold(card);
  };
  const greedyChoose = () => {
    const me = g.getState().cpu;
    return me.hand.filter((c) => g.canPlayCard('cpu', c)).filter((c) => {
      if (c.id === 'umaregu') return me.trust > V.umTrust;
      return c.id !== 'kokyo' || !kokyoHold(configs[acting].kokyo || { hp: 10, trust: 2 }, false);
    }).sort((a, b) => g.scoreCpuCard(b) - g.scoreCpuCard(a))[0] || null;
  };
  const choose = (side) => {
    const s = g.getState();
    const swap = () => { [s.player, s.cpu] = [s.cpu, s.player]; };
    acting = side;
    if (side === 'player') swap();
    try {
      return configs[side].brain === 'greedy' ? greedyChoose() : base.chooseCpuCard();
    } finally {
      if (side === 'player') swap();
      acting = null;
    }
  };
  g.chooseCpuCard = () => choose('cpu');

  g.startGame();
  const state = g.getState();
  for (const side of ['player', 'cpu']) {
    const map = configs[side].replace || {};
    for (const pile of [state[side].hand, state[side].deck]) {
      pile.forEach((c, i) => { if (map[c.id]) pile[i] = g.createCardInstance(map[c.id]); });
    }
    log.cards[side] = {};
    for (const c of state[side].hand) { stat(side, c.id).drawn++; stat(side, c.id).opening++; }
  }

  // 自分の番の初めに《生具別尊》の降臨条件（尊厳 V.umHp 以下）を満たした最初の時点で、《生具別尊》を手札に持っていたか
  const noteLow = (side) => {
    const s = state[side];
    if (!log.low[side] && s.hp <= V.umHp) log.low[side] = { held: s.hand.some((c) => c.id === 'umaregu') };
  };
  const startTurn = engine.startTurn ||= g.startTurn;
  g.startTurn = (side) => { startTurn(side); if (!state.gameOver) noteLow(side); };

  while (!state.gameOver && state.turn <= MAX_TURNS) {
    for (let card, i = 0; !state.gameOver && (card = choose('player')); i++) {
      if (i > 100) throw new Error(`stuck: seed ${seed}`);
      g.playCard('player', card.uid);
    }
    g.onPlayerEndTurn();
    for (let i = 0; timers.length; i++) {
      if (i > 100) throw new Error(`stuck: seed ${seed}`);
      timers.shift()();
    }
  }
  if (!state.gameOver) throw new Error(`undecided: seed ${seed}`);

  // checkGameOver と同じ順で勝者を決める
  const winner = state.player.trust <= 0 ? 'cpu' : state.cpu.trust <= 0 ? 'player'
    : state.player.hp <= 0 ? 'cpu' : 'player';
  const loser = other(winner);
  return { winner, turns: state.turn, byTrust: state[loser].trust <= 0, cause: log.cause[loser], log };
}

function runArm(arm, from, to) {
  const engine = createEngine(arm.variant);
  const r = {
    name: arm.name, games: 0, aWins: 0, firstWins: 0, turns: 0, byTrust: 0, causes: {}, cards: {},
    shield: { total: 0, blocked: 0, disclosed: 0, converted: 0, unused: 0, contract: 0, damage: 0, by: {} },
    low: { held: [0, 0], notHeld: [0, 0] }, umUsedBoth: 0,
  };
  let sumSq = 0;
  for (let seed = from; seed <= to; seed++) {
    let pair = 0;
    for (const aSide of ['player', 'cpu']) {
      const configs = { [aSide]: arm.a || {}, [other(aSide)]: arm.b || {} };
      const m = playMatch(engine, configs, seed);
      r.games++;
      pair += m.winner === aSide;
      r.firstWins += m.winner === 'player';
      r.turns += m.turns;
      r.byTrust += m.byTrust;
      const cause = `${m.byTrust ? '信頼' : '尊厳'}:${m.cause}`;
      r.causes[cause] = (r.causes[cause] || 0) + 1;
      // カード別の集計は両席分
      for (const side of ['player', 'cpu']) {
        const won = m.winner === side;
        for (const [id, c] of Object.entries(m.log.cards[side])) {
          const t = r.cards[id] ||= { drawn: 0, used: 0, voided: 0, damage: 0, gUsed: 0, wUsed: 0,
            gIdle: 0, wIdle: 0, gOpen: 0, wOpen: 0, finish: 0 };
          t.drawn += c.drawn; t.used += c.used; t.voided += c.voided; t.damage += c.damage;
          if (c.used) { t.gUsed++; t.wUsed += won; } else if (c.drawn) { t.gIdle++; t.wIdle += won; }
          if (c.opening) { t.gOpen++; t.wOpen += won; }
          if (won && m.cause === id) t.finish++;
        }
        const low = m.log.low[side];
        if (low) { const b = r.low[low.held ? 'held' : 'notHeld']; b[0]++; b[1] += won; }
      }
      r.umUsedBoth += ['player', 'cpu'].every((s) => m.log.cards[s].umaregu?.used);
      for (const s of m.log.shields) {
        r.shield.total++; r.shield[s.end]++; r.shield.contract += s.contract;
        if (s.end === 'blocked') {
          r.shield.damage += s.damage;
          r.shield.by[s.by] = (r.shield.by[s.by] || 0) + 1;
        }
      }
    }
    r.aWins += pair;
    sumSq += (pair / 2) ** 2;
  }
  const n = to - from + 1;
  r.winRate = r.aWins / r.games;
  // 席を入れ替えた2局を1組として標準誤差を出す
  r.ci95 = 1.96 * Math.sqrt(Math.max(0, sumSq / n - r.winRate ** 2) / n);
  r.turns /= r.games;
  return r;
}

const IDS = ['disclosure', 'hyogen', 'shiso', 'kinro', 'seizon', 'byodo', 'gakumon', 'senkyo',
  'danketsu', 'kokyo', 'iken', 'keiyaku', 'mokuhi', 'umaregu', 'leviathan','bocho','igi','shosu','kyukai','toron'];
const NEVER = { ban: ['kokyo'] };

const SUITES = {
  // 使わない・置き換えると勝率がどれだけ動くか
  cards: () => [
    { name: 'mirror/new' },
    { name: 'mirror/greedy', a: { brain: 'greedy' }, b: { brain: 'greedy' } },
    ...['new', 'greedy'].flatMap((brain) => IDS.map((id) => (
      { name: `ban/${brain}/${id}`, a: { brain, ban: [id] }, b: { brain } }))),
    ...IDS.filter((id) => id !== 'hyogen').map((id) => (
      { name: `toHyogen/new/${id}`, a: { replace: { [id]: 'hyogen' } } })),
  ],
  // 《公共の福祉》を使う条件ごとの、「一切使わない」相手・現行CPU相手の勝率
  kokyo: () => {
    const rules = [];
    for (const trust of [2, 3]) for (const hp of [3, 5, 7, 10]) for (const afterDisc of [false, true]) {
      rules.push({ hp, trust, afterDisc });
    }
    const label = (k) => `hp<=${k.hp},trust>=${k.trust}${k.afterDisc ? ',afterDisc' : ''}`;
    return [
      { name: 'new/current vs never', b: NEVER },
      { name: 'greedy/current vs never', a: { brain: 'greedy' }, b: { brain: 'greedy', ...NEVER } },
      ...rules.map((k) => ({ name: `new/${label(k)} vs never`, a: { kokyo: k }, b: NEVER })),
      ...rules.map((k) => ({ name: `new/${label(k)} vs current`, a: { kokyo: k } })),
      ...rules.map((k) => ({ name: `greedy/${label(k)} vs never`,
        a: { brain: 'greedy', kokyo: k }, b: { brain: 'greedy', ...NEVER } })),
    ];
  },
  umaregu: () => {
    const vs = { '現行': {}, '回復8': { umHeal: 8 }, '回復6': { umHeal: 6 }, '回復5': { umHeal: 5 },
      '信頼-1': { umTrust: 1 }, '回復6+信頼-1': { umHeal: 6, umTrust: 1 }, 'ダメージ0': { umDamage: 0 },
      '尊厳2以下': { umHp: 2 }, 'コスト3': { umCost: 3 } };
    return Object.entries(vs).flatMap(([k, variant]) => ['new', 'greedy'].flatMap((brain) => [
      { name: `${k}/${brain}/mirror`, variant, a: { brain }, b: { brain } },
      { name: `${k}/${brain}/ban`, variant, a: { brain, ban: ['umaregu'] }, b: { brain } },
      { name: `${k}/${brain}/toHyogen`, variant, a: { brain, replace: { umaregu: 'hyogen' } }, b: { brain } },
    ]));
  },
  variants: () => {
    const rules = { 'hp3t3': { hp: 3, trust: 3 }, 'hp5t2': { hp: 5, trust: 2 }, 'hp10t3': { hp: 10, trust: 3 },
      'hp10t2': { hp: 10, trust: 2 } };
    const vs = { '現行': {}, 'コスト0': { kokyoCost: 0 }, '無効化で信頼+1': { kokyoRefund: 1 },
      '無効化で1枚引く': { kokyoDraw: 1 }, '公開請求は解除のみ': { discTrust: 0 },
      '公開請求コスト2': { discCost: 2 }, '公開請求コスト3': { discCost: 3 },
      '無効化で信頼+1&公開請求は解除のみ': { kokyoRefund: 1, discTrust: 0 } };
    const kokyo = Object.entries(vs).flatMap(([k, variant]) => [
      { name: `${k}/new/mirror`, variant },
      ...['new', 'greedy'].flatMap((brain) => Object.entries(rules).map(([r, rule]) => (
        { name: `${k}/${brain}/${r} vs never`, variant, a: { brain, kokyo: rule }, b: { brain, ...NEVER } }))),
    ]);
    const sz = { '現行': {}, '生存権コスト3': { seizonCost: 3 }, '生存権コスト2': { seizonCost: 2 },
      '生存権5まで': { seizonFloor: 5 } };
    const seizon = Object.entries(sz).flatMap(([k, variant]) => ['new', 'greedy'].flatMap((brain) => [
      { name: `${k}/${brain}/seizon ban`, variant, a: { brain, ban: ['seizon'] }, b: { brain } },
      { name: `${k}/${brain}/seizon toHyogen`, variant, a: { brain, replace: { seizon: 'hyogen' } }, b: { brain } },
    ]));
    return [...kokyo, ...seizon];
  },
};
// 有望だった案と組み合わせを、別のシードで確かめる
SUITES.followup = () => {
  const um = { '現行': {}, '回復6': { umHeal: 6 }, '信頼-1': { umTrust: 1 }, '尊厳2以下': { umHp: 2 },
    '尊厳2以下+回復6': { umHp: 2, umHeal: 6 }, '尊厳2以下+信頼-1': { umHp: 2, umTrust: 1 },
    'ダメージ1': { umDamage: 1 }, '尊厳2以下+ダメージ1': { umHp: 2, umDamage: 1 } };
  const ko = { '現行': {}, '無効化で信頼+1': { kokyoRefund: 1 }, '無効化で信頼+2': { kokyoRefund: 2 },
    '無効化で信頼+1+1枚引く': { kokyoRefund: 1, kokyoDraw: 1 },
    '無効化で信頼+1+公開請求は解除のみ': { kokyoRefund: 1, discTrust: 0 },
    '生具別尊(尊厳2以下)のみ': { umHp: 2 },
    '生具別尊(尊厳2以下)+無効化で信頼+1': { umHp: 2, kokyoRefund: 1 },
    '生具別尊(尊厳2以下)+無効化で信頼+1+公開請求は解除のみ': { umHp: 2, kokyoRefund: 1, discTrust: 0 } };
  return [
    ...Object.entries(um).flatMap(([k, variant]) => [
      { name: `um/${k}/new/mirror`, variant },
      ...['new', 'greedy'].flatMap((brain) => [
        { name: `um/${k}/${brain}/ban`, variant, a: { brain, ban: ['umaregu'] }, b: { brain } },
        { name: `um/${k}/${brain}/toHyogen`, variant, a: { brain, replace: { umaregu: 'hyogen' } }, b: { brain } },
      ])]),
    { name: 'ref/new/leviathan ban', a: { ban: ['leviathan'] } },
    { name: 'ref/new/leviathan toHyogen', a: { replace: { leviathan: 'hyogen' } } },
    ...Object.entries(ko).flatMap(([k, variant]) => [
      { name: `ko/${k}/new/mirror`, variant },
      ...['new', 'greedy'].flatMap((brain) => [3, 5].map((hp) => (
        { name: `ko/${k}/${brain}/hp${hp}t${hp === 3 ? 3 : 2} vs never`, variant,
          a: { brain, kokyo: { hp, trust: hp === 3 ? 3 : 2 } }, b: { brain, ...NEVER } })))]),
  ];
};
// 調査時の案スイートは、変更前の数値からの差分として読む
for (const name of Object.keys(SUITES)) {
  const arms = SUITES[name];
  SUITES[name] = () => arms().map((arm) => ({ ...arm, variant: { ...BEFORE, ...arm.variant } }));
}
SUITES.all = () => ['cards', 'kokyo', 'umaregu', 'variants', 'followup'].flatMap((s) => SUITES[s]());
// 調整の前後を同じ条件で比べる
SUITES.issue18 = () => [['before', BEFORE], ['after', {}]].flatMap(([label, variant]) => [
  { name: 'mirror', a: {}, b: {} },
  ...['new', 'greedy'].flatMap((brain) => [
    ...[{ hp: 3, trust: 3 }, { hp: 5, trust: 2 }].map((kokyo) => (
      { name: `${brain}/kokyo hp${kokyo.hp}t${kokyo.trust} vs never`, a: { brain, kokyo }, b: { brain, ...NEVER } })),
    ...['umaregu', 'leviathan'].flatMap((id) => [
      { name: `${brain}/${id} ban`, a: { brain, ban: [id] }, b: { brain } },
      { name: `${brain}/${id} toHyogen`, a: { brain, replace: { [id]: 'hyogen' } }, b: { brain } },
    ]),
  ]),
].map((arm) => ({ ...arm, name: `${label}/${arm.name}`, variant })));

async function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const i = args.indexOf(name);
    return i === -1 ? fallback : args[i + 1];
  };
  const suite = option('--suite', 'cards');
  if (!Object.hasOwn(SUITES, suite)) throw new Error(`unknown suite: ${suite}`);
  const [from, to] = option('--seeds', '1-5000').split('-').map(Number);
  const arms = SUITES[suite]();
  const results = new Array(arms.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(os.cpus().length, arms.length) }, () => new Promise((ok, ng) => {
    const w = new Worker(__filename, { workerData: { suite, from, to } });
    const feed = () => (next < arms.length ? w.postMessage(next++) : w.terminate().then(ok));
    w.on('message', ({ i, r }) => { results[i] = r; feed(); });
    w.on('error', ng);
    feed();
  })));
  for (const r of results) {
    console.log(`${r.name}\tA ${(r.winRate * 100).toFixed(1)}% ±${(r.ci95 * 100).toFixed(1)}\t`
      + `n=${r.games}\tturns ${r.turns.toFixed(1)}\ttrust ${(r.byTrust / r.games * 100).toFixed(0)}%\t`
      + `depletion ${((r.causes['信頼:depletion'] || 0) / r.games * 100).toFixed(1)}%`);
  }
  const out = option('--out');
  if (out) fs.writeFileSync(out, JSON.stringify({ suite, from, to, results }, null, 1));
}

if (!isMainThread) {
  const arms = SUITES[workerData.suite]();
  parentPort.on('message', (i) => parentPort.postMessage(
    { i, r: runArm(arms[i], workerData.from, workerData.to) }));
} else if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { createEngine, playMatch, runArm };
