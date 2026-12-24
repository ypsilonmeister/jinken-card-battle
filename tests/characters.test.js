'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadCpu } = require('./helpers/load-cpu');

const IDS = ['standard', 'control', 'bureau', 'populist', 'liberal'];
const ROOT = path.join(__dirname, '..');

// vm の中の値は原型が違うので、比較の前に素のオブジェクトへ写す
const plain = (value) => JSON.parse(JSON.stringify(value));
const characters = (game) => plain(game.run('CPU_CHARACTERS'));

function start(id = 'standard') {
  const game = loadCpu();
  game.run(`selectedCpuId = ${JSON.stringify(id)};`);
  game.context.startGame();
  return game;
}

// 固定盤面。CPUの手番、指定がなければ双方とも初期値・世論10・山札15枚。
function board(id, { hand = [], cpu = {}, player = {}, cpuField = [], playerField = [], deck = 15 } = {}) {
  const game = start(id);
  const { context, state } = game;
  const cards = (ids) => ids.map((card) => context.createCardInstance(card));
  Object.assign(state.cpu, { mana: 10, hand: cards(hand), field: cards(cpuField) }, cpu);
  Object.assign(state.player, { mana: 10, hand: [], field: cards(playerField) }, player);
  state.cpu.deck = cards(Array(deck).fill('shiso'));
  state.active = 'cpu';
  return game;
}

const choose = (game) => game.context.chooseCpuCard()?.id ?? null;
const choices = (options) => Object.fromEntries(IDS.map((id) => [id, choose(board(id, options))]));

test('5体が必要な項目を持ち、名前と絵が重複しない', () => {
  const all = characters(loadCpu());
  assert.deepStrictEqual(Object.keys(all), IDS);
  for (const [key, c] of Object.entries(all)) {
    assert.strictEqual(c.id, key);
    for (const field of ['name', 'title', 'creed', 'style', 'alt']) assert.ok(c[field], `${key}.${field}`);
    assert.ok(fs.statSync(path.join(ROOT, c.portrait)).size <= 300 * 1024, `${key} の絵`);
  }
  for (const field of ['name', 'portrait']) {
    assert.strictEqual(new Set(Object.values(all).map((c) => c[field])).size, IDS.length);
  }
});

test('絵はWebP形式のファイルである', () => {
  for (const id of IDS) {
    const buf = fs.readFileSync(path.join(ROOT, 'assets', 'characters', `${id}.webp`));
    assert.strictEqual(buf.toString('ascii', 0, 4), 'RIFF');
    assert.strictEqual(buf.toString('ascii', 8, 12), 'WEBP');
  }
});

test('点数と得意札のカードが実在し、信頼1では守らない設定になっている', () => {
  const game = loadCpu();
  const cardIds = plain(game.run('Object.keys(CARD_DB)'));
  for (const c of Object.values(characters(game))) {
    for (const id of [...Object.keys(c.policy.scores), ...c.signatureCards]) assert.ok(cardIds.includes(id), id);
    assert.ok(c.policy.guardMinTrust >= 2);
  }
});

test('セリフは25字以内で、必要な場面がそろっている', () => {
  for (const c of Object.values(characters(loadCpu()))) {
    const required = ['start', 'signature', 'pinch', 'win', 'lose'];
    if (c.policy.guardHp >= 1) required.push('guard');
    for (const scene of required) assert.ok(c.lines[scene], `${c.id}.${scene}`);
    for (const line of Object.values(c.lines)) assert.ok([...line].length <= 25, line);
  }
});

test('未知のidは標準になる', () => {
  const { context } = loadCpu();
  for (const id of ['unknown', 'toString', '__proto__', undefined]) {
    assert.strictEqual(context.getCpuCharacter(id).id, 'standard');
  }
});

test('おまかせは5体すべてを返し、再戦しても相手が変わらない', () => {
  const game = loadCpu();
  const picked = [0, 0.2, 0.4, 0.6, 0.8, 0.999999].map((n) => {
    game.run(`Math.random = () => ${n};`);
    return game.context.pickRandomCpuId();
  });
  assert.deepStrictEqual([...new Set(picked)], IDS);
  const again = start(picked[2]);
  again.context.startGame({ type: 'click' });
  assert.strictEqual(again.state.cpuCharacterId, picked[2]);
});

test('相手を変えても、初期値とデッキ構成は同じ', () => {
  const setup = (id) => {
    const { state } = start(id);
    return [state.player, state.cpu].map((s) => ({
      hp: s.hp, trust: s.trust, mana: s.mana,
      cards: plain([...s.deck, ...s.hand].map((c) => c.id).sort()),
    }));
  };
  for (const id of IDS) assert.deepStrictEqual(setup(id), setup('standard'));
});

const only = (expected, card, others = null) =>
  Object.fromEntries(IDS.map((id) => [id, expected.includes(id) ? card : others]));

test('尊厳10の《公共の福祉》は統制主義者だけが使う', () => {
  assert.deepStrictEqual(choices({ hand: ['kokyo'] }), only(['control'], 'kokyo'));
});

test('尊厳3では標準が守り、自由放任者は守らない', () => {
  const picked = choices({ hand: ['kokyo'], cpu: { hp: 3 } });
  assert.strictEqual(picked.standard, 'kokyo');
  assert.strictEqual(picked.liberal, null);
});

test('自由放任者は攻撃、官僚主義者は権利を先にする', () => {
  const picked = choices({ hand: ['hyogen', 'shiso'], cpu: { mana: 2 } });
  assert.strictEqual(picked.liberal, 'hyogen');
  assert.strictEqual(picked.bureau, 'shiso');
});

test('山札7枚のドローは官僚主義者と大衆迎合者だけが行う', () => {
  assert.deepStrictEqual(choices({ hand: ['senkyo'], deck: 7 }), only(['bureau', 'populist'], 'senkyo'));
});

test('防御中の相手に大技を撃つのは自由放任者だけ', () => {
  assert.deepStrictEqual(choices({ hand: ['teiko'], player: { shield: true } }), only(['liberal'], 'teiko'));
});

test('抱え込み回避でも、自由放任者は《公共の福祉》を使わない', () => {
  const options = { hand: Array(8).fill('kokyo') };
  assert.strictEqual(choose(board('standard', options)), 'kokyo');
  assert.strictEqual(choose(board('liberal', options)), null);
});

test('防御中の相手への評価は上書きできず、防御のない相手への請求は上書きできる', () => {
  for (const shield of [true, false]) {
    const game = board('standard', { player: { shield } });
    const score = (id) => game.context.scoreCpuCard(game.context.createCardInstance(id));
    if (!shield) assert.strictEqual(score('disclosure'), 55);
    game.run('Object.assign(CPU_CHARACTERS.standard.policy.scores, { disclosure: 1, teiko: 1 });');
    assert.strictEqual(score('disclosure'), shield ? 200 : 1);
    assert.strictEqual(score('teiko'), shield ? 40 : 1);
  }
});

test('全員がリーサルを優先し、信頼1では《公共の福祉》を使わない', () => {
  for (const id of IDS) {
    assert.strictEqual(choose(board(id, { hand: ['senkyo', 'hyogen'], player: { hp: 2 } })), 'hyogen');
    assert.strictEqual(choose(board(id, { hand: ['kokyo'], cpu: { hp: 1, trust: 1 } })), null);
  }
});

test('選択は状態を変えず、CPUのターンはプレイヤーに戻る', () => {
  for (const id of IDS) {
    const game = start(id);
    const before = JSON.stringify(game.state);
    game.context.chooseCpuCard();
    assert.strictEqual(JSON.stringify(game.state), before);
    game.context.onPlayerEndTurn();
    for (let i = 0; game.timers.length; i++) {
      assert.ok(i < 100);
      game.timers.shift()();
    }
    assert.strictEqual(game.state.active, 'player');
  }
});

test('開始と再戦のセリフは start', () => {
  const game = start('control');
  assert.strictEqual(game.state.cpuLine, 'start');
  game.context.dealDamage('cpu', 10);
  game.context.startGame();
  assert.strictEqual(game.state.cpuLine, 'start');
  assert.strictEqual(game.state.cpuPinchSaid, false);
});

test('pinch は1局1回で、再戦するとまた出る', () => {
  const game = start();
  game.context.dealDamage('cpu', 7);
  assert.strictEqual(game.state.cpuLine, 'pinch');
  Object.assign(game.state, { cpuLine: 'start' });
  game.state.cpu.hp = 10;
  game.context.dealDamage('cpu', 8);
  assert.strictEqual(game.state.cpuLine, 'start');
  game.context.startGame();
  game.context.dealDamage('cpu', 7);
  assert.strictEqual(game.state.cpuLine, 'pinch');
});

test('過労ダメージでも pinch が出る', () => {
  const game = board('standard', { cpuField: ['kinro'], cpu: { hp: 4 } });
  game.state.cpu.field[0].kinroCounter = 2;
  game.context.endTurnEffects('cpu');
  assert.strictEqual(game.state.cpuLine, 'pinch');
});

// CPUのターンの1手だけを進める
function act(id, options) {
  const game = board(id, options);
  game.run('startTurn = () => {};');
  game.context.runCpuTurn();
  return game.state.cpuLine;
}

test('《公共の福祉》で guard、得意札で signature。無効化される時は変えない', () => {
  assert.strictEqual(act('control', { hand: ['kokyo'] }), 'guard');
  assert.strictEqual(act('liberal', { hand: ['hyogen'] }), 'signature');
  assert.strictEqual(act('liberal', { hand: ['hyogen'], player: { shield: true } }), 'start');
});

test('決着のセリフは signature に上書きされない', () => {
  assert.strictEqual(act('liberal', { hand: ['hyogen'], player: { hp: 2 } }), 'win');
  const game = start();
  game.context.dealDamage('cpu', 10);
  assert.strictEqual(game.state.cpuLine, 'lose');
});

test('セリフの更新は乱数を使わない', () => {
  const game = board('liberal', { hand: ['hyogen'] });
  game.run('let calls = 0; Math.random = () => { calls++; return 0; };');
  game.context.updateCpuLine(game.state.cpu.hand[0]);
  assert.strictEqual(game.run('calls'), 0);
});
