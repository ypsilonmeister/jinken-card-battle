'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
const renderSource = fs.readFileSync(path.join(ROOT, 'js', 'render.js'), 'utf8');

function makeClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (name) => set.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
  };
}

function makeEl(id = '', extra = {}) {
  const listeners = {};
  const attrs = {};
  const children = [];
  return {
    id,
    innerHTML: '',
    textContent: '',
    className: '',
    dataset: {},
    style: {},
    disabled: false,
    hidden: false,
    open: false,
    scrollTop: 0,
    children,
    classList: makeClassList(),
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k]; },
    appendChild(child) { children.push(child); return child; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    contains(target) { return target === this || children.some((c) => c === target || c.contains?.(target)); },
    emit(type, event = {}) {
      const full = {
        target: this,
        stopPropagation() { this.stopped = true; },
        preventDefault() { this.defaultPrevented = true; },
        ...event,
      };
      for (const fn of listeners[type] || []) fn(full);
      return full;
    },
    ...extra,
  };
}

function loadRenderContext({ withClosedBy = true, logs = ['ログ1', 'ログ2', 'ログ3'], rect = { left: 20, right: 320, top: 100, bottom: 400 } } = {}) {
  const calls = { startGame: 0, openOpponentDialog: 0, showModal: 0, close: 0, opponentShowModal: 0 };
  const ids = [
    'endTurnBtn', 'restartBtnTop', 'rematchBtn', 'rulesBtn', 'closeRulesBtn',
    'mobileMenuBtn', 'headerMenu', 'soundToggle', 'motionToggle',
    'logModalBtn', 'logModal', 'logModalList', 'closeLogBtn',
    'zoomModal', 'rulesModal', 'opponentBtnTop', 'opponentBtnResult',
    'opponentModal', 'opponentFirstNote', 'opponentList',
    'cpuField', 'playerField', 'playerHand', 'loadingScreen',
  ];
  const elements = {};
  for (const id of ids) elements[id] = makeEl(id);

  // menu contains action buttons
  elements.headerMenu.appendChild(elements.rulesBtn);
  elements.headerMenu.appendChild(elements.opponentBtnTop);
  elements.headerMenu.appendChild(elements.restartBtnTop);
  elements.headerMenu.appendChild(elements.soundToggle);
  elements.headerMenu.appendChild(elements.motionToggle);

  elements.logModal.showModal = () => { elements.logModal.open = true; calls.showModal += 1; };
  elements.logModal.close = () => { elements.logModal.open = false; calls.close += 1; };
  elements.logModal.getBoundingClientRect = () => rect;

  elements.opponentModal.showModal = () => { elements.opponentModal.open = true; calls.opponentShowModal += 1; };

  const docListeners = {};
  const document = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => makeEl(tag),
    addEventListener(type, fn) { (docListeners[type] ||= []).push(fn); },
    emit(type, event = {}) {
      for (const fn of docListeners[type] || []) fn(event);
    },
  };
  const window = makeEl('window', { gameBoot: () => {} });
  function HTMLDialogElement() {}
  if (withClosedBy) HTMLDialogElement.prototype.closedBy = '';

  const state = {
    active: 'player',
    gameOver: false,
    busy: false,
    logs,
    player: { hand: [], field: [], mana: 5, hp: 10, shield: false, usedUmaregu: false },
    cpu: { hand: [], field: [], mana: 5, hp: 10, shield: false, usedUmaregu: false },
  };

  const ctx = vm.createContext({
    window,
    document,
    HTMLDialogElement,
    state,
    startGame: () => { calls.startGame += 1; },
    onPlayerEndTurn: () => {},
    canPlayCard: () => true,
    getCardFaction: () => 'jp',
    getCardArt: (id) => `<svg data-art="${id}"></svg>`,
    openCardZoom: () => {},
    getCpuCharacter: () => ({ id: 'standard', portrait: '', alt: '', name: 'A', title: 'B', creed: 'C', lines: { start: 'D' } }),
    CPU_CHARACTERS: {},
    pickRandomCpuId: () => 'standard',
  });
  vm.runInContext(renderSource, ctx);
  return { elements, document, ctx, calls, state };
}

test('index.html は必須IDと全情報要素を保持し、モバイル用属性を備える', () => {
  const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const duplicates = allIds.filter((id, i) => allIds.indexOf(id) !== i);
  assert.deepEqual(duplicates, [], `duplicate IDs found: ${duplicates.join(', ')}`);

  const required = [
    'app', 'turnBadge', 'mobileMenuBtn', 'headerMenu',
    'rulesBtn', 'opponentBtnTop', 'restartBtnTop', 'soundToggle', 'motionToggle',
    'cpuPortrait', 'cpuName', 'cpuTitle', 'cpuCreed', 'cpuLine',
    'cpuHpText', 'cpuHpBar', 'cpuTrustChips', 'cpuHandCount', 'cpuDeckCount', 'cpuMana',
    'cpuShieldBadge', 'cpuSilenceBadge', 'cpuField',
    'actionBanner', 'battleLog', 'logModalBtn', 'endTurnBtn',
    'playerField', 'playerHpText', 'playerHpBar', 'playerTrustChips',
    'playerHandCount', 'playerDeckCount', 'playerMana',
    'playerShieldBadge', 'playerSilenceBadge',
    'playerHand', 'handHint',
    'zoomModal', 'rulesModal', 'gameOverModal', 'opponentModal',
    'logModal', 'logModalTitle', 'logModalList', 'closeLogBtn',
  ];
  for (const id of required) {
    assert.ok(allIds.includes(id), `missing id="${id}"`);
  }

  assert.match(html, /<meta[^>]+name="viewport"[^>]+viewport-fit=cover/);
  assert.match(html, /class="header-edition[^"]*">改訂版</);
  assert.match(html, /<dialog id="logModal"[^>]*aria-labelledby="logModalTitle"[^>]*closedby="any"/);

  for (const id of ['cpuField', 'playerField', 'playerHand']) {
    const tagMatch = html.match(new RegExp(`<div[^>]*\\bid="${id}"[^>]*>`));
    assert.ok(tagMatch, `missing container ${id}`);
    assert.match(tagMatch[0], /role="region"/);
    assert.match(tagMatch[0], /tabindex="0"/);
    assert.match(tagMatch[0], /aria-label="/);
  }

  const statuses = [...html.matchAll(/<div class="combatant-status">([\s\S]*?)<\/div>\s*(?:<div class="opponent-voice">|<\/section>)/g)];
  assert.equal(statuses.length, 2);
  for (const [, block] of statuses) {
    for (const cls of ['combatant-portrait', 'combatant-heading', 'combatant-badges', 'combatant-resources', 'combatant-meters']) {
      assert.ok(block.includes(cls), `missing .${cls} in .combatant-status`);
    }
  }
});

test('css/style.css は PC レイアウト復元・モバイル非スクロール・モーダル制御のルールを含む', () => {
  assert.match(css, /@media \(min-width:\s*640px\)/);
  assert.match(css, /grid-template-areas:\s*"portrait heading badges meters"\s*"portrait resources resources meters"/);
  assert.match(css, /@media \(max-width:\s*639\.98px\)/);
  assert.match(css, /min-height:\s*100dvh/);
  assert.match(css, /height:\s*100dvh/);
  assert.match(css, /-webkit-line-clamp:\s*2/);
  assert.match(css, /@media \(max-width:\s*639\.98px\) and \(max-height:\s*780px\)/);
  assert.match(css, /\.field-slot\{flex:0 0 74px;height:76px\}/);
  assert.match(css, /dialog:modal\{overscroll-behavior:contain\}/);
  assert.match(css, /dialog::backdrop\{overflow:hidden;overscroll-behavior:contain\}/);
  assert.match(css, /#logModal:not\(\[open\]\)\{display:none\}/);
  assert.match(css, /#logModal\[open\]/);
});

test('render.js のモバイルメニューは開閉・外クリック・Escape・アクション押下で aria-expanded を同期する', () => {
  const { elements, document, calls } = loadRenderContext();
  const { mobileMenuBtn, headerMenu, rulesBtn, opponentBtnTop, restartBtnTop, soundToggle, motionToggle } = elements;

  mobileMenuBtn.emit('click');
  assert.equal(headerMenu.classList.contains('is-open'), true);
  assert.equal(mobileMenuBtn.getAttribute('aria-expanded'), 'true');

  // 音・動き切替では閉じない
  document.emit('click', { target: soundToggle });
  document.emit('click', { target: motionToggle });
  assert.equal(headerMenu.classList.contains('is-open'), true);
  assert.equal(mobileMenuBtn.getAttribute('aria-expanded'), 'true');

  // パネル外クリックで閉じる
  document.emit('click', { target: makeEl('outside') });
  assert.equal(headerMenu.classList.contains('is-open'), false);
  assert.equal(mobileMenuBtn.getAttribute('aria-expanded'), 'false');

  // Escape で閉じる
  mobileMenuBtn.emit('click');
  assert.equal(headerMenu.classList.contains('is-open'), true);
  document.emit('keydown', { key: 'Escape' });
  assert.equal(headerMenu.classList.contains('is-open'), false);
  assert.equal(mobileMenuBtn.getAttribute('aria-expanded'), 'false');

  // ルール確認・相手を選ぶ・やり直し で閉じる
  for (const [btn, verify] of [
    [rulesBtn, () => assert.equal(elements.rulesModal.classList.contains('hidden'), false)],
    [opponentBtnTop, () => assert.equal(calls.opponentShowModal, 1)],
    [restartBtnTop, () => assert.equal(calls.startGame, 1)],
  ]) {
    mobileMenuBtn.emit('click');
    assert.equal(headerMenu.classList.contains('is-open'), true);
    btn.emit('click');
    assert.equal(headerMenu.classList.contains('is-open'), false);
    assert.equal(mobileMenuBtn.getAttribute('aria-expanded'), 'false');
    verify();
  }
});

test('render.js のログモーダルは全ログを描画し、closedby 未対応時の矩形外ポインタ操作で閉じる', () => {
  const logs = ['最新ログ', '中間のログ', '最初のログ'];
  const { elements, calls } = loadRenderContext({ withClosedBy: false, logs });
  const { logModalBtn, logModal, logModalList } = elements;

  logModalBtn.emit('click');
  assert.equal(calls.showModal, 1);
  assert.equal(logModal.open, true);
  assert.deepEqual(logModalList.children.map((c) => c.textContent), logs.map((l) => `> ${l}`));

  // 内部で押して外で離しても閉じない
  logModal.emit('pointerdown', { target: logModal, clientX: 50, clientY: 150 });
  logModal.emit('pointerup', { target: logModal, clientX: 5, clientY: 5 });
  assert.equal(calls.close, 0);

  // 外で押して外で離すと閉じる
  logModal.emit('pointerdown', { target: logModal, clientX: 5, clientY: 5 });
  logModal.emit('pointerup', { target: logModal, clientX: 6, clientY: 6 });
  assert.equal(calls.close, 1);
  assert.equal(logModal.open, false);
});

test('render.js の closedby 対応環境では JS フォールバックを登録しない', () => {
  const { elements, calls } = loadRenderContext({ withClosedBy: true });
  elements.logModalBtn.emit('click');
  elements.logModal.emit('pointerdown', { target: elements.logModal, clientX: 1, clientY: 1 });
  elements.logModal.emit('pointerup', { target: elements.logModal, clientX: 1, clientY: 1 });
  assert.equal(calls.close, 0);
});

test('renderField と renderHand はモバイル用セマンティッククラスを付与する', () => {
  const { elements, ctx, state } = loadRenderContext();
  ctx.renderField('cpuField', [
    { uid: 1, id: 'kinro', name: '勤労の権利と義務', cost: 1, type: '権利', kinroCounter: 2 },
    { uid: 2, id: 'shiso', name: '思想及び良心の自由', cost: 1, type: '権利' },
  ]);
  const kinroHtml = elements.cpuField.children[0].children[0].innerHTML;
  assert.match(kinroHtml, /field-card-head/);
  assert.match(kinroHtml, /field-card-cost/);
  assert.match(kinroHtml, /field-card-overwork/);
  assert.match(kinroHtml, /field-card-art/);
  assert.match(kinroHtml, /field-card-name/);

  const shisoHtml = elements.cpuField.children[1].children[0].innerHTML;
  assert.match(shisoHtml, /field-card-type/);

  state.player.hand = [
    { uid: 3, id: 'kokyo', name: '公共の福祉', cost: 1, type: 'カウンター', text: '効果テキスト', flavor: 'フレーバー' },
  ];
  ctx.renderHand();
  const handHtml = elements.playerHand.children[0].innerHTML;
  for (const cls of ['hand-card-top', 'hand-card-type', 'hand-card-cost', 'hand-card-title', 'hand-card-art', 'hand-card-text', 'hand-card-flavor']) {
    assert.ok(handHtml.includes(cls), `missing .${cls} in hand card`);
  }
});
