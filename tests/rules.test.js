'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { newMatch } = require('./helpers/load-game');

const opponentOf = (key) => (key === 'player' ? 'cpu' : 'player');

// 手札にカードを加えて、そのまま使う。
function play(game, sideKey, cardId) {
  const card = game.createCardInstance(cardId);
  game.state[sideKey].hand.push(card);
  game.playCard(sideKey, card.uid);
}

function fillHand(game, sideKey, count) {
  for (let i = 0; i < count; i++) {
    game.state[sideKey].hand.push(game.createCardInstance('hyogen'));
  }
}

function assertDefeat(game, loserKey, reason) {
  assert.equal(game.state.gameOver, true);
  assert.equal(game.element('gameOverTitle').textContent, loserKey === 'player' ? '敗北…' : '勝利！');
  assert.match(game.element('gameOverReason').textContent, reason);
}

for (const me of ['player', 'cpu']) {
  const opp = opponentOf(me);

  describe(`主体: ${me}`, () => {
    test('勝敗判定（尊厳）: 1では続行、0で敗北', () => {
      const game = newMatch();
      game.state[me].hp = 2;
      game.dealDamage(me, 1);
      assert.equal(game.state[me].hp, 1);
      assert.equal(game.state.gameOver, false);

      game.dealDamage(me, 1);
      assert.equal(game.state[me].hp, 0);
      assertDefeat(game, me, /尊厳/);
    });

    test('勝敗判定（信頼）: 1では続行、0で敗北', () => {
      const game = newMatch();
      game.state[me].trust = 1;
      assert.equal(game.checkGameOver(), false);
      assert.equal(game.state.gameOver, false);

      game.state[me].trust = 0;
      assert.equal(game.checkGameOver(), true);
      assertDefeat(game, me, /信用失墜|信頼が尽き/);
    });

    test('《公共の福祉》: 信頼を1消費して防御を構える', () => {
      const game = newMatch();
      play(game, me, 'kokyo');
      assert.equal(game.state[me].trust, 2);
      assert.equal(game.state[me].shield, true);
      assert.equal(game.state.gameOver, false);
    });

    test('《公共の福祉》: 最後の信頼を使うと即敗北', () => {
      const game = newMatch();
      game.state[me].trust = 1;
      play(game, me, 'kokyo');
      assert.equal(game.state[me].trust, 0);
      assertDefeat(game, me, /信用失墜|信頼が尽き/);
    });

    test('公約の抱え込み: 手札7枚なら普通に引ける', () => {
      const game = newMatch();
      const side = game.state[me];
      fillHand(game, me, 7);
      const deck = side.deck.length;
      game.drawCard(me);
      assert.equal(side.hand.length, 8);
      assert.equal(side.deck.length, deck - 1);
      assert.equal(side.trust, 3);
    });

    test('公約の抱え込み: 手札8枚なら引いた1枚を破棄して信頼−1', () => {
      const game = newMatch();
      const side = game.state[me];
      fillHand(game, me, 8);
      const deck = side.deck.length;
      game.drawCard(me);
      assert.equal(side.hand.length, 8);
      assert.equal(side.deck.length, deck - 1);
      assert.equal(side.trust, 2);
      assert.equal(game.state.gameOver, false);
    });

    test('公約の抱え込み: 信頼1なら即敗北', () => {
      const game = newMatch();
      game.state[me].trust = 1;
      fillHand(game, me, 8);
      game.drawCard(me);
      assertDefeat(game, me, /信用失墜|信頼が尽き/);
    });

    test('公約枯渇: 空の山札から引くと信頼−1', () => {
      const game = newMatch();
      const side = game.state[me];
      side.deck.length = 0;
      game.drawCard(me);
      assert.equal(side.hand.length, 0);
      assert.equal(side.trust, 2);
      assert.equal(game.state.gameOver, false);
    });

    test('公約枯渇: 信頼1なら即敗北', () => {
      const game = newMatch();
      game.state[me].trust = 1;
      game.state[me].deck.length = 0;
      game.drawCard(me);
      assertDefeat(game, me, /信用失墜|信頼が尽き/);
    });

    test('《情報公開請求》: 防御中の相手は防御解除と信頼−1、ドローなし', () => {
      const game = newMatch();
      game.state[opp].shield = true;
      const deck = game.state[me].deck.length;
      play(game, me, 'disclosure');
      assert.equal(game.state[opp].shield, false);
      assert.equal(game.state[opp].trust, 2);
      assert.equal(game.state[me].hand.length, 0);
      assert.equal(game.state[me].deck.length, deck);
    });

    test('《情報公開請求》: 防御がなければ1枚引くだけ', () => {
      const game = newMatch();
      const deck = game.state[me].deck.length;
      play(game, me, 'disclosure');
      assert.equal(game.state[opp].trust, 3);
      assert.equal(game.state[me].hand.length, 1);
      assert.equal(game.state[me].deck.length, deck - 1);
    });

    test('《情報公開請求》: 防御中の相手が信頼1なら相手の敗北', () => {
      const game = newMatch();
      game.state[opp].shield = true;
      game.state[opp].trust = 1;
      play(game, me, 'disclosure');
      assertDefeat(game, opp, /信用失墜|信頼が尽き/);
    });

    test('《社会契約》→《抵抗権》: 相手の《公共の福祉》で変換される', () => {
      const game = newMatch();
      game.state[opp].field.push(game.createCardInstance('keiyaku'));
      play(game, me, 'kokyo');
      assert.equal(game.state[opp].field.length, 0);
      assert.deepEqual(Array.from(game.state[opp].hand, (c) => c.id), ['teiko']);
    });
  });
}
