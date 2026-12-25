'use strict';
// engine/engine.js・js/cards.js・js/rules.js・js/characters.js・js/game.js・CPU の思考を node:vm で読み込む。
// DOM はスタブに置き換え、setTimeout はキューに積んで呼び出し側が進める。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.join(__dirname, '..', '..');
const ENGINE_FILE = path.join(ROOT_DIR, 'engine', 'engine.js');
const JS_DIR = path.join(ROOT_DIR, 'js');

function stubElement() {
  return {
    textContent: '',
    className: '',
    offsetWidth: 0,
    classList: { add() {}, remove() {}, toggle() {} },
  };
}

// cpuFile を差し替えると、別の版の CPU を同じルールで動かせる。
function loadCpu(cpuFile = path.join(JS_DIR, 'cpu.js')) {
  const timers = [];
  const element = stubElement();
  const context = vm.createContext({
    document: { getElementById: () => element },
    render() {},
    setTimeout(fn) { timers.push(fn); },
  });

  for (const file of [ENGINE_FILE, path.join(JS_DIR, 'cards.js'), path.join(JS_DIR, 'rules.js'), path.join(JS_DIR, 'characters.js'), path.join(JS_DIR, 'game.js'), path.resolve(cpuFile)]) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }

  return {
    context,
    timers,
    run: (code) => vm.runInContext(code, context),
    get state() { return vm.runInContext('state', context); },
  };
}

module.exports = { loadCpu };
