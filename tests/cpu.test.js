'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadCpu } = require('./helpers/load-cpu');

// 固定盤面を作る。CPUの手番、指定がなければ双方とも初期値・世論10・山札15枚。
function board({ hand = [], cpu = {}, player = {}, cpuField = [], playerField = [], deck = 15 } = {}) {
  const game = loadCpu();
  game.context.startGame();
  const { context, state } = game;
  const cards = (ids) => ids.map((id) => context.createCardInstance(id));
  Object.assign(state.cpu, { mana: 10, hand: cards(hand), field: cards(cpuField) }, cpu);
  Object.assign(state.player, { mana: 10, hand: [], field: cards(playerField) }, player);
  state.cpu.deck = cards(Array(deck).fill('shiso'));
  state.active = 'cpu';
  return game;
}

const choose = (game) => game.context.chooseCpuCard()?.id ?? null;

// 選んだカードを使い切るまで進め、使った順に id を返す。
function playOut(game) {
  const used = [];
  for (let card; !game.state.gameOver && (card = game.context.chooseCpuCard());) {
    assert.ok(used.length < 20, '手数が上限を超えた');
    used.push(card.id);
    game.context.playCard('cpu', card.uid);
  }
  return used;
}

const eight = (first) => [...first, ...Array(8 - first.length).fill('kokyo')];
// 使用条件を満たさず、手札の枚数だけを埋めるカード（尊厳10では使えない）
const filler = (first, size) => [...first, ...Array(size - first.length).fill('umaregu')];

test('リーサルがあればドローより先に使う', () => {
  const game = board({ hand: ['senkyo', 'hyogen'], player: { hp: 2 } });
  assert.strictEqual(choose(game), 'hyogen');
});

test('防御中で信頼1の相手には情報公開請求で勝つ', () => {
  const game = board({ hand: ['disclosure'], player: { shield: true, trust: 1 } });
  playOut(game);
  assert.strictEqual(game.state.player.trust, 0);
});

test('軽い攻撃で防御を剥がし、抵抗権でとどめを刺す', () => {
  const game = board({ hand: ['teiko', 'hyogen'], player: { shield: true, hp: 3 } });
  assert.deepStrictEqual(playOut(game), ['hyogen', 'teiko']);
  assert.strictEqual(game.state.player.hp, 0);
});

test('黙秘で1残る場合はリーサルと判定しない', () => {
  const game = board({ hand: ['hyogen'], player: { hp: 2, silence: true } });
  assert.strictEqual(game.context.findCpuLethal(), null);
});

test('防御に吸収されても黙秘は残るものとして数える', () => {
  const game = board({ hand: ['hyogen', 'hyogen'], player: { hp: 2, silence: true, shield: true } });
  assert.strictEqual(game.context.findCpuLethal(), null);
});

test('防御のない相手への情報公開請求はリーサルと判定しない', () => {
  const game = board({ hand: ['disclosure'], player: { trust: 1 } });
  assert.strictEqual(game.context.findCpuLethal(), null);
});

test('生具別尊は防御を貫通する', () => {
  const game = board({ hand: ['umaregu'], cpu: { hp: 2 }, player: { hp: 2, shield: true } });
  assert.deepStrictEqual(playOut(game), ['umaregu']);
  assert.strictEqual(game.state.player.hp, 0);
});

test('尊厳3では生具別尊をリーサル探索に含めない', () => {
  const game = board({ hand: ['umaregu'], cpu: { hp: 3 }, player: { hp: 2, shield: true } });
  assert.strictEqual(game.context.findCpuLethal(), null);
});

test('違憲立法審査権を生具別尊より先に使う', () => {
  const game = board({ hand: ['umaregu', 'iken'], cpu: { hp: 2, mana: 4 }, player: { hp: 5 } });
  assert.deepStrictEqual(playOut(game), ['iken', 'umaregu']);
  assert.strictEqual(game.state.player.hp, 0);
});

test('権利を並べて団結権の打点を上げて勝つ', () => {
  const game = board({ hand: ['danketsu', 'shiso', 'shiso'], player: { hp: 2 } });
  playOut(game);
  assert.strictEqual(game.state.player.hp, 0);
});

test('防御中の相手には抵抗権を温存する', () => {
  const game = board({ hand: ['teiko'], player: { shield: true } });
  assert.strictEqual(choose(game), null);
});

test('使用条件を満たさない違憲立法審査権は選ばず、ターンが終わる', () => {
  const game = board({ hand: ['iken'], cpu: { hp: 6 }, player: { shield: true, hp: 3 } });
  assert.strictEqual(choose(game), null);
});

test('防御中の相手には権利を先に使い、軽い攻撃は後にする', () => {
  const game = board({ hand: ['hyogen', 'shiso'], player: { shield: true } });
  assert.deepStrictEqual(playOut(game), ['shiso', 'hyogen']);
});

test('公共の福祉は信頼1では使わない', () => {
  assert.strictEqual(choose(board({ hand: ['kokyo'], cpu: { trust: 1, hp: 3 } })), null);
  assert.strictEqual(choose(board({ hand: eight([]), cpu: { trust: 1, hp: 3 } })), null);
});

test('公共の福祉は信頼2や相手の社会契約がある場では使わない', () => {
  assert.strictEqual(choose(board({ hand: ['kokyo'], cpu: { trust: 2, hp: 3 } })), null);
  assert.strictEqual(choose(board({ hand: ['kokyo'], cpu: { hp: 3 }, playerField: ['keiyaku'] })), null);
});

test('公共の福祉は信頼3・尊厳3なら使う', () => {
  assert.strictEqual(choose(board({ hand: ['kokyo'], cpu: { hp: 3 } })), 'kokyo');
});

test('山札を8枚残せないドローは見送る', () => {
  assert.strictEqual(choose(board({ hand: ['senkyo'], deck: 8 })), null);
  assert.strictEqual(choose(board({ hand: ['senkyo'], deck: 9 })), 'senkyo');
});

test('手札があふれるドローは見送る', () => {
  assert.strictEqual(choose(board({ hand: filler(['gakumon'], 8) })), null);
  assert.strictEqual(choose(board({ hand: filler(['gakumon'], 7) })), 'gakumon');
});

test('手札8枚で他に手がなければ公共の福祉で減らす', () => {
  const stuck = { hand: eight([]), cpu: { trust: 2 } };
  assert.strictEqual(choose(board(stuck)), 'kokyo');
  assert.strictEqual(choose(board({ ...stuck, deck: 0 })), null);
  assert.strictEqual(choose(board({ ...stuck, hand: [...eight([]), 'kokyo'] })), null);
  assert.strictEqual(choose(board({ ...stuck, playerField: ['keiyaku'] })), null);
});

test('手札8枚の退避は温存した攻撃を先に使い、信頼を払わない', () => {
  const game = board({ hand: eight(['teiko']), cpu: { trust: 2 }, player: { shield: true } });
  assert.strictEqual(choose(game), 'teiko');
  playOut(game);
  assert.strictEqual(game.state.cpu.trust, 2);
});

test('相手の手札の中身が変わっても選択は変わらない', () => {
  const picks = [['teiko', 'leviathan'], ['shiso', 'shiso']].map((ids) => {
    const game = board({ hand: ['hyogen', 'kokyo', 'senkyo'], cpu: { hp: 3 } });
    game.state.player.hand = ids.map((id) => game.context.createCardInstance(id));
    return choose(game);
  });
  assert.strictEqual(picks[0], picks[1]);
});

test('chooseCpuCard は状態を変更しない', () => {
  const game = board({ hand: ['danketsu', 'shiso', 'hyogen', 'senkyo'], player: { hp: 4, shield: true } });
  const before = JSON.stringify(game.state);
  game.context.chooseCpuCard();
  assert.strictEqual(JSON.stringify(game.state), before);
});

test('CPUのターンはプレイヤーの手番に戻る', () => {
  const game = board({ hand: ['shiso', 'hyogen'] });
  game.context.runCpuTurn();
  for (let i = 0; game.timers.length; i++) {
    assert.ok(i < 20, '手数が上限を超えた');
    game.timers.shift()();
  }
  assert.strictEqual(game.state.active, 'player');
});
