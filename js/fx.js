// 人権カードバトル — 視覚演出と通知の受け口
// state は書き換えない。必要な値は通知の detail で受け取る。演出は投げっぱなしで、対戦は待たない。

const Fx = (() => {
  const MOTION_KEY = 'jinken.motion';
  const BOARD_MS = 600;
  const NOTICE_MS = 1200;
  const STAGGER_MS = 120;
  const MAX_ELEMENTS = 24;
  const EDGE = 24;

  const $ = (id) => document.getElementById(id);
  const label = (side) => (side === 'player' ? 'あなた' : (typeof state !== 'undefined' && state?.lan ? '相手' : 'CPU'));
  const opponent = (side) => (side === 'player' ? 'cpu' : 'player');

  let queue = [];
  let scheduled = false;
  let epoch = 0; // reset のたびに進め、前の対戦の予約を無効にする
  const live = []; // { el, keep, timer }
  const timers = new Set();
  const rows = { player: null, cpu: null };

  // ---- 設定 ----------------------------------------------------------------

  let choice = null;
  try { choice = localStorage.getItem(MOTION_KEY); } catch (e) { /* この画面の間だけ保持 */ }
  if (choice !== 'full' && choice !== 'reduced') choice = null;
  const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const motion = () => choice || (media && media.matches ? 'reduced' : 'full');
  const reduced = () => motion() === 'reduced';

  function applySettings() {
    document.documentElement.dataset.motion = motion();
    const motionButton = $('motionToggle');
    if (motionButton) {
      motionButton.setAttribute('aria-pressed', String(reduced()));
      motionButton.textContent = reduced() ? '動き 控えめ' : '動き 通常';
    }
    const soundButton = $('soundToggle');
    if (soundButton) {
      const on = typeof Sound !== 'undefined' && !Sound.isMuted();
      soundButton.setAttribute('aria-pressed', String(on));
      soundButton.textContent = on ? '音 ON' : '音 OFF';
      soundButton.disabled = typeof Sound === 'undefined';
    }
  }

  function setMotion(value) {
    choice = value;
    try { localStorage.setItem(MOTION_KEY, value); } catch (e) { /* 同上 */ }
    applySettings();
  }

  $('motionToggle')?.addEventListener('click', () => setMotion(reduced() ? 'full' : 'reduced'));
  $('soundToggle')?.addEventListener('click', () => {
    if (typeof Sound !== 'undefined') Sound.setMuted(!Sound.isMuted());
    applySettings();
  });
  media?.addEventListener?.('change', applySettings);
  applySettings();

  // ---- 位置と要素 ----------------------------------------------------------

  const rectOf = (el) => (el ? el.getBoundingClientRect() : null);
  const byUid = (uid) => document.querySelector(`[data-uid="${uid}"]`);
  const chips = (side) => $(`${side}TrustChips`);
  const panel = (side) => chips(side)?.closest('section');
  const hpBar = (side) => $(`${side}HpBar`)?.parentElement;
  const handArea = (side) => $(side === 'player' ? 'playerHand' : 'cpuHandCount');

  // 画面外の行き先は、端から EDGE px 内側に寄せる。
  function center(rect) {
    const clamp = (v, max) => Math.min(Math.max(v, EDGE), max - EDGE);
    return {
      x: clamp(rect.left + rect.width / 2, window.innerWidth),
      y: clamp(rect.top + rect.height / 2, window.innerHeight)
    };
  }

  function inView(rect) {
    return rect.top >= 0 && rect.left >= 0
      && rect.bottom <= window.innerHeight && rect.right <= window.innerWidth;
  }

  function later(fn, ms) {
    const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms);
    timers.add(timer);
    return timer;
  }

  function drop(entry) {
    const i = live.indexOf(entry);
    if (i !== -1) live.splice(i, 1);
    clearTimeout(entry.timer);
    timers.delete(entry.timer);
    entry.el.remove();
  }

  // keep は信頼の演出。上限を超えても残す。
  function add(el, { ms = BOARD_MS, keep = false } = {}) {
    $('fxLayer').appendChild(el);
    const entry = { el, keep };
    entry.timer = later(() => drop(entry), ms);
    live.push(entry);
    while (live.length > MAX_ELEMENTS) {
      const oldest = live.find((e) => !e.keep);
      if (!oldest) break;
      drop(oldest);
    }
    return el;
  }

  function make(className, text) {
    const el = document.createElement('div');
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function place(el, { left, top, width, height }) {
    Object.assign(el.style, { left: `${left}px`, top: `${top}px` });
    if (width !== undefined) Object.assign(el.style, { width: `${width}px`, height: `${height}px` });
    return el;
  }

  const box = (className, rect, options, text) => rect && add(place(make(className, text), rect), options);

  // 中心を (x, y) に置く文字。画面の端でも切れないように寄せる。
  function tag(className, text, x, y, options) {
    const el = add(place(make(`fx-tag ${className}`, text), { left: x, top: y }), options);
    const half = el.offsetWidth / 2;
    const halfHeight = el.offsetHeight / 2;
    el.style.left = `${Math.min(Math.max(x, half + 8), window.innerWidth - half - 8)}px`;
    el.style.top = `${Math.min(Math.max(y, halfHeight + 8), window.innerHeight - halfHeight - 8)}px`;
    return el;
  }

  function moveBy(el, from, to) {
    el.style.setProperty('--fx-dx', `${to.x - from.x}px`);
    el.style.setProperty('--fx-dy', `${to.y - from.y}px`);
    return el;
  }

  // ---- 各場面 --------------------------------------------------------------

  function trustEffect({ side, to }, order) {
    later(() => {
      const chip = chips(side)?.children[to];
      const rect = rectOf(chip);
      if (!rect) return;
      const at = center(rect);
      const keep = { keep: true };
      if (!reduced()) {
        // 残りが少ないほど強くする。
        const size = { 2: 40, 1: 68, 0: 80 }[to];
        box(`fx-ring fx-trust-layer`, { left: at.x - size / 2, top: at.y - size / 2, width: size, height: size }, keep);
        const pieces = to === 0 ? 6 : 2;
        for (let i = 0; i < pieces; i++) {
          const piece = box(`fx-wax fx-trust-layer ${to === 0 ? `fx-shard fx-shard-${i}` : `fx-half-${i}`} ${to === 2 ? 'fx-cracked' : ''}`,
            { left: at.x - 12, top: at.y - 12, width: 24, height: 24 }, keep, '信');
          piece.setAttribute('data-piece', i);
        }
      } else {
        box('fx-frame fx-trust-layer', rect, keep);
      }
      if (to === 1) box('fx-frame fx-trust-layer', rectOf(panel(side)), keep);
      tag('fx-trust-text fx-trust-layer', '信頼 −1', at.x, at.y + 26, keep);
    }, order * STAGGER_MS);
  }

  function damageEffect({ side, amount }) {
    const bar = rectOf(hpBar(side));
    if (!bar) return;
    box('fx-frame', rectOf(panel(side)));
    const at = center(bar);
    tag('fx-damage', amount > 0 ? `−${amount}` : '軽減', at.x, at.y - 14);
  }

  function healEffect({ side, amount }) {
    const bar = rectOf(hpBar(side));
    if (!bar) return;
    box('fx-glow', bar);
    const at = center(bar);
    tag('fx-heal', `＋${amount}`, at.x, at.y - 14);
  }

  function miniCard(id) {
    const el = make('fx-mini');
    if (typeof getCardArt === 'function') el.innerHTML = getCardArt(id);
    return el;
  }

  function playEffect({ side, uid, id, cardType, isAttack }, from, negated) {
    const defender = opponent(side);
    let target;
    if (negated) target = panel(defender);
    else if (isAttack) target = hpBar(defender);
    else if (cardType === '権利') target = byUid(uid);
    else target = chips(side);
    const to = rectOf(target);
    if (!negated && cardType === '権利' && to && !reduced()) target.classList.add('fx-placed');
    if (!from || !to || reduced()) return;
    const start = center(from);
    const card = place(miniCard(id), { left: start.x - 22, top: start.y - 30 });
    moveBy(card, start, center(to));
    if (negated) card.className += ' fx-stopped';
    add(card);
  }

  function negateEffect({ side }) {
    const rect = rectOf(panel(side));
    if (!rect) return;
    box('fx-frame', rect);
    const at = center(rect);
    tag('fx-stamp', '公共の福祉', at.x, at.y);
  }

  function guardEffect({ side }) {
    const rect = rectOf(panel(side));
    if (!rect) return;
    const at = center(rectOf(chips(side)));
    if (reduced()) box('fx-frame fx-guard-frame', rect);
    else box('fx-shield', { left: at.x - 48, top: at.y - 48, width: 96, height: 96 });
    tag('fx-guard-text', '公共の福祉', at.x, at.y - 30);
  }

  function destroyEffect(_detail, ghosts) {
    for (const { rect, node } of ghosts) {
      if (reduced()) {
        box('fx-frame', rect);
        continue;
      }
      const ghost = place(make('fx-ghost fx-crumble'), rect);
      ghost.appendChild(node);
      add(ghost);
    }
  }

  function resistEffect({ side }, ghosts) {
    const [ghost] = ghosts;
    if (!ghost) return;
    const { rect, node } = ghost;
    const at = center(rect);
    if (reduced()) {
      box('fx-frame', rect);
      tag('fx-resist-text', '《抵抗権》', at.x, at.y);
      return;
    }
    for (const half of ['fx-tear-left', 'fx-tear-right']) {
      const el = place(make(`fx-ghost ${half}`), rect);
      el.appendChild(node.cloneNode(true));
      add(el);
    }
    const card = tag('fx-resist-text fx-fly', '《抵抗権》', at.x, at.y);
    const hand = rectOf(handArea(side));
    if (hand) moveBy(card, at, center(hand));
  }

  // 決着は結果モーダルの枠内にも出す。信頼の決着では最後の蝋封が砕ける。
  function gameOverEffect({ winner }, batch) {
    const loser = opponent(winner);
    const trust = batch.filter((e) => e.type === 'trust' && e.detail.side === loser && e.detail.to >= 0);
    const byTrust = trust.some((e) => e.detail.to === 0);
    const panelBox = $('gameOverFx');
    panelBox.textContent = '';
    if (byTrust) {
      const seals = make('fx-seals');
      for (let i = 0; i < 3; i++) {
        seals.appendChild(make(`trust-chip lost fx-seal ${i === 0 ? 'fx-shattered' : ''}`, '✕'));
      }
      panelBox.appendChild(seals);
    }
    panelBox.appendChild(make('fx-result-text',
      byTrust ? `${label(loser)} 信頼 −${trust.length}（残り0）` : `${label(loser)} 尊厳 0`));
    const modal = $('gameOverModal');
    modal.classList.add(winner === 'player' ? 'fx-win' : 'fx-lose');
    if (!reduced()) modal.classList.add('fx-dim');
  }

  // ---- 画面外の変化の知らせ ------------------------------------------------

  function noticeText(side, { lost, remaining, damage, healed }) {
    const parts = [];
    if (lost) parts.push(`信頼 −${lost}（残り${remaining}）`);
    if (damage) parts.push(`尊厳 −${damage}`);
    if (healed) parts.push(`尊厳 ＋${healed}`);
    return `${label(side)} ${parts.join('・')}`;
  }

  // 自分のカード使用は拡大画面の「発動」から来る。その画面はこの直後に閉じるので数えない。
  function covered(batch) {
    const open = (id) => $(id) && !$(id).classList.contains('hidden');
    const ownPlay = batch.some((e) => e.type === 'play' && e.detail.side === 'player');
    return open('rulesModal') || (!ownPlay && open('zoomModal'));
  }

  function notify(batch) {
    const hidden = covered(batch);
    for (const side of ['player', 'cpu']) {
      const change = { lost: 0, remaining: 0, damage: 0, healed: 0 };
      let anchor = null;
      for (const { type, detail } of batch) {
        if (detail.side !== side) continue;
        let target = null;
        if (type === 'trust' && detail.to > 0) target = chips(side)?.children[detail.to];
        else if ((type === 'damage' || type === 'heal') && detail.amount > 0) target = hpBar(side);
        const rect = rectOf(target);
        if (!rect || (!hidden && inView(rect))) continue;
        if (type === 'trust') {
          change.lost++;
          change.remaining = detail.to;
        } else {
          change[type === 'damage' ? 'damage' : 'healed'] += detail.amount;
        }
        anchor = rect;
      }
      if (anchor) showRow(side, change, anchor);
    }
  }

  function removeRow(side) {
    const row = rows[side];
    if (!row) return;
    clearTimeout(row.timer);
    timers.delete(row.timer);
    row.el.remove();
    rows[side] = null;
  }

  // 1つの側につき1行。表示中に次の変化が来たら、まとめた内容に書き換える。
  function showRow(side, change, anchor) {
    const old = rows[side]?.change;
    if (old) {
      change = {
        lost: old.lost + change.lost,
        remaining: change.lost ? change.remaining : old.remaining,
        damage: old.damage + change.damage,
        healed: old.healed + change.healed
      };
    }
    removeRow(side);
    const el = make(`fx-notice-row ${old ? 'fx-notice-update' : ''}`, noticeText(side, change));
    const edge = anchor.bottom > window.innerHeight ? '.fx-notice-bottom' : '.fx-notice-top';
    $('fxNotice').querySelector(edge).appendChild(el);
    rows[side] = { el, change, timer: later(() => removeRow(side), NOTICE_MS) };
  }

  // ---- 受け口 --------------------------------------------------------------

  function reset() {
    epoch++;
    queue = [];
    scheduled = false;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const entry of live.splice(0)) entry.el.remove();
    removeRow('player');
    removeRow('cpu');
    $('gameOverFx').textContent = '';
    $('gameOverModal').classList.remove('fx-win', 'fx-lose', 'fx-dim');
    $('app')?.classList.remove('shake');
    $('flashOverlay')?.classList.remove('trigger');
    if (typeof Sound !== 'undefined') Sound.stopAll();
  }

  function playSounds(batch) {
    if (typeof Sound === 'undefined') return;
    let trusts = 0;
    for (const { type, detail } of batch) {
      if (type === 'trust') {
        if (detail.to < 0) continue;
        Sound.play('trust', { pitch: [0.6, 0.8, 1][detail.to] ?? 1, delay: trusts++ * STAGGER_MS / 1000 });
      } else if (type === 'damage') {
        if (detail.amount > 0) Sound.play('damage', { level: Math.min(1.4, 0.6 + detail.amount * 0.2) });
      } else if (type === 'gameover') {
        Sound.play(detail.winner === 'player' ? 'win' : 'lose', { delay: 0.25 });
      } else {
        Sound.play(type);
      }
    }
  }

  const effects = {
    damage: damageEffect, heal: healEffect, negate: negateEffect,
    guard: guardEffect, destroy: destroyEffect, resist: resistEffect
  };

  function flush(issued) {
    if (issued !== epoch) return;
    scheduled = false;
    const batch = queue;
    queue = [];
    const over = batch.find((e) => e.type === 'gameover');
    if (over) {
      gameOverEffect(over.detail, batch);
      // 帯はモーダルより手前にある。前の操作の残数を、結果枠の前に残さない。
      removeRow('player');
      removeRow('cpu');
    }
    if (document.hidden) return;

    playSounds(batch);
    const negated = batch.some((e) => e.type === 'negate');
    let trusts = 0;
    for (const { type, detail, ghosts, from } of batch) {
      if (type === 'trust') {
        if (detail.to >= 0) trustEffect(detail, trusts++);
      } else if (type === 'play') {
        playEffect(detail, from, negated);
      } else {
        effects[type]?.(detail, ghosts);
      }
    }
    if (!over) notify(batch);
  }

  // 消える要素は、描画し直される前の今のうちに控える。
  function capture(type, detail) {
    if (type === 'play') {
      const source = detail.side === 'player' ? byUid(detail.uid) : handArea(detail.side);
      return { from: rectOf(source) };
    }
    const uids = type === 'destroy' ? detail.uids : type === 'resist' ? [detail.contractUid] : [];
    return {
      ghosts: uids.map(byUid).filter(Boolean).map((el) => {
        const node = el.cloneNode(true);
        node.removeAttribute('data-uid');
        return { rect: el.getBoundingClientRect(), node };
      })
    };
  }

  function emit(type, detail = {}) {
    if (type === 'reset') {
      reset();
      return;
    }
    queue.push({ type, detail, ...capture(type, detail) });
    if (!scheduled) {
      scheduled = true;
      const issued = epoch;
      queueMicrotask(() => {
        try { flush(issued); } catch (e) { console.warn(e); }
      });
    }
  }

  return { emit, setMotion, motion };
})();
