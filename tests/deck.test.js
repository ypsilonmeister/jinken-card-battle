'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadGame } = require('./helpers/load-game');

test('デッキ構成: DECK_TEMPLATE は23枚', () => {
  const { DECK_TEMPLATE } = loadGame();
  assert.equal(DECK_TEMPLATE.length, 23);
});

test('デッキ構成: 全カードIDが CARD_DB に定義されている', () => {
  const { CARD_DB, DECK_TEMPLATE } = loadGame();
  const unknown = Array.from(DECK_TEMPLATE).filter((id) => !Object.hasOwn(CARD_DB, id));
  assert.deepEqual(unknown, []);
});
