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

    test('《公共の福祉》: 無効化に成功すると信頼が1戻る', () => {
      const game = newMatch();
      play(game, me, 'kokyo');
      play(game, opp, 'hyogen');
      assert.equal(game.state[me].hp, 10);
      assert.equal(game.state[me].shield, false);
      assert.equal(game.state[me].trust, 3);
      assert.ok(game.state.logs.some((l) => l.includes('信頼 +1')));
    });

    test('《公共の福祉》: 回復しても信頼は上限3を超えない', () => {
      const game = newMatch();
      game.state[me].shield = true;
      play(game, opp, 'hyogen');
      assert.equal(game.state[me].trust, 3);
      assert.ok(!game.state.logs.some((l) => l.includes('信頼 +1')));
    });

    test('《公共の福祉》: 情報公開請求で解除された時は信頼が戻らない', () => {
      const game = newMatch();
      play(game, me, 'kokyo');
      play(game, opp, 'disclosure');
      assert.equal(game.state[me].shield, false);
      assert.equal(game.state[me].trust, 1);
    });

    test('《生具別尊》: 尊厳3では使えない', () => {
      const game = newMatch();
      game.state[me].hp = 3;
      play(game, me, 'umaregu');
      assert.equal(game.state[me].hp, 3);
      assert.equal(game.state[me].usedUmaregu, false);
      assert.equal(game.state[me].hand.length, 1);
      assert.equal(game.state[opp].hp, 10);
    });

    test('《生具別尊》: 尊厳2で降臨する', () => {
      const game = newMatch();
      game.state[me].hp = 2;
      play(game, me, 'umaregu');
      assert.equal(game.state[me].hp, 10);
      assert.equal(game.state[me].usedUmaregu, true);
      assert.equal(game.state[opp].hp, 8);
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

// 結末のエピローグ（Issue #1）。期待値は実装の表を参照せず、ここに直接書く。
const EPILOGUE = {
  player: {
    kokyo: '守るための言葉を、守る側が使い果たした。',
    disclosure: '開示された文書の山の前で、統制は言葉を失った。',
    hoard: '抱えた公約の重さで、相手は立っていられなくなった。',
    deckout: '約束の在庫が尽きた。相手には、もう言うべきことが残っていなかった。',
    dignity: '力は尽きた。だが、尽きたのは相手の力のほうだった。',
  },
  cpu: {
    kokyo: '最も便利な魔法の言葉を、あなたが最後まで使った。',
    disclosure: '開示されたのは、あなたが構えていた理由のほうだった。',
    hoard: '抱えたままでは、次の一歩は出なかった。',
    deckout: '出せる公約は、もう一枚もなかった。信じる理由も、一緒に尽きていた。',
    dignity: '尊厳は奪われた。ただし、奪われたという記録だけは残った。',
  },
};

// loser を、実際のカード使用・ドロー・ダメージで敗北させる。
const ENDINGS = {
  kokyo(game, loser) {
    game.state[loser].trust = 1;
    play(game, loser, 'kokyo');
  },
  disclosure(game, loser) {
    game.state[loser].trust = 1;
    game.state[loser].shield = true;
    play(game, opponentOf(loser), 'disclosure');
  },
  hoard(game, loser) {
    game.state[loser].trust = 1;
    fillHand(game, loser, 8);
    game.drawCard(loser);
  },
  deckout(game, loser) {
    game.state[loser].trust = 1;
    game.state[loser].deck.length = 0;
    game.drawCard(loser);
  },
  dignity(game, loser) {
    game.state[loser].hp = 1;
    game.dealDamage(loser, 1);
  },
};

function assertEpilogue(game, text) {
  const el = game.element('gameOverEpilogue');
  assert.equal(game.state.gameOver, true);
  assert.equal(el.textContent, text);
  assert.equal(el.classList.contains('hidden'), text === '');
}

// 原因タグを付けずに信頼を0にして決着させる。
function endWithoutCause(game, loser) {
  game.state[loser].trust = 0;
  assert.equal(game.checkGameOver(), true);
}

describe('エピローグ', () => {
  for (const winner of ['player', 'cpu']) {
    const loser = opponentOf(winner);

    for (const [ending, finish] of Object.entries(ENDINGS)) {
      test(`勝者 ${winner}・終わり方 ${ending}`, () => {
        const game = newMatch();
        // スタブは index.html を読まないので、初期状態の hidden をここで付ける。
        game.element('gameOverEpilogue').classList.add('hidden');
        finish(game, loser);
        assertEpilogue(game, EPILOGUE[winner][ending]);
      });
    }

    test(`勝者 ${winner}: 原因タグがなければエピローグなし`, () => {
      const game = newMatch();
      endWithoutCause(game, loser);
      assertEpilogue(game, '');
    });

    test(`勝者 ${winner}: 続行した時の原因タグは残らない`, () => {
      const game = newMatch();
      play(game, loser, 'kokyo');
      assert.equal(game.state.gameOver, false);
      endWithoutCause(game, loser);
      assertEpilogue(game, '');
    });

    test(`勝者 ${winner}: 最後に信頼が減った原因の文になる`, () => {
      const game = newMatch();
      play(game, loser, 'kokyo');
      game.state[loser].trust = 1;
      game.state[loser].deck.length = 0;
      game.drawCard(loser);
      assertEpilogue(game, EPILOGUE[winner].deckout);
    });

    test(`勝者 ${winner}: 決着後の《学問の自由》2枚目でエピローグは変わらない`, () => {
      const game = newMatch();
      const side = game.state[loser];
      side.trust = 1;
      fillHand(game, loser, 8);
      side.deck.length = 1;
      play(game, loser, 'gakumon'); // 使用後の手札は8枚、山札は1枚
      assert.equal(side.deck.length, 0);
      assert.equal(side.trust, -1); // 2枚目で公約枯渇まで進んでいる
      assertEpilogue(game, EPILOGUE[winner].hoard);
    });
  }

  test('再戦で原因タグと表示が切り替わる', () => {
    const game = newMatch();
    endWithoutCause(game, 'cpu');
    assertEpilogue(game, '');

    game.startGame();
    ENDINGS.dignity(game, 'cpu');
    assertEpilogue(game, EPILOGUE.player.dignity);

    game.startGame();
    endWithoutCause(game, 'cpu');
    assertEpilogue(game, '');
  });

  test('startGame() で原因タグが null に戻る', () => {
    const game = newMatch();
    ENDINGS.kokyo(game, 'player');
    assert.equal(game.state.trustLossCause, 'kokyo');
    game.startGame();
    assert.equal(game.state.trustLossCause, null);
  });
});
