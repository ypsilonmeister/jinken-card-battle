// 人権カードバトル — 共通エンジン（card-battle-engine）アダプタ・状態ファサード・UI 連携
// Issue #3 で index.html から分割、Issue #30 で共通エンジンへ載せ替え

/**
 * ゲーム状態（engine.state へのライブ・ファサード + UI セッション情報）
 */
let state = null;
let engine = null;
let externalUidSeq = 1;
let trustLossCause = null; // 直近に信頼が減った原因（エピローグの選択に使う）
let pendingGameOver = null;
let gameOverShown = false;
let drawSilent = false;
// 次に始める対戦の相手（js/characters.js の id）。やり直し・再戦でも保つ。
let selectedCpuId = 'standard';

// engine.js のカード実体に表示・判定用プロパティと kinroCounter アクセサを付与する
// JSON.stringify のスナップショット比較と整合させるため、すべて enumerable: true とする
function decorateCard(inst) {
  if (!inst) return inst;
  const defId = inst.defId || inst.id;
  const base = CARD_DB[defId];
  if (!base) return inst;
  if (!inst.meta) inst.meta = {};
  if (inst.meta.kinroCounter == null) inst.meta.kinroCounter = 0;
  for (const key of ['id', 'name', 'cost', 'type', 'isAttack', 'isContract', 'text', 'flavor']) {
    if (key in base) {
      Object.defineProperty(inst, key, {
        value: base[key],
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }
  if (!Object.prototype.hasOwnProperty.call(inst, 'kinroCounter')) {
    Object.defineProperty(inst, 'kinroCounter', {
      get() { return inst.meta.kinroCounter || 0; },
      set(v) { inst.meta.kinroCounter = v; },
      enumerable: true,
      configurable: true,
    });
  }
  return inst;
}

// engine.js の 'c' + seq と衝突しない別プレフィックスで外部生成カードに UID を採番する
function createCardInstance(cardId) {
  if (!CARD_DB[cardId]) throw new Error('unknown card: ' + cardId);
  return decorateCard({
    uid: 'ext' + (externalUidSeq++),
    defId: cardId,
    meta: { kinroCounter: 0 },
  });
}

function createSideFacade(eng, playerId) {
  const player = eng.playerById(playerId);
  const side = {};
  Object.defineProperties(side, {
    hp: {
      enumerable: true,
      configurable: true,
      get() { return player.resources.hp; },
      set(v) { eng.setResource(player, 'hp', v); },
    },
    maxHp: {
      enumerable: true,
      configurable: true,
      get() { return JinkenRules.MAX_HP; },
    },
    trust: {
      enumerable: true,
      configurable: true,
      get() { return player.resources.trust; },
      set(v) { eng.setResource(player, 'trust', v); },
    },
    maxTrust: {
      enumerable: true,
      configurable: true,
      get() { return JinkenRules.MAX_TRUST; },
    },
    mana: {
      enumerable: true,
      configurable: true,
      get() { return player.resources.mana; },
      set(v) { eng.setResource(player, 'mana', v); },
    },
    maxMana: {
      enumerable: true,
      configurable: true,
      get() { return player.resources.maxMana; },
      set(v) { eng.setResource(player, 'maxMana', v); },
    },
    shield: {
      enumerable: true,
      configurable: true,
      get() { return player.resources.shield > 0; },
      set(v) { eng.setResource(player, 'shield', v ? 1 : 0); },
    },
    silence: {
      enumerable: true,
      configurable: true,
      get() { return player.states.some((s) => s.id === 'silence'); },
      set(v) {
        if (v) {
          if (!player.states.some((s) => s.id === 'silence')) {
            eng.applyEffect({ op: 'state.add', state: 'silence', target: 'self' }, player);
          }
        } else {
          eng.applyEffect({ op: 'state.remove', state: 'silence', target: 'self' }, player);
        }
      },
    },
    usedUmaregu: {
      enumerable: true,
      configurable: true,
      get() { return player.resources.usedUmaregu > 0; },
      set(v) { eng.setResource(player, 'usedUmaregu', v ? 1 : 0); },
    },
    deck: {
      enumerable: true,
      configurable: true,
      get() { return player.zones.deck; },
      set(v) { player.zones.deck = v; },
    },
    hand: {
      enumerable: true,
      configurable: true,
      get() { return player.zones.hand; },
      set(v) { player.zones.hand = v; },
    },
    field: {
      enumerable: true,
      configurable: true,
      get() { return player.zones.field; },
      set(v) { player.zones.field = v; },
    },
  });
  return side;
}

function createStateFacade(eng) {
  const facade = {
    busy: false,
    player: createSideFacade(eng, 'player'),
    cpu: createSideFacade(eng, 'cpu'),
    cpuCharacterId: selectedCpuId,
    cpuLine: 'start', // 相手に言わせるセリフの場面名
    cpuPinchSaid: false,
    logs: ['双方とも尊厳10、信頼カウンター3、手札5枚でスタート。'],
  };
  Object.defineProperties(facade, {
    turn: {
      enumerable: true,
      configurable: true,
      get() { return eng.state.turn; },
      set(v) { eng.state.turn = v; },
    },
    active: {
      enumerable: true,
      configurable: true,
      get() { return eng.state.currentPlayerIndex === 0 ? 'player' : 'cpu'; },
      set(v) { eng.state.currentPlayerIndex = v === 'cpu' ? 1 : 0; },
    },
    gameOver: {
      enumerable: true,
      configurable: true,
      get() { return eng.state.over; },
      set(v) { eng.state.over = Boolean(v); },
    },
    trustLossCause: {
      enumerable: true,
      configurable: true,
      get() { return trustLossCause; },
      set(v) { trustLossCause = v; },
    },
  });
  return facade;
}

// 演出への通知。演出がない・失敗した場合も対戦は進む。
function emitFx(type, detail) {
  // fx.js が初期化の途中で失敗すると typeof も例外になるので、try の中で調べる。
  try { if (typeof Fx !== 'undefined') Fx.emit(type, detail); } catch (e) { console.warn(e); }
}

// JinkenRules へ渡す入出力ブリッジ。drawCard は計測フック互換のためグローバル参照する。
const rulesIo = {
  addLog(msg) { addLog(msg); },
  setBanner(msg) { setBanner(msg); },
  emitFx(type, detail) { emitFx(type, detail); },
  onShake() { triggerShake(); },
  onGoldFlash() { triggerGoldFlash(); },
  onCardCreated(inst) { decorateCard(inst); },
  onPinch() {
    if (!state.cpuPinchSaid) {
      state.cpuLine = 'pinch';
      state.cpuPinchSaid = true;
    }
  },
  onGameOver(info) { pendingGameOver = info; },
  getDrawSilent() { return drawSilent; },
  getTrustLossCause() { return trustLossCause; },
  setTrustLossCause(cause) { trustLossCause = cause; },
  drawCard(_api, player, silent) { drawCard(player.id, silent); },
};

function getEngine() {
  return engine;
}

function startGame(seedArg) {
  if (typeof JinkenLan !== 'undefined') JinkenLan.leave();
  emitFx('reset');
  try { if (typeof JinkenMoments !== 'undefined') JinkenMoments.clear(); } catch (e) { console.warn(e); }
  const seed = (typeof seedArg === 'number' && Number.isFinite(seedArg))
    ? seedArg
    : (Math.floor(Math.random() * 0xffffffff) + 1);
  trustLossCause = null;
  pendingGameOver = null;
  gameOverShown = false;
  drawSilent = false;

  engine = CardBattleEngine.createGame({
    seed,
    players: [
      { id: 'player', name: 'あなた' },
      { id: 'cpu', name: 'CPU' },
    ],
    rules: JinkenRules.buildRules(DECK_TEMPLATE, rulesIo),
    cardDefs: JinkenRules.buildEngineCardDefs(CARD_DB),
  });
  for (const p of engine.state.players) {
    p.zones.deck.forEach(decorateCard);
  }
  state = createStateFacade(engine);

  // 初期手札5枚配札（turn=1, player, ready）の直後に main へ進める（1ターン目プレイヤーはドローなし）
  engine.start();
  engine.advancePhase();
  syncGameOver();

  document.getElementById('gameOverModal').classList.add('hidden');
  setBanner('試合開始！ あなたのターンです。世論を消費してカードを出してください。');
  render();
}

function addLog(msg) {
  if (!msg) return;
  state.logs.unshift(msg);
  // The inline board shows six entries; the history dialog retains the match.
}

function setBanner(msg) {
  document.getElementById('actionBanner').textContent = msg;
}

function triggerShake() {
  const app = document.getElementById('app');
  app.classList.remove('shake');
  void app.offsetWidth;
  app.classList.add('shake');
}

function triggerGoldFlash() {
  const el = document.getElementById('flashOverlay');
  el.classList.remove('trigger');
  void el.offsetWidth;
  el.classList.add('trigger');
}

function drawCard(sideKey, silent = false) {
  if (!engine) return;
  const player = engine.playerById(sideKey);
  if (!player) return;
  const prevSilent = drawSilent;
  drawSilent = silent;
  try {
    engine.drawCards(player, 1);
  } finally {
    drawSilent = prevSilent;
  }
  syncGameOver();
}

function dealDamage(targetKey, amount, sourceLabel = '') {
  if (!engine || engine.state.over || amount <= 0) return;
  const target = engine.playerById(targetKey);
  if (!target) return;
  JinkenRules.dealDamage(engine, target, amount, sourceLabel, rulesIo);
  syncGameOver();
}

// 勝者と終わり方で引くエピローグ。該当がなければ表示しない。
const EPILOGUES = {
  player: {
    kokyo: '守るための言葉を、守る側が使い果たした。',
    disclosure: '開示された文書の山の前で、統制は言葉を失った。',
    hoard: '抱えた公約の重さで、相手は立っていられなくなった。',
    deckout: '約束の在庫が尽きた。相手には、もう言うべきことが残っていなかった。',
    dignity: '力は尽きた。だが、尽きたのは相手の力のほうだった。'
  },
  cpu: {
    kokyo: '最も便利な魔法の言葉を、あなたが最後まで使った。',
    disclosure: '開示されたのは、あなたが構えていた理由のほうだった。',
    hoard: '抱えたままでは、次の一歩は出なかった。',
    deckout: '出せる公約は、もう一枚もなかった。信じる理由も、一緒に尽きていた。',
    dignity: '尊厳は奪われた。ただし、奪われたという記録だけは残った。'
  }
};

function syncGameOver() {
  if (!engine || !engine.state.over || gameOverShown || !pendingGameOver) return;
  gameOverShown = true;
  const { winner, reason, ending } = pendingGameOver;
  const epilogue = (EPILOGUES[winner] && EPILOGUES[winner][ending]) || '';
  showGameOver(winner, reason, epilogue);
}

function checkGameOver() {
  if (!engine) return false;
  if (!engine.state.over) {
    engine.checkWin();
  }
  if (engine.state.over) {
    syncGameOver();
    return true;
  }
  return false;
}

function showGameOver(winner, reason, epilogue = '') {
  try { if (typeof JinkenMoments !== 'undefined') JinkenMoments.clear(); } catch (e) { console.warn(e); }
  const modal = document.getElementById('gameOverModal');
  const title = document.getElementById('gameOverTitle');
  const icon = document.getElementById('gameOverIcon');
  const reasonEl = document.getElementById('gameOverReason');

  if (winner === 'player') {
    icon.textContent = '👑';
    title.textContent = '勝利！';
    title.className = 'font-serif-jp text-2xl font-black text-[#ebd07f] mb-1';
  } else {
    icon.textContent = '⚖';
    title.textContent = '敗北…';
    title.className = 'font-serif-jp text-2xl font-black text-[#d96c6c] mb-1';
  }
  reasonEl.textContent = reason;
  const epilogueEl = document.getElementById('gameOverEpilogue');
  epilogueEl.textContent = epilogue;
  epilogueEl.classList.toggle('hidden', !epilogue);
  modal.classList.remove('hidden');
  state.cpuLine = winner === 'cpu' ? 'win' : 'lose';
  emitFx('gameover', { winner });
  render();
}

/**
 * カード使用可否判定（コスト・カード条件の判定のみをエンジンへ委譲）
 */
function canPlayCard(sideKey, card) {
  if (state?.lan) return sideKey === 'player' && !!card?.playable;
  if (!engine || !card) return false;
  const player = engine.playerById(sideKey);
  if (!player) return false;
  const inst = card.defId ? card : { defId: card.id };
  return engine.canPlay(player, inst).ok;
}

/**
 * カードプレイ処理
 */
function playCard(sideKey, cardUid) {
  if (state?.lan) { if (sideKey === 'player') JinkenLan.action('play', cardUid); return; }
  if (!engine || engine.state.over) return;
  const player = engine.playerById(sideKey);
  if (!player) return;
  const played = player.zones.hand.find(c => c.uid === cardUid);
  if (!played) return;
  // Capture only public resources and field sizes; no hand or deck contents are passed to the display.
  let before;
  try { if (typeof JinkenMoments !== 'undefined') before = JinkenMoments.snapshot(state); } catch (e) { console.warn(e); }

  const result = engine.playCard(sideKey, cardUid);
  if (!result.ok) return;
  syncGameOver();
  if (before) try {
    const beat = JinkenMoments.moment(sideKey, CARD_DB[played.defId], before, JinkenMoments.snapshot(state),
      engine.state.over && pendingGameOver ? pendingGameOver.winner : null);
    JinkenMoments.present(beat);
  } catch (e) { console.warn(e); }
  render();
}

/**
 * ターン開始時処理
 */
function startTurn(sideKey) {
  if (!engine) return;
  const player = engine.playerById(sideKey);
  if (!player) return;
  if (engine.currentPlayer().id === sideKey && engine.currentPhase().id === 'ready') {
    engine.advancePhase(); // ready -> main（hooks.onPhaseEnter で runTurnStart を実行）
  } else {
    JinkenRules.runTurnStart(engine, player, rulesIo);
  }
  syncGameOver();
  render();
}

/**
 * ターン終了時処理
 */
function endTurnEffects(sideKey) {
  if (!engine) return;
  const player = engine.playerById(sideKey);
  if (!player) return;
  JinkenRules.runTurnEnd(engine, player, rulesIo);
  syncGameOver();
}

/**
 * プレイヤーのターン終了ボタン
 */
function onPlayerEndTurn() {
  if (state?.lan) { JinkenLan.action('end'); return; }
  if (!engine || state.gameOver || state.active !== 'player' || state.busy) return;
  state.busy = true;
  engine.advancePhase(); // main -> end（過労・生存権処理）
  syncGameOver();
  if (engine.state.over) return;

  engine.advancePhase(); // end -> endTurn()（CPU の ready フェイズへ）
  setBanner('CPUのターンです…');
  render();

  const match = state;
  setTimeout(() => { if (state === match) runCpuTurn(); }, 650);
}

/**
 * CPU のターン終了処理
 */
function endCpuTurn() {
  if (!engine || state.gameOver) return;
  engine.advancePhase(); // main -> end（過労・生存権処理）
  syncGameOver();
  if (engine.state.over) return;

  engine.advancePhase(); // end -> endTurn()（turn + 1、プレイヤーの ready フェイズへ）
  state.busy = false;
  startTurn('player'); // ready -> main（世論成長・思想回復・ドロー）
  if (!state.gameOver) setBanner(`TURN ${state.turn}：あなたのターンです。`);
  render();
}
