'use strict';
// js/fx.js・js/sound.js を node:vm で動かすための、最小限のブラウザの代役。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const JS_DIR = path.join(__dirname, '..', '..', 'js');
const INSIDE = { left: 100, top: 100, width: 24, height: 24, right: 124, bottom: 124 };

function element(className = '') {
  const listeners = {};
  let text = '';
  const el = {
    className,
    children: [],
    parentElement: null,
    style: { setProperty() {} },
    dataset: {},
    attributes: {},
    listeners,
    offsetWidth: 40,
    offsetHeight: 20,
    rect: INSIDE,
    get textContent() { return text + el.children.map((c) => c.textContent).join(''); },
    set textContent(value) { text = String(value); el.children.length = 0; },
    classList: {
      contains: (n) => el.className.split(' ').includes(n),
      add: (...names) => { for (const n of names) if (!el.classList.contains(n)) el.className += ` ${n}`; },
      remove: (...names) => { el.className = el.className.split(' ').filter((n) => !names.includes(n)).join(' '); },
    },
    appendChild(child) { child.parentElement = el; el.children.push(child); return child; },
    remove() {
      const list = el.parentElement?.children;
      if (list) list.splice(list.indexOf(el), 1);
      el.parentElement = null;
    },
    setAttribute(name, value) { el.attributes[name] = value; },
    addEventListener(type, fn) { listeners[type] = fn; },
    getBoundingClientRect: () => el.rect,
    closest: () => el.parentElement,
    querySelector: (selector) => el.children.find((c) => c.classList.contains(selector.slice(1))),
  };
  return el;
}

// reduce: 端末の「動きを抑える」。storage: localStorage の代役（null なら例外を投げる）。
function loadScripts(files, { reduce = false, storage = new Map(), globals = {} } = {}) {
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  // 時間は手で進める。
  let now = 0;
  let nextTimer = 1;
  const timers = new Map();
  const advance = (ms) => {
    const until = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = until;
  };

  for (const side of ['player', 'cpu']) {
    const section = element();
    section.appendChild(byId(`${side}TrustChips`));
    for (let i = 0; i < 3; i++) byId(`${side}TrustChips`).appendChild(element('trust-chip'));
    element().appendChild(byId(`${side}HpBar`));
  }
  for (const edge of ['fx-notice-top', 'fx-notice-bottom']) byId('fxNotice').appendChild(element(edge));
  byId('rulesModal').className = 'hidden';
  byId('zoomModal').className = 'hidden';

  const documentListeners = {};
  const document = {
    hidden: false,
    documentElement: element(),
    getElementById: byId,
    createElement: () => element(),
    querySelector: () => null,
    addEventListener(type, fn) { documentListeners[type] = fn; },
  };
  const context = vm.createContext({
    document,
    window: { innerWidth: 375, innerHeight: 667 },
    matchMedia: () => ({ matches: reduce, addEventListener() {} }),
    localStorage: {
      getItem(key) { if (!storage) throw new Error('denied'); return storage.get(key) ?? null; },
      setItem(key, value) { if (!storage) throw new Error('denied'); storage.set(key, value); },
    },
    setTimeout(fn, ms) { timers.set(nextTimer, { fn, at: now + ms }); return nextTimer++; },
    clearTimeout(id) { timers.delete(id); },
    queueMicrotask,
    console,
    ...globals,
  });
  for (const file of files) {
    const filename = path.join(JS_DIR, file);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }
  return {
    document,
    documentListeners,
    element: byId,
    advance,
    run: (code) => vm.runInContext(code, context),
  };
}

module.exports = { loadScripts, element };
