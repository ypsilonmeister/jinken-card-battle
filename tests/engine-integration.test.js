'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CardBattleEngine = require('../engine/engine.js');
const JinkenRules = require('../js/rules.js');
const { newMatch } = require('./helpers/load-game');

const CARDS_PATH = path.join(__dirname, '..', 'js', 'cards.js');

function loadCardData() {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(CARDS_PATH, 'utf8'), ctx, { filename: CARDS_PATH });
  return vm.runInContext('({ CARD_DB, DECK_TEMPLATE })', ctx);
}

describe('共通エンジン統合（ヘッドレス）', () => {
  test('DOM・game.js なしで JinkenRules + CardBattleEngine が動作し、シード決定論を保つ', () => {
    const { CARD_DB, DECK_TEMPLATE } = loadCardData();
    const run = (seed) => {
      const g = CardBattleEngine.createGame({
        seed,
        players: [{ id: 'player', name: 'あなた' }, { id: 'cpu', name: 'CPU' }],
        rules: JinkenRules.buildRules(DECK_TEMPLATE),
        cardDefs: JinkenRules.buildEngineCardDefs(CARD_DB),
      });
      g.start();
      g.advancePhase(); // ready -> main (turn 1 player skip)
      const p = g.playerById('player');
      const c = g.playerById('cpu');
      assert.equal(p.zones.hand.length, 5);
      assert.equal(c.zones.hand.length, 5);
      assert.equal(p.zones.deck.length, DECK_TEMPLATE.length - 5);
      assert.equal(p.resources.mana, 1);
      assert.equal(p.resources.maxMana, 1);
      assert.equal(g.currentPhase().id, 'main');

      const hyogen = g.giveCard('player', 'hyogen', 'hand');
      g.setResource(p, 'mana', 5);
      assert.equal(g.playCard('player', hyogen.uid).ok, true);
      assert.equal(c.resources.hp, 8);
      return JSON.stringify({
        playerDeck: p.zones.deck.map((x) => x.defId),
        playerHand: p.zones.hand.map((x) => x.defId),
        cpuHp: c.resources.hp,
      });
    };

    assert.equal(run(12345), run(12345));
    assert.notEqual(run(12345), run(99999));
  });

  test('複合 playCondition（生具別尊）・beforeCardEffects 無効化・api.rng がエンジン経路で動く', () => {
    const { CARD_DB, DECK_TEMPLATE } = loadCardData();
    const g = CardBattleEngine.createGame({
      seed: 7,
      players: [{ id: 'player' }, { id: 'cpu' }],
      rules: JinkenRules.buildRules(DECK_TEMPLATE),
      cardDefs: JinkenRules.buildEngineCardDefs(CARD_DB),
    });
    assert.equal(typeof g.rng, 'function');
    g.start();
    g.advancePhase();
    const p = g.playerById('player');
    const c = g.playerById('cpu');

    // 複合 AND 条件: hp <= 2 && usedUmaregu == 0
    const umaregu = g.giveCard('player', 'umaregu', 'hand');
    assert.equal(g.canPlay(p, umaregu).ok, false);
    g.setResource(p, 'hp', 2);
    assert.equal(g.canPlay(p, umaregu).ok, true);
    assert.equal(g.playCard('player', umaregu.uid).ok, true);
    assert.equal(p.resources.hp, 10);
    assert.equal(p.resources.usedUmaregu, 1);
    assert.equal(c.resources.hp, 8);

    // 2回目は usedUmaregu == 1 で使用不可
    const umaregu2 = g.giveCard('player', 'umaregu', 'hand');
    g.setResource(p, 'hp', 1);
    assert.equal(g.canPlay(p, umaregu2).ok, false);

    // beforeCardEffects による無効化と信頼+1
    g.setResource(c, 'shield', 1);
    g.setResource(c, 'trust', 2);
    g.setResource(p, 'mana', 5);
    const hyogen = g.giveCard('player', 'hyogen', 'hand');
    assert.equal(g.playCard('player', hyogen.uid).ok, true);
    assert.equal(c.resources.shield, 0);
    assert.equal(c.resources.trust, 3);
    assert.equal(c.resources.hp, 8);
    assert.equal(p.resources.mana, 3);
    assert.ok(p.zones.discard.some((card) => card.uid === hyogen.uid));
  });

  test('onHandOverflow は handLimit: 8 で手札9枚から引いた時も1枚だけ破棄する', () => {
    const { CARD_DB, DECK_TEMPLATE } = loadCardData();
    const g = CardBattleEngine.createGame({
      seed: 1,
      players: [{ id: 'player' }, { id: 'cpu' }],
      rules: JinkenRules.buildRules(DECK_TEMPLATE),
      cardDefs: JinkenRules.buildEngineCardDefs(CARD_DB),
    });
    g.start();
    const p = g.playerById('player');
    while (p.zones.hand.length < 9) g.giveCard('player', 'hyogen', 'hand');
    const deckBefore = p.zones.deck.length;
    g.drawCards(p, 1);
    assert.equal(p.zones.deck.length, deckBefore - 1);
    assert.equal(p.zones.hand.length, 9);
    assert.equal(p.zones.discard.length, 1);
    assert.equal(p.resources.trust, 2);
  });

  test('state.over 途中停止: 公共の福祉の自爆時は社会契約→抵抗権変換が走らない', () => {
    const { CARD_DB, DECK_TEMPLATE } = loadCardData();
    const g = CardBattleEngine.createGame({
      seed: 1,
      players: [{ id: 'player' }, { id: 'cpu' }],
      rules: JinkenRules.buildRules(DECK_TEMPLATE),
      cardDefs: JinkenRules.buildEngineCardDefs(CARD_DB),
    });
    g.start();
    const p = g.playerById('player');
    const c = g.playerById('cpu');
    g.setResource(p, 'trust', 1);
    g.setResource(p, 'mana', 5);
    g.giveCard('cpu', 'keiyaku', 'field');
    const kokyo = g.giveCard('player', 'kokyo', 'hand');
    g.playCard('player', kokyo.uid);
    assert.equal(g.state.over, true);
    assert.equal(g.state.winner, 'cpu');
    assert.equal(c.zones.field.length, 1);
    assert.ok(!c.zones.hand.some((card) => card.defId === 'teiko'));
  });
});

describe('信頼が尽きた後は、同じカードの残りの処理で盤面を動かさない', () => {
  function newGame() {
    const { CARD_DB, DECK_TEMPLATE } = loadCardData();
    const g = CardBattleEngine.createGame({
      seed: 1,
      players: [{ id: 'player' }, { id: 'cpu' }],
      rules: JinkenRules.buildRules(DECK_TEMPLATE),
      cardDefs: JinkenRules.buildEngineCardDefs(CARD_DB),
    });
    g.start();
    const p = g.playerById('player');
    g.setResource(p, 'trust', 1);
    g.setResource(p, 'mana', 5);
    while (p.zones.hand.length < 8) g.giveCard('player', 'hyogen', 'hand');
    return { g, p };
  }

  test('《学問の自由》2枚目の抱え込みでは、引いた札を捨てない', () => {
    const { g, p } = newGame();
    g.giveCard('player', 'hyogen', 'hand');
    const card = g.giveCard('player', 'gakumon', 'hand');
    g.playCard('player', card.uid);
    assert.equal(g.state.winner, 'cpu');
    assert.equal(p.zones.hand.length, 10); // 使用後9枚。1枚目は破棄、2枚目は残る
  });

  test('《選挙権》のドローで信頼が尽きたら、世論は増えない', () => {
    const { g, p } = newGame();
    g.giveCard('player', 'hyogen', 'hand');
    const card = g.giveCard('player', 'senkyo', 'hand');
    g.playCard('player', card.uid);
    assert.equal(g.state.winner, 'cpu');
    assert.equal(p.resources.mana, 5);
  });
});

describe('アダプタ互換契約と3フェイズ進行', () => {
  test('state ファサードは engine.state と同期し、UID 非衝突・enumerable を満たす', () => {
    const game = newMatch();
    const eng = game.getEngine();
    const p = eng.playerById('player');

    assert.equal(game.state.player.maxHp, 10);
    assert.equal(game.state.player.maxTrust, 3);
    assert.equal(game.state.turn, eng.state.turn);
    assert.equal(game.state.gameOver, eng.state.over);

    // JSON.stringify がファサードとデコレート済みカードのプロパティを含む
    const card = game.createCardInstance('hyogen');
    assert.match(card.uid, /^ext\d+$/);
    const engineCard = p.zones.deck[0];
    assert.match(engineCard.uid, /^c\d+$/);
    assert.notEqual(card.uid, engineCard.uid);

    game.state.player.hand.push(card);
    const parsed = JSON.parse(JSON.stringify(game.state));
    assert.equal(parsed.player.hp, 10);
    assert.equal(parsed.player.hand[0].id, 'hyogen');
    assert.equal(parsed.player.hand[0].name, '表現の自由');
    assert.equal(parsed.player.hand[0].cost, 2);
    assert.equal(parsed.player.hand[0].isAttack, true);
    assert.equal(parsed.player.hand[0].kinroCounter, 0);

    // ファサードへの書き込みが engine.state に反映される
    game.state.player.hp = 6;
    assert.equal(p.resources.hp, 6);
    game.state.player.silence = true;
    assert.equal(p.states.some((s) => s.id === 'silence'), true);
    game.state.player.silence = false;
    assert.equal(p.states.some((s) => s.id === 'silence'), false);
  });

  test('過労死決着時（プレイヤー・CPU双方）に生存権は回復せず、active と turn は進まない', () => {
    // プレイヤー側
    const g1 = newMatch();
    const kinro1 = g1.createCardInstance('kinro');
    kinro1.kinroCounter = 2;
    g1.state.player.field.push(kinro1, g1.createCardInstance('seizon'));
    g1.state.player.hp = 1;
    const turnBefore1 = g1.state.turn;
    g1.onPlayerEndTurn();
    assert.equal(g1.state.gameOver, true);
    assert.equal(g1.state.player.hp, 0);
    assert.equal(g1.state.active, 'player');
    assert.equal(g1.state.turn, turnBefore1);

    // CPU 側
    const g2 = newMatch();
    g2.state.active = 'cpu';
    const kinro2 = g2.createCardInstance('kinro');
    kinro2.kinroCounter = 2;
    g2.state.cpu.field.push(kinro2, g2.createCardInstance('seizon'));
    g2.state.cpu.hp = 1;
    const turnBefore2 = g2.state.turn;
    g2.endCpuTurn();
    assert.equal(g2.state.gameOver, true);
    assert.equal(g2.state.cpu.hp, 0);
    assert.equal(g2.state.active, 'cpu');
    assert.equal(g2.state.turn, turnBefore2);
  });

  test('決着後の playCard はマナ消費・演出・捨て札移動を行わない', () => {
    const events = [];
    const Fx = { emit: (type, detail) => events.push({ type, ...detail }) };
    const game = newMatch({ Fx });
    game.dealDamage('cpu', 10);
    assert.equal(game.state.gameOver, true);

    events.length = 0;
    const card = game.createCardInstance('hyogen');
    game.state.player.hand.push(card);
    game.state.player.mana = 5;
    game.playCard('player', card.uid);

    assert.equal(game.state.player.mana, 5);
    assert.equal(game.state.player.hand.length, 1);
    assert.equal(game.getEngine().playerById('player').zones.discard.length, 0);
    assert.deepEqual(events, []);
  });

  test('api.giveCard で生成された《抵抗権》がデコレート済みである', () => {
    const game = newMatch();
    game.state.cpu.field.push(game.createCardInstance('keiyaku'));
    const kokyo = game.createCardInstance('kokyo');
    game.state.player.hand.push(kokyo);
    game.playCard('player', kokyo.uid);

    const teiko = game.state.cpu.hand[0];
    assert.ok(teiko);
    assert.equal(teiko.defId, 'teiko');
    assert.equal(teiko.id, 'teiko');
    assert.equal(teiko.name, '抵抗権');
    assert.equal(teiko.cost, 0);
    assert.equal(teiko.isAttack, true);
    assert.equal(teiko.type, '行使');
  });
});
