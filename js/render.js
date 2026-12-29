// 人権カードバトル — 描画とイベント登録・初期化
// Issue #3 で index.html から分割（元の記述順どおり）

/**
 * UI 描画
 */
function renderTrustChips(containerId, count, maxCount) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  el.setAttribute('aria-label', '信頼 '+Math.max(0,count)+' / '+maxCount);
  el.setAttribute('role', 'img');
  for (let i = 0; i < maxCount; i++) {
    const chip = document.createElement('span');
    const active = i < count;
    chip.className = `trust-chip ${active ? 'active' : 'lost'}`;
    chip.textContent = active ? '信' : '✕';
    el.appendChild(chip);
  }
}

function renderField(containerId, cards) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  const slotCount = Math.max(4, cards.length);

  for (let i = 0; i < slotCount; i++) {
    const c = cards[i];
    const slot = document.createElement('div');
    slot.className = `field-slot ${c && c.isContract ? 'contract-slot' : ''}`;

    if (!c) {
      const label = document.createElement('span');
      label.className = 'field-slot-label';
      label.textContent = i === 3 ? 'ルール・契約' : '権利・永続';
      slot.appendChild(label);
    } else {
      const div = document.createElement('div');
      div.className = `field-card ${c.isContract ? 'contract-card' : ''}`;
      div.dataset.uid = c.uid;
      const extra = c.id === 'kinro'
        ? `<span class="field-card-meta field-card-overwork text-[9px] text-[#9e2a2b] font-bold" title="毎ターン世論枠+1、過労3で1ダメージ">過労 ${c.kinroCounter}/3</span>`
        : `<span class="field-card-meta field-card-type text-[9px] text-[#554c3d]">${({shiso:'開始：尊厳+1',seizon:'終了：3まで回復',keiyaku:'世論枠+1・契約'})[c.id] || c.type}</span>`;
      div.innerHTML = `
        <div class="field-card-head flex items-center justify-between gap-1">
          <span class="field-card-cost inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#1d232b] border border-[#ebd07f] text-[#ebd07f] text-[9px] font-bold shrink-0">${c.cost}</span>
          ${extra}
        </div>
        <div class="art-frame field-card-art h-[64px] my-1">
          ${getCardArt(c.id)}
        </div>
        <div class="field-card-name cb-card-title font-serif-jp font-bold text-[10.5px] leading-tight text-[#1e1b18] line-clamp-2 text-center">《${c.name}》</div>
      `;
      div.addEventListener('click', () => openCardZoom(c));
      slot.appendChild(div);
    }
    el.appendChild(slot);
  }
}

function renderHand() {
  const el = document.getElementById('playerHand');
  el.innerHTML = '';
  const isMyTurn = state.active === 'player' && !state.gameOver && !state.busy;

  state.player.hand.forEach(card => {
    const usable = isMyTurn && canPlayCard('player', card);
    const faction = getCardFaction(card.id);
    const div = document.createElement('div');
    const typeColor =
      card.type === 'UR' ? 'bg-[#c9a24b] text-[#1c1406]' :
      card.type === 'カウンター' ? 'bg-[#9e2a2b] text-white' :
      card.type === '権利' ? 'bg-[#2a5444] text-[#e8f5ef]' :
      'bg-[#38465c] text-[#e8eef7]';

    div.className = `hr-card faction-${faction} shrink-0 w-[168px] sm:w-[178px] rounded-xl p-2.5 flex flex-col justify-between ${card.type === 'UR' ? 'type-ur' : ''} ${usable ? 'playable' : 'unplayable'}`;

    div.innerHTML = `
      <div>
        <div class="hand-card-top flex items-start justify-between gap-1 mb-1">
          <span class="hand-card-type px-1.5 py-0.5 rounded text-[10px] font-bold ${typeColor}">${card.type}</span>
          <span class="hand-card-cost inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#1d232b] border border-[#ebd07f] text-[#ebd07f] text-xs font-bold shrink-0">${card.cost}</span>
        </div>
        <div class="hand-card-title cb-card-title font-serif-jp font-black text-[12.5px] leading-snug mb-1.5 ${card.type === 'UR' ? 'text-[#f4d782]' : 'text-[#1b1712]'}">《${card.name}》</div>
        <div class="art-frame hand-card-art ${card.type === 'UR' ? 'ur-frame' : ''} h-[78px] mb-1.5">
          ${getCardArt(card.id)}
        </div>
        <p class="hand-card-text text-[10.5px] leading-snug ${card.type === 'UR' ? 'text-[#f2e7ca]' : 'text-[#3a3329]'}">${card.text}</p>
      </div>
      <p class="hand-card-flavor text-[9px] italic mt-1.5 pt-1 border-t ${card.type === 'UR' ? 'border-[#c9a24b]/35 text-[#d7be7a]' : 'border-[#b5985b]/35 text-[#6b604e]'} leading-tight">
        ${card.flavor}
      </p>
    `;

    div.dataset.uid = card.uid;
    div.tabIndex=0;div.setAttribute('role','button');
    div.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();div.click()}};
    div.onclick=()=>openCardZoom(card);
    el.appendChild(div);
  });
}

// 対戦中の相手の表示。文や絵は変わった時だけ書き換える（セリフを再描画のたびに読み上げさせない）
function renderOpponent() {
  if (state.lan) {
    const portrait=document.getElementById('cpuPortrait');
    portrait.setAttribute('src','assets/characters/lan.svg'); portrait.alt='人間の対戦相手';
    for (const [id,text] of Object.entries({cpuName:'対戦相手',cpuTitle:state.seat==='先攻'?'後攻｜LAN対戦':'先攻｜LAN対戦',cpuCreed:'ふたり対戦',cpuLine:state.gameOver?'対戦終了':state.active==='player'?'あなたの手番です':'相手の手番です'})) document.getElementById(id).textContent=text;
    return;
  }
  const character = getCpuCharacter(state.cpuCharacterId);
  const portrait = document.getElementById('cpuPortrait');
  if (portrait.getAttribute('src') !== character.portrait) portrait.setAttribute('src', character.portrait);
  portrait.alt = character.alt;
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el.textContent !== text) el.textContent = text;
  };
  setText('cpuName', character.name);
  setText('cpuTitle', character.title);
  setText('cpuCreed', `信条：${character.creed}`);
  const line = character.lines[state.cpuLine];
  if (line) setText('cpuLine', `「${line}」`);
}

function chooseOpponent(id) {
  selectedCpuId = id;
  startGame();
  document.getElementById('opponentModal').close();
}

function renderOpponentList() {
  const list = document.getElementById('opponentList');
  if (list.children.length) return;
  const addChoice = (html, onClick) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'opponent-card';
    button.innerHTML = html;
    button.addEventListener('click', onClick);
    list.appendChild(button);
  };
  Object.values(CPU_CHARACTERS).forEach(c => addChoice(`
    <img src="${c.portrait}" alt="${c.alt}" />
    <strong class="font-serif-jp">${c.name}</strong>
    <span class="opponent-title">${c.title}</span>
    <span class="opponent-creed">「${c.creed}」</span>
    <span class="opponent-style">${c.style}</span>
  `, () => chooseOpponent(c.id)));
  addChoice(`
    <span class="opponent-random" aria-hidden="true">？</span>
    <strong class="font-serif-jp">おまかせ</strong>
    <span class="opponent-style">5人の中から抽選します。</span>
  `, () => chooseOpponent(pickRandomCpuId()));
}

function openOpponentDialog(first = false) {
  document.getElementById('opponentFirstNote').hidden = !first;
  renderOpponentList();
  const dialog = document.getElementById('opponentModal');
  dialog.showModal();
  document.getElementById('opponentList').scrollTop = 0;
}

function describeDefences(side) {
  if (typeof CardBattleReadout === 'undefined') return;
  for (const [active,suffix,label,detail] of [
    [state[side].shield,'ShieldBadge','公共の福祉','攻撃札を1回無効'],
    [state[side].silence,'SilenceBadge','黙秘権','次のダメージ−1']
  ]) {
    const host = document.getElementById(side+suffix);
    if (!active || host.dataset.described) continue;
    CardBattleReadout.render(host,{effects:[{label,detail,tone:'neutral'}]});
    host.dataset.described='true';
  }
}

// 山札切れの罰が近いことを知らせる残り枚数
const LOW_DECK = 5;

function render() {
  renderOpponent();
  document.getElementById('cpuField').setAttribute('aria-label', state.lan ? '相手の場' : 'CPUの場');

  // ターン表示
  const turnBadge = document.getElementById('turnBadge');
  turnBadge.textContent = `TURN ${state.turn} / ${state.active === 'player' ? 'あなた' : state.lan ? '相手' : 'CPU'}`;

  // CPU
  document.getElementById('cpuHpText').textContent = `${state.cpu.hp} / ${state.cpu.maxHp}`;
  document.getElementById('cpuHpBar').style.width = `${(state.cpu.hp / state.cpu.maxHp) * 100}%`;
  document.getElementById('cpuMana').textContent = `${state.cpu.mana}/${state.cpu.maxMana}`;
  document.getElementById('cpuHandCount').textContent = state.cpu.hand.length;
  document.getElementById('cpuDeckCount').textContent = state.cpu.deck.length;
  document.getElementById('cpuShieldBadge').classList.toggle('hidden', !state.cpu.shield);
  document.getElementById('cpuSilenceBadge').classList.toggle('hidden', !state.cpu.silence);
  describeDefences('cpu');
  renderTrustChips('cpuTrustChips', state.cpu.trust, state.cpu.maxTrust);
  renderField('cpuField', state.cpu.field);

  // Player
  document.getElementById('playerHpText').textContent = `${state.player.hp} / ${state.player.maxHp}`;
  document.getElementById('playerHpBar').style.width = `${(state.player.hp / state.player.maxHp) * 100}%`;
  document.getElementById('playerMana').textContent = `${state.player.mana}/${state.player.maxMana}`;
  document.getElementById('playerHandCount').textContent = state.player.hand.length;
  document.getElementById('playerDeckCount').textContent = state.player.deck.length;
  document.getElementById('playerShieldBadge').classList.toggle('hidden', !state.player.shield);
  document.getElementById('playerSilenceBadge').classList.toggle('hidden', !state.player.silence);
  describeDefences('player');
  renderTrustChips('playerTrustChips', state.player.trust, state.player.maxTrust);
  renderField('playerField', state.player.field);

  // Hand & controls
  renderHand();
  document.getElementById('endTurnBtn').disabled = state.active !== 'player' || state.gameOver || state.busy;

  // ログ
  document.getElementById('battleLog').innerHTML = state.logs.slice(0,6).map(l => `&gt; ${String(l).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}`).join('<br>');

  // ヒント
  const hintEl = document.getElementById('handHint');
  const myAction = state.active === 'player' && !state.gameOver && !state.busy;
  const p = state.player;
  const penalty = p.trust <= 1 ? '信頼0で敗北' : '信頼 −1';
  if (!myAction) hintEl.textContent = '';
  else if (!p.deck.length) hintEl.textContent = '山札0：次のドローで'+penalty;
  else if (p.hand.length >= JinkenRules.HAND_LIMIT) hintEl.textContent = '抱え込み注意：このまま終えると次のドローで'+penalty;
  else if (p.hand.some(c => c.id === 'umaregu' && canPlayCard('player',c))) hintEl.textContent = '《生具別尊》降臨条件を満たしています';
  else if (p.hand.some(c => c.id === 'iken' && canPlayCard('player',c))) hintEl.textContent = '《違憲立法審査権》が発動可能です';
  else if (!p.hand.some(c => canPlayCard('player',c))) hintEl.textContent = '使える札なし。「ターン終了」で次の手番へ';
  else if (p.deck.length <= LOW_DECK) hintEl.textContent = '山札あと'+p.deck.length+'枚：尽きると引くたびに信頼が減ります';
  else hintEl.textContent = '';
  for (const side of ['player', 'cpu']) {
    document.getElementById(side+'DeckCount').classList.toggle('deck-low', state[side].deck.length <= LOW_DECK);
  }
}

// モバイルメニュー開閉の単一ヘルパ（.is-open と aria-expanded を常に同期）
function setHeaderMenuOpen(open) {
  const menu = document.getElementById('headerMenu');
  const btn = document.getElementById('mobileMenuBtn');
  const next = Boolean(open);
  if (menu) menu.classList.toggle('is-open', next);
  if (btn) btn.setAttribute('aria-expanded', String(next));
}

function openLogModal() {
  const dialog = document.getElementById('logModal');
  const list = document.getElementById('logModalList');
  if (!dialog || !list || !state) return;
  list.innerHTML = '';
  const header=document.getElementById('logModalTitle');
  if(header)header.textContent=state.lan?'バトルログ（直近100件）':'バトルログ';
  state.logs.forEach(entry => {
    const p = document.createElement('p');
    p.className = 'log-modal-item';
    p.textContent = `> ${entry}`;
    list.appendChild(p);
  });
  dialog.showModal();
  list.scrollTop = 0;
}

// 信頼の表示そのものが、敗北条件の短い早見表を開く。
for (const id of ['cpuTrustHelp','playerTrustHelp']) {
  document.getElementById(id)?.addEventListener('click', () => document.getElementById('trustGuide').showModal());
}
if (typeof CardBattleReadout !== 'undefined') {
  CardBattleReadout.preload(Object.values(CARD_ART_IMAGES));
}

// イベント登録
document.getElementById('endTurnBtn').addEventListener('click', onPlayerEndTurn);
document.getElementById('restartBtnTop').addEventListener('click', () => {
  setHeaderMenuOpen(false);
  startGame();
});
document.getElementById('rematchBtn').addEventListener('click', startGame);

document.getElementById('rulesBtn').addEventListener('click', () => {
  setHeaderMenuOpen(false);
  document.getElementById('rulesModal').classList.remove('hidden');
});
document.getElementById('closeRulesBtn').addEventListener('click', () => {
  document.getElementById('rulesModal').classList.add('hidden');
});

const mobileMenuBtn = document.getElementById('mobileMenuBtn');
if (mobileMenuBtn) {
  mobileMenuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const menu = document.getElementById('headerMenu');
    setHeaderMenuOpen(!(menu && menu.classList.contains('is-open')));
  });
}

document.addEventListener('click', (event) => {
  const menu = document.getElementById('headerMenu');
  if (!menu || !menu.classList.contains('is-open')) return;
  if (menu.contains(event.target) || (mobileMenuBtn && mobileMenuBtn.contains(event.target))) return;
  setHeaderMenuOpen(false);
});

const logModalBtn = document.getElementById('logModalBtn');
if (logModalBtn) {
  logModalBtn.addEventListener('click', openLogModal);
}

// closedby="any" 未対応ブラウザ向けライトディスミス（ポインタ押下・解放とも矩形外）
const logModalEl = document.getElementById('logModal');
if (logModalEl && typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
  let downOutside = false;
  const isOutside = (event) => {
    const rect = logModalEl.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  logModalEl.addEventListener('pointerdown', (event) => {
    downOutside = event.target === logModalEl && isOutside(event);
  });
  logModalEl.addEventListener('pointerup', (event) => {
    if (downOutside && event.target === logModalEl && isOutside(event)) logModalEl.close();
    downOutside = false;
  });
}

document.getElementById('zoomModal').addEventListener('click', () => {
  document.getElementById('zoomModal').classList.add('hidden');
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.getElementById('zoomModal').classList.add('hidden');
    setHeaderMenuOpen(false);
  }
});
document.getElementById('opponentBtnTop').addEventListener('click', () => {
  setHeaderMenuOpen(false);
  openOpponentDialog();
});
document.getElementById('opponentBtnResult').addEventListener('click', () => openOpponentDialog());

// 起動処理が用意できていれば任せ、なければ従来どおり自分で始める
if (!window.gameBoot) window.addEventListener('load', startGame);

// 最初の相手選び。起動画面が出ている間は重ねず、閉じてから開く。
// 先に標準との対戦が始まっているので、閉じるだけでも遊べる。
window.addEventListener('load', () => {
  if (!state) return;
  const loading = document.getElementById('loadingScreen');
  if (loading.open) loading.addEventListener('close', () => openOpponentDialog(true), { once: true });
  else openOpponentDialog(true);
});
