'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { newMatch } = require('./helpers/load-game');
const { loadCpu } = require('./helpers/load-cpu');

function recorded() {
  const events = [];
  // vm 側の値をそのまま比べられるように写し取る。
  const Fx = { emit: (type, detail) => events.push({ type, ...(detail && JSON.parse(JSON.stringify(detail))) }) };
  const game = newMatch({ Fx });
  events.length = 0;
  return { game, events };
}

function play(game, side, id) {
  const card = game.createCardInstance(id);
  game.state[side].hand.push(card);
  game.playCard(side, card.uid);
  return card;
}

const only = (events, type) => events.filter((e) => e.type === type);
const types = (events) => events.map((e) => e.type);

describe('通知', () => {
  test('カード使用と対戦開始', () => {
    const { game, events } = recorded();
    const card = play(game, 'player', 'hyogen');
    assert.deepEqual(events, [
      { type: 'play', side: 'player', uid: card.uid, id: 'hyogen', cardType: '行使', isAttack: true },
      { type: 'damage', side: 'cpu', amount: 2, hp: 8 },
    ]);
    game.startGame();
    assert.equal(events.at(-1).type, 'reset');
  });

  test('黙秘で0になったダメージも出す', () => {
    const { game, events } = recorded();
    game.state.cpu.silence = true;
    game.dealDamage('cpu', 1);
    assert.deepEqual(events, [{ type: 'damage', side: 'cpu', amount: 0, hp: 10 }]);
  });

  test('信頼減少の4原因', () => {
    let { game, events } = recorded();
    game.state.cpu.deck.length = 0;
    game.drawCard('cpu');
    assert.deepEqual(events, [{ type: 'trust', side: 'cpu', to: 2, cause: 'depletion' }]);

    ({ game, events } = recorded());
    for (let i = 0; i < 8; i++) game.state.player.hand.push(game.createCardInstance('hyogen'));
    game.drawCard('player');
    assert.deepEqual(events, [{ type: 'trust', side: 'player', to: 2, cause: 'hoard' }]);

    ({ game, events } = recorded());
    game.state.cpu.shield = true;
    play(game, 'player', 'disclosure');
    assert.deepEqual(only(events, 'trust'), [{ type: 'trust', side: 'cpu', to: 2, cause: 'disclosure' }]);

    ({ game, events } = recorded());
    play(game, 'player', 'kokyo');
    assert.deepEqual(types(events), ['play', 'guard', 'trust']);
    assert.deepEqual(only(events, 'trust'), [{ type: 'trust', side: 'player', to: 2, cause: 'kokyo' }]);
  });

  test('信頼での決着は、一度だけ減らして通知し、エピローグも出す', () => {
    for (const [prepare, cause, text] of [
      [(game) => { game.state.cpu.deck.length = 0; }, 'depletion', /在庫が尽きた/],
      [(game) => { for (let i = 0; i < 8; i++) game.state.cpu.hand.push(game.createCardInstance('hyogen')); }, 'hoard', /公約の重さ/],
    ]) {
      const { game, events } = recorded();
      game.state.cpu.trust = 1;
      prepare(game);
      game.drawCard('cpu', true);
      assert.equal(game.state.cpu.trust, 0);
      assert.deepEqual(events, [{ type: 'trust', side: 'cpu', to: 0, cause }, { type: 'gameover', winner: 'player' }]);
      assert.match(game.element('gameOverEpilogue').textContent, text);
    }
  });

  test('決着では trust・damage が gameover より先に出る', () => {
    let { game, events } = recorded();
    game.state.player.trust = 1;
    play(game, 'player', 'kokyo');
    assert.deepEqual(types(events), ['play', 'guard', 'trust', 'gameover']);
    assert.equal(events.at(-1).winner, 'cpu');

    ({ game, events } = recorded());
    game.state.cpu.hp = 1;
    play(game, 'player', 'hyogen');
    assert.deepEqual(types(events), ['play', 'damage', 'gameover']);
  });

  test('回復は実際に増えた量。0なら出さない', () => {
    const { game, events } = recorded();
    const run = game.state;
    run.player.hp = 1;
    play(game, 'player', 'umaregu');
    assert.deepEqual(only(events, 'heal'), [{ type: 'heal', side: 'player', amount: 9 }]);
  });

  for (const [name, hp, expected] of [['増える', 9, [1]], ['満タン', 10, []]]) {
    test(`《思想及び良心の自由》: ${name}`, () => {
      const events = [];
      const game = loadCpu();
      game.context.Fx = { emit: (type, detail) => events.push({ type, ...detail }) };
      game.context.startGame();
      game.state.player.field.push(game.run("createCardInstance('shiso')"), game.run("createCardInstance('shiso')"));
      game.state.player.hp = hp;
      game.context.startTurn('player');
      assert.deepEqual(events.filter((e) => e.type === 'heal').map((e) => e.amount), expected);
    });
  }

  test('《生存権》の回復', () => {
    const events = [];
    const game = loadCpu();
    game.context.Fx = { emit: (type, detail) => events.push({ type, ...detail }) };
    game.context.startGame();
    game.state.player.field.push(game.run("createCardInstance('seizon')"));
    game.state.player.hp = 1;
    game.context.endTurnEffects('player');
    assert.deepEqual(events.filter((e) => e.type === 'heal').map((e) => e.amount), [2]);
  });

  test('無効化・破壊・《抵抗権》', () => {
    let { game, events } = recorded();
    game.state.cpu.shield = true;
    play(game, 'player', 'hyogen');
    assert.deepEqual(types(events), ['play', 'negate']);
    assert.deepEqual(events[1], { type: 'negate', side: 'cpu', id: 'hyogen' });

    for (const id of ['byodo', 'iken', 'leviathan']) {
      ({ game, events } = recorded());
      const target = game.createCardInstance('shiso');
      game.state.cpu.field.push(target);
      game.state.player.hp = 5;
      play(game, 'player', id);
      assert.deepEqual(only(events, 'destroy'), [{ type: 'destroy', side: 'cpu', uids: [target.uid] }]);
    }

    ({ game, events } = recorded());
    const contract = game.createCardInstance('keiyaku');
    game.state.cpu.field.push(contract);
    play(game, 'player', 'kokyo');
    assert.deepEqual(only(events, 'resist'), [{ type: 'resist', side: 'cpu', contractUid: contract.uid }]);
  });
});

describe('切り離し', () => {
  // 同じ乱数で、手札の先頭から使えるだけ使う対戦を最後まで進める。
  function match(seed, Fx) {
    const game = loadCpu();
    if (Fx) game.context.Fx = Fx;
    game.context.console = { warn() {} };
    let a = seed;
    game.context.random = () => (a = (a * 48271) % 2147483647) / 2147483647;
    game.run('Math.random = random;');
    game.context.startGame();
    while (!game.state.gameOver && game.state.turn < 200) {
      for (let card; !game.state.gameOver
        && (card = game.state.player.hand.find((c) => game.context.canPlayCard('player', c)));) {
        game.context.playCard('player', card.uid);
      }
      game.context.onPlayerEndTurn();
      while (game.timers.length) game.timers.shift()();
    }
    return JSON.stringify(game.state);
  }

  test('演出なし・正常・常に例外の3通りで同じ結果になり、最後まで進む', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const base = match(seed);
      assert.equal(JSON.parse(base).gameOver, true);
      assert.equal(match(seed, { emit() {} }), base);
      assert.equal(match(seed, { emit() { throw new Error('boom'); } }), base);
    }
  });
});
