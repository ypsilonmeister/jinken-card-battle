'use strict';
// index.html のインラインスクリプト loadingBoot を node:vm で動かし、DOM・時刻・タイマーを偽物にする。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const bootSource = html.match(/<script id="loadingBoot">([\s\S]*?)<\/script>/)[1];
const LAN = ['engine/lan-match.js', 'engine/lan-peer.js', 'engine/lan-session.js', 'engine/lan-lobby.js', 'js/lan-match.js', 'js/lan-ui.js'];
const SCRIPT_PATHS = [
  'engine/engine.js',
  'js/art.js',
  'js/cards.js',
  'js/rules.js',
  'js/characters.js',
  'js/sound.js',
  'js/fx.js',
  'engine/feedback.js', 'engine/moment.js',
  'engine/readout.js',
  'js/moments.js',
  'js/game.js',
  'js/cpu.js',
  ...LAN,
  'js/render.js',
];
const OPTIONAL = ['js/sound.js', 'js/fx.js', 'engine/feedback.js', 'engine/moment.js', 'engine/readout.js', 'js/moments.js', ...LAN]; // 演出・LANが失敗してもCPU戦を起動

function target(props = {}) {
  const listeners = {};
  return {
    ...props,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    emit(type, event = {}) {
      const full = { preventDefault() { this.defaultPrevented = true; }, ...event };
      for (const fn of listeners[type] || []) fn(full);
      return full;
    },
  };
}

function setup({ showModal = true, reduced = false, startError = null } = {}) {
  let now = 0;
  let timers = [];
  let timerId = 0;
  const calls = [];
  const classes = new Set();
  const dialog = target({
    open: false,
    closeCount: 0,
    classList: { add: (name) => classes.add(name) },
    showModal() {
      if (!showModal) throw new Error('unsupported');
      this.open = true;
    },
    close() {
      this.open = false;
      this.closeCount += 1;
      calls.push('close');
    },
  });
  const elements = {
    loadingScreen: dialog,
    loadingProgress: { max: 0, value: 0 },
    loadingStatus: { textContent: '' },
    loadingSkip: target({ hidden: false }),
    loadingReload: target({ hidden: true, focus() {} }),
    actionBanner: { textContent: '' },
  };
  const scripts = SCRIPT_PATHS.map((scriptPath) => ({
    src: `http://localhost/${scriptPath}`,
    hasAttribute: (attr) => attr === 'data-optional' && OPTIONAL.includes(scriptPath),
  }));
  const document = target({
    getElementById: (id) => elements[id],
    querySelectorAll: () => scripts,
  });
  const window = target({
    matchMedia: () => ({ matches: reduced }),
    startGame() {
      calls.push('startGame');
      if (startError) throw startError;
    },
  });
  vm.runInContext(bootSource, vm.createContext({
    window,
    document,
    console: { error() {} },
    location: { reload() { calls.push('reload'); } },
    performance: { now: () => now },
    setTimeout(fn, ms) {
      timers.push({ id: ++timerId, at: now + ms, fn });
      return timerId;
    },
    clearTimeout(id) { timers = timers.filter((t) => t.id !== id); },
  }));

  const page = {
    window, document, dialog, elements, scripts, calls, classes,
    count: (name) => calls.filter((c) => c === name).length,
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers = timers.filter((t) => t !== next);
        now = next.at;
        next.fn();
      }
      now = end;
    },
    loadScripts(skip = []) {
      for (const [i, script] of scripts.entries()) {
        const scriptPath = SCRIPT_PATHS[i];
        const type = skip.includes(scriptPath) || skip.includes(path.basename(scriptPath, '.js')) ? 'error' : 'load';
        document.emit(type, { target: script });
      }
    },
    ready() { document.emit('DOMContentLoaded'); },
    load() { window.emit('load'); },
    click() { dialog.emit('click'); },
  };
  return page;
}

test('完了件数に応じて進捗が増え、全件で最大値になる', () => {
  const page = setup();
  const { loadingProgress } = page.elements;
  assert.equal(loadingProgress.max, SCRIPT_PATHS.length + 1);
  const seen = [];
  for (const script of page.scripts) {
    page.document.emit('load', { target: script });
    seen.push(loadingProgress.value);
  }
  page.document.emit('load', { target: {} });
  page.ready();
  page.load();
  assert.deepEqual([...seen, loadingProgress.value], Array.from({length:SCRIPT_PATHS.length+1}, (_,i)=>i+1));
});

test('速い読み込みでは 800ms まで表示し、200ms のフェードで閉じる', () => {
  const page = setup();
  page.loadScripts();
  page.ready();
  page.load();
  page.advance(799);
  assert.equal(page.classes.has('is-leaving'), false);
  page.advance(1);
  assert.equal(page.classes.has('is-leaving'), true);
  page.advance(199);
  assert.equal(page.dialog.open, true);
  page.advance(1);
  assert.equal(page.dialog.open, false);
});

test('800ms を過ぎて完了したら、フェードだけで閉じる', () => {
  const page = setup();
  page.advance(1500);
  page.loadScripts();
  page.ready();
  page.load();
  assert.equal(page.classes.has('is-leaving'), true);
  page.advance(200);
  assert.equal(page.dialog.open, false);
});

test('動きを抑える設定ではフェードせずに閉じる', () => {
  const page = setup({ reduced: true });
  page.loadScripts();
  page.ready();
  page.load();
  page.advance(800);
  assert.equal(page.dialog.open, false);
  assert.equal(page.classes.has('is-leaving'), false);
});

test('起動後のスキップは即終了し、後から来る load やタイマーで二重に動かない', () => {
  const page = setup();
  page.loadScripts();
  page.ready();
  page.click();
  assert.equal(page.dialog.open, false);
  page.load();
  page.advance(2000);
  page.click();
  assert.equal(page.count('startGame'), 1);
  assert.equal(page.count('close'), 1);
});

test('フェード待ちのタイマーとスキップが重なっても終了は1回', () => {
  const page = setup();
  page.loadScripts();
  page.ready();
  page.load();
  page.advance(900);
  page.click();
  page.advance(2000);
  assert.equal(page.count('close'), 1);
});

test('起動前のスキップは予約し、startGame の後に閉じる', () => {
  const page = setup();
  page.click();
  assert.equal(page.dialog.open, true);
  assert.equal(page.elements.loadingStatus.textContent, '準備ができしだい始めます');
  page.loadScripts();
  assert.equal(page.elements.loadingStatus.textContent, '準備ができしだい始めます');
  page.ready();
  assert.deepEqual(page.calls, ['startGame', 'close']);
});

test('演出・LANのスクリプトが取得や実行に失敗しても、CPU戦は始まる', () => {
  for (const name of OPTIONAL) {
    const page = setup();
    page.window.emit('error', { filename: page.scripts[SCRIPT_PATHS.indexOf(name)].src });
    page.loadScripts([name]);
    page.ready();
    assert.deepEqual(page.calls, ['startGame'], name);
  }
});

const failures = {
  '取得の失敗': { run: (page) => page.loadScripts(['cards']), starts: 0 },
  '対象スクリプトの例外': {
    run(page) {
      page.window.emit('error', { filename: page.scripts[SCRIPT_PATHS.indexOf('js/cpu.js')].src });
      page.loadScripts();
    },
    starts: 0,
  },
  'load が揃わない': { run: () => {}, starts: 0 },
  'startGame の例外': { options: { startError: new Error('boom') }, run: (page) => page.loadScripts(), starts: 1 },
};

for (const [name, { options, run, starts }] of Object.entries(failures)) {
  test(`${name}は失敗表示になり、何をしても閉じない`, () => {
    const page = setup(options);
    page.click();
    run(page);
    page.ready();
    page.load();
    page.advance(5000);
    page.click();
    const escape = page.document.emit('keydown', { key: 'Escape' });
    page.dialog.emit('cancel');
    assert.equal(escape.defaultPrevented, true);
    assert.equal(page.dialog.open, true);
    assert.equal(page.count('startGame'), starts);
    assert.equal(page.elements.loadingSkip.hidden, true);
    assert.equal(page.elements.loadingReload.hidden, false);
    assert.match(page.elements.loadingStatus.textContent, /失敗/);
    page.elements.loadingReload.emit('click');
    assert.equal(page.count('reload'), 1);
  });
}

test('対象外のファイルの例外は失敗に数えない', () => {
  const page = setup();
  page.window.emit('error', { filename: 'chrome-extension://abc/content.js' });
  page.loadScripts();
  page.ready();
  assert.equal(page.count('startGame'), 1);
  assert.equal(page.elements.loadingReload.hidden, true);
});

test('ブラウザが直接閉じた場合は開き直し、終了後は開き直さない', () => {
  const page = setup();
  page.dialog.open = false;
  page.dialog.emit('close');
  assert.equal(page.dialog.open, true);
  page.loadScripts();
  page.ready();
  page.click();
  page.dialog.emit('close');
  assert.equal(page.dialog.open, false);
});

test('showModal が使えなくても startGame は1回呼び、失敗はバナーに出す', () => {
  const ok = setup({ showModal: false });
  ok.loadScripts();
  ok.ready();
  ok.load();
  ok.advance(2000);
  assert.equal(ok.count('startGame'), 1);
  assert.equal(ok.count('close'), 0);

  const ng = setup({ showModal: false });
  ng.loadScripts(['cards']);
  ng.ready();
  assert.equal(ng.count('startGame'), 0);
  assert.match(ng.elements.actionBanner.textContent, /失敗/);
});

test('render.js は gameBoot がない時だけ、load で startGame を呼ぶ', () => {
  const source = fs.readFileSync(path.join(ROOT, 'js', 'render.js'), 'utf8');
  for (const [gameBoot, expected] of [[undefined, 1], [() => {}, 0]]) {
    let starts = 0;
    const window = target({ gameBoot });
    const element = target();
    const document = target({ getElementById: () => element });
    vm.runInContext(source, vm.createContext({
      window, document, state: null, startGame: () => { starts += 1; }, onPlayerEndTurn() {},
    }));
    window.emit('load');
    assert.equal(starts, expected);
  }
});

test('読み込むのは 宣言済みの defer スクリプトと CSS だけで、loadingBoot はダイアログより後ろにある', () => {
  const external = [...html.matchAll(/<script\b[^>]*\bsrc=[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(external, SCRIPT_PATHS.map((scriptPath) =>
    `<script defer src="${scriptPath}"${OPTIONAL.includes(scriptPath) ? ' data-optional' : ''}>`));
  const styles = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(styles, ['css/tailwind.css', 'engine/feedback.css', 'engine/moment.css', 'engine/readout.css', 'engine/lan-lobby.css', 'css/style.css']);
  assert.ok(html.indexOf('<dialog id="loadingScreen"') < html.indexOf('<script id="loadingBoot">'));
});
