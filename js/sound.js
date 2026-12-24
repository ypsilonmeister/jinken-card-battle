// 人権カードバトル — 効果音（Web Audio API で合成）
// AudioContext は最初の操作（click / keydown）の中で作る。それ以前の音は捨てる。

const Sound = (() => {
  const KEY = 'jinken.sound';
  const VOLUME = 0.35;
  const MAX_LATENCY = 250; // これより遅れた音は鳴らさない
  const MIN_INTERVAL = 50; // 同じ音を重ねない間隔

  // [波形, 開始周波数, 終了周波数, 開始秒, 長さ秒, 音量]。noise はフィルタの周波数。
  const TABLE = {
    play:    [['noise', 2600, 1200, 0, 0.07, 0.5]],
    damage:  [['sine', 150, 50, 0, 0.22, 1], ['noise', 600, 200, 0, 0.1, 0.6]],
    heal:    [['triangle', 523, 523, 0, 0.12, 0.5], ['triangle', 784, 784, 0.1, 0.2, 0.5]],
    trust:   [['noise', 3200, 500, 0, 0.14, 0.9], ['sawtooth', 190, 55, 0.04, 0.34, 0.55]],
    guard:   [['square', 1244, 1244, 0, 0.12, 0.18], ['square', 1865, 1865, 0.02, 0.14, 0.12]],
    negate:  [['sine', 110, 45, 0, 0.26, 1], ['noise', 900, 300, 0, 0.08, 0.7]],
    resist:  [['noise', 900, 4200, 0, 0.24, 0.8], ['sawtooth', 330, 990, 0.16, 0.2, 0.3]],
    destroy: [['noise', 1400, 180, 0, 0.2, 0.7]],
    win:     [['triangle', 523, 523, 0, 0.14, 0.6], ['triangle', 659, 659, 0.13, 0.14, 0.6], ['triangle', 784, 784, 0.26, 0.34, 0.6]],
    lose:    [['triangle', 392, 392, 0, 0.16, 0.6], ['triangle', 311, 311, 0.15, 0.16, 0.6], ['triangle', 233, 233, 0.3, 0.4, 0.6]]
  };

  let muted = false;
  try { muted = localStorage.getItem(KEY) === 'off'; } catch (e) { /* 保存できない時はこの画面の間だけ保持 */ }

  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let generation = 0; // stopAll 前に要求された音を捨てる
  const sources = new Set();
  const lastAt = {};

  function unlock() {
    try {
      if (!ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        const created = new Ctor();
        const compressor = created.createDynamicsCompressor();
        master = created.createGain();
        master.gain.value = muted ? 0 : VOLUME;
        master.connect(compressor);
        compressor.connect(created.destination);
        ctx = created;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (e) {
      console.warn(e);
    }
  }

  // Math.random は対戦の乱数列なので使わない。
  function noise() {
    if (noiseBuffer) return noiseBuffer;
    noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 48271) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    return noiseBuffer;
  }

  function voice([wave, from, to, at, length, volume], start, level, pitch) {
    const begin = start + at;
    const end = begin + length / pitch;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume * level, begin);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    gain.connect(master);

    let source;
    let frequency;
    if (wave === 'noise') {
      source = ctx.createBufferSource();
      source.buffer = noise();
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      frequency = filter.frequency;
      source.connect(filter);
      filter.connect(gain);
    } else {
      source = ctx.createOscillator();
      source.type = wave;
      frequency = source.frequency;
      source.connect(gain);
    }
    frequency.setValueAtTime(from * pitch, begin);
    frequency.exponentialRampToValueAtTime(to * pitch, end);

    sources.add(source);
    source.onended = () => sources.delete(source);
    source.start(begin);
    source.stop(end);
  }

  // level は音量の倍率、pitch は高さの倍率（低いほど長い）、delay は秒。
  function play(name, { level = 1, pitch = 1, delay = 0 } = {}) {
    if (muted || !ctx || !TABLE[name]) return;
    const requested = Date.now();
    const due = requested + delay * 1000;
    if (due - (lastAt[name] ?? -Infinity) < MIN_INTERVAL) return;
    lastAt[name] = due;
    const issued = generation;
    try {
      Promise.resolve(ctx.resume()).then(() => {
        if (muted || issued !== generation || Date.now() - requested > MAX_LATENCY) return;
        const start = ctx.currentTime + delay;
        for (const layer of TABLE[name]) voice(layer, start, level, pitch);
      }).catch((e) => console.warn(e));
    } catch (e) {
      console.warn(e);
    }
  }

  function stopAll() {
    generation++;
    for (const source of sources) {
      try { source.stop(); } catch (e) { /* 停止済み */ }
    }
    sources.clear();
    for (const name of Object.keys(lastAt)) delete lastAt[name];
  }

  function setMuted(value) {
    muted = !!value;
    try { localStorage.setItem(KEY, muted ? 'off' : 'on'); } catch (e) { /* 同上 */ }
    if (master) master.gain.value = muted ? 0 : VOLUME;
    if (muted) stopAll();
  }

  // capture で受け、その操作自体の音にも間に合わせる。
  document.addEventListener('click', unlock, true);
  document.addEventListener('keydown', unlock, true);

  return { play, stopAll, setMuted, isMuted: () => muted };
})();
