'use strict';
// 発動前の表示（《選挙権》の世論）と、手札下の《違憲立法審査権》の案内。
// cards.js・rules.js・game.js に art.js と render.js を足して node:vm で動かし、DOM だけを代役にする。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function element() {
  const classes = new Set();
  return {
    children: [], dataset: {}, style: {}, textContent: '', innerHTML: '', className: '', offsetWidth: 0,
    classList: {
      add: (...n) => n.forEach((c) => classes.add(c)),
      remove: (...n) => n.forEach((c) => classes.delete(c)),
      toggle: (n, on = !classes.has(n)) => { if (on) classes.add(n); else classes.delete(n); return on; },
      contains: (n) => classes.has(n),
    },
    append(child) { this.children.push(child); },
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {}, getAttribute() { return ''; }, addEventListener() {}, querySelector() { return null; },
  };
}

function boot() {
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const context = vm.createContext({
    document: { getElementById: byId, createElement: element, addEventListener() {} },
    addEventListener() {},
    gameBoot: true, // render.js が自分で対戦を始めないようにする
    setTimeout() {},
  });
  context.window = context; // 各ファイルは window に公開するので、コンテキスト自身を window にする
  for (const file of ['engine/engine.js', 'js/art.js', 'js/cards.js', 'js/rules.js', 'js/characters.js', 'js/game.js', 'js/render.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  }
  const run = (code) => vm.runInContext(code, context);
  run('startGame(1)');
  return { byId, run };
}

// 手札を指定の札だけにする
function handOf(game, ids) {
  game.run(`state.player.hand = ${JSON.stringify(ids)}.map(createCardInstance)`);
}

function decision(game) {
  game.run('openCardZoom(state.player.hand[0])');
  return game.byId('zoomCardMount').children.at(-1).textContent;
}

test('《選挙権》の発動前表示は、効果の世論+1を含む', () => {
  const game = boot();
  handOf(game, ['senkyo']);
  assert.equal(decision(game), '世論 1 → 2（選挙権の効果で+1） ／ 1枚引く');
});

test('《選挙権》は、世論が上限なら増えないと表示する', () => {
  const game = boot();
  handOf(game, ['senkyo']);
  game.run('state.player.mana = 10');
  assert.equal(decision(game), '世論 10 → 10（上限10） ／ 1枚引く');
});

test('《選挙権》のドローで信頼が尽きる時は、世論は増えないと表示する', () => {
  const game = boot();
  handOf(game, ['senkyo']);
  game.run('state.player.deck = []; state.player.trust = 1');
  assert.equal(decision(game), '世論 1 → 1 ／ 山札不足で信頼 −1。即敗北します。');
});

test('《違憲立法審査権》の案内は、手札にあって使える時だけ出る', () => {
  const game = boot();
  const hint = () => { game.run('render()'); return game.byId('handHint').textContent; };
  const ready = '《違憲立法審査権》が発動可能です';

  game.run('state.player.hp = 5; state.player.mana = 4');
  handOf(game, ['iken']);
  assert.equal(hint(), ready);

  game.run('state.player.mana = 3');
  assert.notEqual(hint(), ready, '世論が足りない');

  game.run('state.player.mana = 4');
  game.run("playCard('player', state.player.hand[0].uid)");
  assert.equal(game.run('state.player.hand.length'), 0);
  assert.notEqual(hint(), ready, '使った後は出ない');
});

test('公開盤面だけで計算できる打点と決着を予告し、防御中は誤った決着を予告しない', () => {
  const game=boot();handOf(game,['leviathan']);
  game.run("state.player.mana=5; state.player.field.push(createCardInstance('kinro')); state.cpu.hp=4; state.cpu.silence=true");
  assert.match(decision(game),/あなた1枚・CPU0枚.*4 → 1（黙秘で1軽減）/);
  game.run("state.cpu.silence=false");assert.match(decision(game),/4 → 0。この一手で勝利/);
  game.run("state.cpu.shield=true");assert.match(decision(game),/効果は無効/);assert.doesNotMatch(decision(game),/勝利|4 → 0/);
  handOf(game,['umaregu']);game.run("state.player.hp=2; state.cpu.hp=2");
  assert.match(decision(game),/あなたの尊厳 2 → 10.*CPUの尊厳 2 → 0。この一手で勝利/);
});
test('普通の攻撃にも公開されている黙秘と権利枚数を反映する',()=>{
  const game=boot();handOf(game,['danketsu']);game.run("state.player.mana=3; state.cpu.silence=true");
  assert.match(decision(game),/10 → 10（黙秘で1軽減）/);
  handOf(game,['hyogen']);assert.match(decision(game),/10 → 9（黙秘で1軽減）/);
});

function forecast(game){
  game.run('openCardZoom(state.player.hand[0])');
  const children=game.byId('zoomCardMount').children.at(-1).children;
  return children.find(c=>c.className==='decision-forecast')?.textContent ?? '';
}
test('山札残り2枚の学問は今敗北ではないが、次の空ドローを発動前に予告',()=>{
  const game=boot();
  handOf(game,['gakumon']);game.run("state.player.deck=state.player.deck.slice(0,2);state.player.trust=1;state.player.mana=3");
  assert.match(forecast(game),/次の自分のターン.*信頼 −1.*信頼0で敗北/);
  assert.equal(game.byId('zoomCardMount').children.at(-1).children.at(-1).textContent,'《学問の自由》を発動');
  game.run("playCard('player',state.player.hand[0].uid)");
  assert.deepEqual([game.run('state.player.trust'),game.run('state.player.deck.length')],[1,0]);
  assert.match(game.byId('handHint').textContent,/山札0.*次のドローで信頼0で敗北/);
  game.run("startTurn('player')");assert.equal(game.run('state.gameOver'),true);
  assert.match(game.run('state.logs.join(" ")'),/空の山札からのドロー.*信頼 1 → 0/);
});
test('公開請求で防御を外す場合はドローを予告せず、即敗北と次ターンのリスクを混同しない',()=>{
  const game=boot();handOf(game,['disclosure']);game.run("state.cpu.shield=true;state.player.deck=state.player.deck.slice(0,1);state.player.trust=1");
  assert.equal(forecast(game),'');
  game.run('state.cpu.shield=false');assert.match(forecast(game),/山札は残り0/);
  game.run('state.player.deck=[]');assert.equal(forecast(game),'');assert.match(decision(game),/即敗北/);
});
test('終局後やCPU手番には降臨案内を残さず、手札にないURも表示しない',()=>{
  const game=boot();handOf(game,['umaregu']);game.run('state.player.hp=2;render()');
  assert.match(game.byId('handHint').textContent,/降臨/);
  game.run('state.gameOver=true;render()');assert.equal(game.byId('handHint').textContent,'');
  game.run("state.gameOver=false;state.active='cpu';render()");assert.equal(game.byId('handHint').textContent,'');
  game.run("state.active='player'");handOf(game,['leviathan']);game.run('render()');
  assert.match(game.byId('handHint').textContent,/使える札なし/);
});

test('山札が残りわずかになったら、手札下と枚数表示で知らせる', () => {
  const game = boot();
  handOf(game, ['hyogen']);
  game.run('state.player.mana = 10; state.player.deck = state.player.deck.slice(0, 5); render()');
  assert.equal(game.byId('handHint').textContent, '山札あと5枚：尽きると引くたびに信頼が減ります');
  assert.equal(game.byId('playerDeckCount').classList.contains('deck-low'), true);
  game.run('state.player.deck = state.player.deck.concat(createCardInstance("hyogen")); render()');
  assert.equal(game.byId('handHint').textContent, '');
  assert.equal(game.byId('playerDeckCount').classList.contains('deck-low'), false);
});
