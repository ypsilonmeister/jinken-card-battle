'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { loadScripts } = require('./helpers/fake-browser');

const OUTSIDE = { left: 100, top: -200, width: 24, height: 24, right: 124, bottom: -176 };
const flush = () => new Promise((resolve) => setImmediate(resolve));

function load(options) {
  const page = loadScripts(['fx.js'], options);
  page.Fx = page.run('Fx');
  return page;
}

// CPU側の信頼チップと尊厳バーを画面の外に置く。
function scrolledAway(page) {
  for (const chip of page.element('cpuTrustChips').children) chip.rect = OUTSIDE;
  page.element('cpuHpBar').parentElement.rect = OUTSIDE;
}

const noticeRows = (page) => page.element('fxNotice').children.flatMap((c) => c.children);
const notices = (page) => noticeRows(page).map((row) => row.textContent);

describe('動きの設定', () => {
  test('初期値は prefers-reduced-motion に従う', () => {
    assert.equal(load().document.documentElement.dataset.motion, 'full');
    assert.equal(load({ reduce: true }).document.documentElement.dataset.motion, 'reduced');
  });

  test('画面で選んだ値を優先し、保存する', () => {
    const storage = new Map();
    const page = load({ reduce: true, storage });
    page.element('motionToggle').listeners.click();
    assert.equal(page.Fx.motion(), 'full');
    assert.equal(storage.get('jinken.motion'), 'full');
    assert.equal(load({ reduce: true, storage }).Fx.motion(), 'full');
  });

  test('localStorage が例外でも切り替えられる', () => {
    const page = load({ storage: null });
    page.element('motionToggle').listeners.click();
    assert.equal(page.Fx.motion(), 'reduced');
    assert.equal(page.element('motionToggle').attributes['aria-pressed'], 'true');
  });
});

describe('画面外の変化の知らせ', () => {
  test('側・減った量・残りを出し、時間が来たら消える', async () => {
    const page = load();
    scrolledAway(page);
    page.Fx.emit('trust', { side: 'cpu', to: 1, cause: 'disclosure' });
    await flush();
    assert.deepEqual(notices(page), ['CPU 信頼 −1（残り1）']);
    page.advance(1200);
    assert.deepEqual(notices(page), []);
  });

  test('2枚続けての減少は合算し、尊厳は信頼の後に添える', async () => {
    const page = load();
    scrolledAway(page);
    page.Fx.emit('damage', { side: 'cpu', amount: 2, hp: 8 });
    page.Fx.emit('trust', { side: 'cpu', to: 2, cause: 'hoard' });
    page.Fx.emit('trust', { side: 'cpu', to: 1, cause: 'hoard' });
    await flush();
    assert.deepEqual(notices(page), ['CPU 信頼 −2（残り1）・尊厳 −2']);
  });

  test('表示中の次の変化は、同じ行を書き換える', async () => {
    const page = load();
    scrolledAway(page);
    page.Fx.emit('trust', { side: 'cpu', to: 2, cause: 'kokyo' });
    await flush();
    page.advance(700);
    page.Fx.emit('damage', { side: 'cpu', amount: 3, hp: 7 });
    await flush();
    assert.deepEqual(notices(page), ['CPU 信頼 −1（残り2）・尊厳 −3']);
  });

  test('対象が画面内なら出さず、ルール確認を開いていれば出す', async () => {
    const page = load();
    page.Fx.emit('trust', { side: 'player', to: 2, cause: 'depletion' });
    await flush();
    assert.deepEqual(notices(page), []);
    page.element('rulesModal').className = '';
    page.Fx.emit('trust', { side: 'player', to: 1, cause: 'depletion' });
    await flush();
    assert.deepEqual(notices(page), ['あなた 信頼 −1（残り1）']);
  });

  test('残り0は知らせではなく結果枠に出す', async () => {
    const page = load();
    scrolledAway(page);
    page.Fx.emit('trust', { side: 'cpu', to: 0, cause: 'disclosure' });
    page.Fx.emit('gameover', { winner: 'player' });
    await flush();
    assert.deepEqual(notices(page), []);
    assert.match(page.element('gameOverFx').textContent, /CPU 信頼 −1（残り0）$/);
  });

  test('表示中の行は決着で消え、残り0は結果枠だけに出る', async () => {
    const page = load();
    scrolledAway(page);
    page.element('rulesModal').className = ''; // プレイヤー側の行も出す
    page.Fx.emit('trust', { side: 'cpu', to: 1, cause: 'disclosure' });
    page.Fx.emit('trust', { side: 'player', to: 2, cause: 'kokyo' });
    await flush();
    assert.equal(notices(page).length, 2);
    page.advance(750);
    page.Fx.emit('trust', { side: 'cpu', to: 0, cause: 'depletion' });
    page.Fx.emit('gameover', { winner: 'player' });
    await flush();
    assert.deepEqual(notices(page), []);
    assert.match(page.element('gameOverFx').textContent, /CPU 信頼 −1（残り0）$/);
    page.advance(1200);
    assert.deepEqual(notices(page), []);
  });

  test('尊厳の決着は結果枠に尊厳0を出す', async () => {
    const page = load();
    page.Fx.emit('damage', { side: 'player', amount: 3, hp: 0 });
    page.Fx.emit('gameover', { winner: 'cpu' });
    await flush();
    assert.equal(page.element('gameOverFx').textContent, 'あなた 尊厳 0');
  });

  test('非表示の間は再生しないが、結果枠は設定する', async () => {
    const page = load();
    page.document.hidden = true;
    page.Fx.emit('trust', { side: 'cpu', to: 0, cause: 'disclosure' });
    page.Fx.emit('gameover', { winner: 'player' });
    await flush();
    page.advance(500);
    assert.equal(page.element('fxLayer').children.length, 0);
    assert.match(page.element('gameOverFx').textContent, /残り0/);
  });
});

describe('持ち越し', () => {
  test('再生の予約後に reset すると、古い演出は再生されない', async () => {
    const page = load();
    scrolledAway(page);
    page.Fx.emit('trust', { side: 'cpu', to: 1, cause: 'kokyo' });
    page.Fx.emit('gameover', { winner: 'player' });
    page.Fx.emit('reset');
    await flush();
    page.advance(1000);
    assert.equal(page.element('fxLayer').children.length, 0);
    assert.equal(page.element('gameOverFx').textContent, '');
    assert.deepEqual(notices(page), []);
  });

  test('再生中の reset で、要素と時間差の演出が消える', async () => {
    const page = load();
    page.Fx.emit('trust', { side: 'cpu', to: 2, cause: 'hoard' });
    page.Fx.emit('trust', { side: 'cpu', to: 1, cause: 'hoard' });
    await flush();
    page.advance(10);
    assert.ok(page.element('fxLayer').children.length > 0);
    page.Fx.emit('reset');
    page.advance(1000);
    assert.equal(page.element('fxLayer').children.length, 0);
  });

  test('負の信頼は演出しない', async () => {
    const page = load();
    page.Fx.emit('trust', { side: 'cpu', to: -1, cause: 'depletion' });
    await flush();
    page.advance(10);
    assert.equal(page.element('fxLayer').children.length, 0);
  });
});
