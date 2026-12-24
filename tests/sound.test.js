'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadScripts } = require('./helpers/fake-browser');

const flush = () => new Promise((resolve) => setImmediate(resolve));

function fakeAudio() {
  const log = { contexts: 0, started: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({
    gain: param(), frequency: param(), connect() {}, stop() {},
    start() { log.started++; },
  });
  class AudioContext {
    constructor() {
      log.contexts++;
      Object.assign(this, { state: 'running', currentTime: 0, sampleRate: 100, destination: {} });
    }
    resume() { return Promise.resolve(); }
    createGain() { return node(); }
    createDynamicsCompressor() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(_c, length) { return { getChannelData: () => new Float32Array(length) }; }
  }
  return { log, AudioContext };
}

function load(AudioContext, storage) {
  const page = loadScripts(['sound.js'], { storage });
  page.run('window').AudioContext = AudioContext;
  page.Sound = page.run('Sound');
  return page;
}

test('最初の操作より前は作らず、鳴らさない。操作後に鳴る', async () => {
  const { log, AudioContext } = fakeAudio();
  const page = load(AudioContext);
  page.Sound.play('trust');
  await flush();
  assert.deepEqual(log, { contexts: 0, started: 0 });
  page.documentListeners.click();
  page.Sound.play('trust');
  await flush();
  assert.equal(log.contexts, 1);
  assert.ok(log.started > 0);
});

test('ミュート中は音を作らず、設定を保存する', async () => {
  const { log, AudioContext } = fakeAudio();
  const storage = new Map();
  const page = load(AudioContext, storage);
  page.documentListeners.keydown();
  page.Sound.setMuted(true);
  page.Sound.play('win');
  await flush();
  assert.equal(log.started, 0);
  assert.equal(storage.get('jinken.sound'), 'off');
  assert.equal(load(AudioContext, storage).Sound.isMuted(), true);
});

test('非対応でも localStorage が使えなくても例外を出さない', () => {
  const page = load(undefined, null);
  page.documentListeners.click();
  page.Sound.play('damage');
  page.Sound.setMuted(true);
  page.Sound.stopAll();
});

test('対戦の乱数列（Math.random）を使わない', async () => {
  const { AudioContext } = fakeAudio();
  const page = load(AudioContext);
  page.run('Math.random = () => { throw new Error("used"); }');
  page.documentListeners.click();
  const warnings = [];
  page.run('console').warn = (e) => warnings.push(e);
  page.Sound.play('destroy');
  await flush();
  assert.deepEqual(warnings, []);
});
