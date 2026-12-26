'use strict';
// engine/engine.js・js/cards.js・js/rules.js・js/game.js を node:vm で読み込み、DOM だけをスタブに置き換える。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// GAME_JS_DIR は、壊した複製に対してテストが赤になることを確かめる時に使う。
const ROOT_DIR = path.join(__dirname, '..', '..');
const ENGINE_FILE = path.join(ROOT_DIR, 'engine', 'engine.js');
const JS_DIR = process.env.GAME_JS_DIR || path.join(ROOT_DIR, 'js');

// 表示・非表示を調べられるように、クラス名を保持する。
function stubClassList() {
  const names = new Set();
  return {
    add(...added) { for (const n of added) names.add(n); },
    remove(...removed) { for (const n of removed) names.delete(n); },
    toggle(name, force = !names.has(name)) {
      if (force) names.add(name);
      else names.delete(name);
      return Boolean(force);
    },
    contains: (name) => names.has(name),
  };
}

function stubElement() {
  return {
    textContent: '',
    className: '',
    offsetWidth: 0,
    classList: stubClassList(),
  };
}

// 呼ぶたびに新しいコンテキストを作り、テスト間で状態を共有しない。
// Fx を渡すと、game.js の通知を受け取る演出の代役として差し込む。
function loadGame({ Fx, Feedback } = {}) {
  const elements = new Map();
  const context = vm.createContext({
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, stubElement());
        return elements.get(id);
      },
    },
    render() {},
    setTimeout() {},
    ...(Fx && { Fx }),
    ...(Feedback && { CardBattleFeedback:Feedback }),
  });

  vm.runInContext(fs.readFileSync(ENGINE_FILE, 'utf8'), context, { filename: ENGINE_FILE });
  for (const file of ['cards.js', 'rules.js', 'moments.js', 'game.js']) {
    const filename = path.join(JS_DIR, file);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }

  // const・let はコンテキストのプロパティにならないので、式を評価して取り出す。
  const game = vm.runInContext(`({
    CARD_DB, DECK_TEMPLATE, JinkenRules, CardBattleEngine, createCardInstance, startGame,
    drawCard, dealDamage, checkGameOver, playCard, canPlayCard, startTurn, endTurnEffects,
    onPlayerEndTurn, endCpuTurn, getEngine,
    get state() { return state; },
  })`, context);
  game.element = (id) => context.document.getElementById(id);
  return game;
}

// 対戦を開始し、手札と場が空・世論10の状態にする。
function newMatch(options) {
  const game = loadGame(options);
  game.startGame();
  for (const side of [game.state.player, game.state.cpu]) {
    side.hand.length = 0;
    side.field.length = 0;
    side.mana = 10;
  }
  return game;
}

module.exports = { loadGame, newMatch };
