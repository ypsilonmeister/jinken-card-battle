// 人権カードバトル — 状態管理・対戦の進行・勝敗判定
// Issue #3 で index.html から分割（元の記述順どおり）

/**
 * ゲーム状態
 */
let state = null;
let uidCounter = 1;
// 次に始める対戦の相手（js/characters.js の id）。やり直し・再戦でも保つ。
let selectedCpuId = 'standard';

function createCardInstance(cardId) {
  const base = CARD_DB[cardId];
  return { ...base, uid: uidCounter++, kinroCounter: 0 };
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function initSide() {
  return {
    hp: 10,
    maxHp: 10,
    trust: 3,
    maxTrust: 3,
    mana: 1,
    maxMana: 1,
    deck: shuffle(DECK_TEMPLATE.map(createCardInstance)),
    hand: [],
    field: [],
    shield: false,      // 公共の福祉カウンター待機中
    silence: false,     // 黙秘権（ダメージ-1）
    usedUmaregu: false  // 生具別尊は1試合1回
  };
}

// 演出への通知。演出がない・失敗した場合も対戦は進む。
function emitFx(type, detail) {
  // fx.js が初期化の途中で失敗すると typeof も例外になるので、try の中で調べる。
  try { if (typeof Fx !== 'undefined') Fx.emit(type, detail); } catch (e) { console.warn(e); }
}

function startGame() {
  emitFx('reset');
  state = {
    turn: 1,
    active: 'player', // 'player' or 'cpu'
    gameOver: false,
    busy: false,
    trustLossCause: null, // 直近に信頼が減った原因（エピローグの選択に使う）
    player: initSide(),
    cpu: initSide(),
    cpuCharacterId: selectedCpuId,
    cpuLine: 'start', // 相手に言わせるセリフの場面名
    cpuPinchSaid: false,
    logs: ['双方とも尊厳10、信頼カウンター3、手札5枚でスタート。']
  };

  // 初期手札5枚ドロー
  for (let i = 0; i < 5; i++) {
    drawCard('player', true);
    drawCard('cpu', true);
  }

  document.getElementById('gameOverModal').classList.add('hidden');
  setBanner('試合開始！ あなたのターンです。世論を消費してカードを出してください。');
  render();
}

function addLog(msg) {
  state.logs.unshift(msg);
  if (state.logs.length > 6) state.logs.pop();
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
  const side = state[sideKey];
  if (side.deck.length === 0) {
    state.trustLossCause = 'deckout';
    side.trust--;addLog((sideKey==='player'?'あなた':'CPU')+'は公約を出し尽くした。信頼 −1。');emitFx('trust',{side:sideKey,to:side.trust,cause:'depletion'});checkGameOver();
    if (!silent) addLog(`${sideKey === 'player' ? 'あなた' : 'CPU'}の山札が尽きた！`);
    return;
  }
  if (side.hand.length >= 8) {
    side.deck.pop();
    state.trustLossCause = 'hoard';
    side.trust--;addLog((sideKey==='player'?'あなた':'CPU')+'は公約を抱え込みすぎた。1枚破棄、信頼 −1。');emitFx('trust',{side:sideKey,to:side.trust,cause:'hoard'});checkGameOver();
    return;
  }
  side.hand.push(side.deck.pop());
}

function dealDamage(targetKey, amount, sourceLabel = '') {
  if (state.gameOver || amount <= 0) return;
  const target = state[targetKey];
  let finalDmg = amount;

  if (target.silence) {
    finalDmg = Math.max(0, finalDmg - 1);
    target.silence = false;
    addLog(`《黙秘権》により${targetKey === 'player' ? 'あなた' : 'CPU'}へのダメージが1軽減された！`);
  }

  target.hp = Math.max(0, target.hp - finalDmg);
  if (finalDmg >= 2) triggerShake();

  const label = targetKey === 'player' ? 'あなた' : 'CPU';
  if (finalDmg > 0) {
    addLog(`${sourceLabel ? sourceLabel + '：' : ''}${label}に ${finalDmg} ダメージ！（尊厳 ${target.hp}）`);
  }
  emitFx('damage', { side: targetKey, amount: finalDmg, hp: target.hp });

  checkGameOver();

  if (targetKey === 'cpu' && finalDmg > 0 && !state.gameOver && target.hp <= 3 && !state.cpuPinchSaid) {
    state.cpuLine = 'pinch';
    state.cpuPinchSaid = true;
  }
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

function checkGameOver() {
  if (state.gameOver) return true;
  let winner = null;
  let reason = '';
  let ending = state.trustLossCause;

  if (state.player.trust <= 0) {
    winner = 'cpu';
    reason = 'あなたの信頼カウンターが0になり、「信用失墜」で即敗北しました。';
  } else if (state.cpu.trust <= 0) {
    winner = 'player';
    reason = 'CPUの信頼が尽き、「信用失墜」であなたの勝利です！';
  } else if (state.player.hp <= 0) {
    winner = 'cpu';
    reason = 'あなたの尊厳（HP）が0になりました。';
    ending = 'dignity';
  } else if (state.cpu.hp <= 0) {
    winner = 'player';
    reason = 'CPUの尊厳（HP）を0にし、あなたの勝利です！';
    ending = 'dignity';
  }

  if (winner) {
    state.gameOver = true;
    showGameOver(winner, reason, EPILOGUES[winner][ending] ?? '');
    return true;
  }
  state.trustLossCause = null; // 続行するなら、この原因は持ち越さない
  return false;
}

function showGameOver(winner, reason, epilogue = '') {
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
 * カード使用可否判定
 */
function canPlayCard(sideKey, card) {
  const side = state[sideKey];
  if(card.id==='kokyo' && side.shield) return false;
  if (card.cost > side.mana) return false;
  if (card.id === 'iken' && side.hp > 5) return false;
  if (card.id === 'umaregu' && (side.hp > 2 || side.usedUmaregu)) return false;
  return true;
}

/**
 * 《社会契約》破棄チェック（相手が《公共の福祉》を使った瞬間）
 */
function triggerContractBreak(victimKey) {
  const victim = state[victimKey];
  const idx = victim.field.findIndex(c => c.id === 'keiyaku');
  if (idx !== -1) {
    emitFx('resist', { side: victimKey, contractUid: victim.field[idx].uid });
    victim.field.splice(idx, 1);
    victim.hand.push(createCardInstance('teiko'));
    const name = victimKey === 'player' ? 'あなた' : 'CPU';
    addLog(`《公共の福祉》に反応し、${name}の《社会契約》が破棄 → 《抵抗権》を入手！`);
    setBanner(`${name}の《社会契約》が牙を剥いた！ 手札に《抵抗権》が加わる！`);
  }
}

/**
 * カードプレイ処理
 */
function playCard(sideKey, cardUid) {
  if (state.gameOver) return;
  const oppKey = sideKey === 'player' ? 'cpu' : 'player';
  const side = state[sideKey];
  const opp = state[oppKey];
  const actorName = sideKey === 'player' ? 'あなた' : 'CPU';

  const idx = side.hand.findIndex(c => c.uid === cardUid);
  if (idx === -1) return;
  const card = side.hand[idx];
  if (!canPlayCard(sideKey, card)) return;

  // コスト支払い＆手札から外す
  side.mana -= card.cost;
  side.hand.splice(idx, 1);
  emitFx('play', { side: sideKey, uid: card.uid, id: card.id, cardType: card.type, isAttack: !!card.isAttack });

  // 相手の《公共の福祉》カウンター判定（攻撃系カード）
  if (card.isAttack && opp.shield) {
    opp.shield = false;
    emitFx('negate', { side: oppKey, id: card.id });
    setBanner(`《公共の福祉》発動！ ${actorName}の《${card.name}》は無効化された！`);
    addLog(`${oppKey === 'player' ? 'あなた' : 'CPU'}の《公共の福祉》が《${card.name}》を無効化！`);
    if (opp.trust < opp.maxTrust) {
      opp.trust++;
      addLog(`${oppKey === 'player' ? 'あなた' : 'CPU'}の防御が成功。信頼 +1。`);
    }
    render();
    return;
  }

  // URフラッシュ演出
  if (card.type === 'UR') {
    triggerGoldFlash();
  }

  setBanner(`${actorName}が《${card.name}》を発動！`);

  switch (card.id) {
    case 'disclosure':
      if(opp.shield){
        state.trustLossCause = 'disclosure';
        opp.shield=false; opp.trust--;
        addLog(actorName+'が情報公開を請求。相手の防御解除、信頼 −1。');
        emitFx('trust', { side: oppKey, to: opp.trust, cause: 'disclosure' });
        if(checkGameOver()) return;
      }else{drawCard(sideKey);addLog(actorName+'が公開資料を調査。');}
      break;
    case 'hyogen':
      dealDamage(oppKey, 2, `《表現の自由》`);
      break;
    case 'shiso':
    case 'kinro':
    case 'seizon':
    case 'keiyaku':
      side.field.push(card);
      addLog(`${actorName}は《${card.name}》を場に展開した。`);
      break;
    case 'byodo':
      if (opp.field.length > 0) {
        const rIdx = Math.floor(Math.random() * opp.field.length);
        const removed = opp.field.splice(rIdx, 1)[0];
        emitFx('destroy', { side: oppKey, uids: [removed.uid] });
        addLog(`《法の下の平等》で相手の《${removed.name}》を破壊！`);
      }
      dealDamage(oppKey, 1, `《法の下の平等》`);
      break;
    case 'gakumon':
      drawCard(sideKey);
      drawCard(sideKey);
      addLog(`${actorName}は《学問の自由》で2枚ドロー。`);
      break;
    case 'senkyo':
      drawCard(sideKey);
      side.mana = Math.min(10, side.mana + 1);
      addLog(`${actorName}は《選挙権》で1枚ドロー＆世論+1。`);
      break;
    case 'danketsu': {
      const dmg = Math.max(1, side.field.length);
      dealDamage(oppKey, dmg, `《団結権》(${dmg}点)`);
      break;
    }
    case 'kokyo':
      state.trustLossCause = 'kokyo';
      side.trust -= 1;
      side.shield = true;
      addLog(`${actorName}は《公共の福祉》を構えた！（信頼 -1）`);
      emitFx('guard', { side: sideKey });
      emitFx('trust', { side: sideKey, to: side.trust, cause: 'kokyo' });
      if (checkGameOver()) return;
      triggerContractBreak(oppKey);
      break;
    case 'iken':
      if (opp.field.length > 0) {
        addLog(`《違憲立法審査権》で相手の《権利》${opp.field.length}枚をすべて破壊！`);
        emitFx('destroy', { side: oppKey, uids: opp.field.map(c => c.uid) });
        opp.field = [];
      }
      dealDamage(oppKey, 3, `《違憲立法審査権》`);
      break;
    case 'teiko':
      dealDamage(oppKey, 3, `《抵抗権》`);
      break;
    case 'mokuhi':
      side.silence = true;
      drawCard(sideKey);
      addLog(`${actorName}は《黙秘権》で次のダメージを-1し、1枚ドロー。`);
      break;
    case 'umaregu': {
      side.usedUmaregu = true;
      const healed = 10 - side.hp;
      side.hp = 10;
      addLog(`【UR降臨】${actorName}の《生具別尊》！ 尊厳が10に完全回復！`);
      if (healed > 0) emitFx('heal', { side: sideKey, amount: healed });
      dealDamage(oppKey, 2, `《生具別尊》`);
      break;
    }
    case 'leviathan':
      for (const key of ['player', 'cpu']) {
        if (state[key].field.length > 0) emitFx('destroy', { side: key, uids: state[key].field.map(c => c.uid) });
      }
      state.player.field = [];
      state.cpu.field = [];
      addLog(`【UR降臨】《リヴァイアサン》！ 双方の《権利》をすべて破壊！`);
      dealDamage(oppKey, 4, `《リヴァイアサン》`);
      break;
  }

  render();
}

/**
 * ターン開始時処理
 */
function startTurn(sideKey) {
  const side = state[sideKey];
  const name = sideKey === 'player' ? 'あなた' : 'CPU';

  // 基本世論+1
  let bonus = 0;
  side.field.forEach(c => {
    if (c.id === 'kinro' || c.id === 'keiyaku') bonus += 1;
  });
  side.maxMana = Math.min(10, side.maxMana + 1 + bonus);
  side.mana = side.maxMana;

  // 《思想及び良心の自由》回復
  const shisoCount = side.field.filter(c => c.id === 'shiso').length;
  if (shisoCount > 0 && side.hp < side.maxHp) {
    const before = side.hp;
    side.hp = Math.min(side.maxHp, side.hp + shisoCount);
    addLog(`${name}の《思想及び良心の自由》で尊厳が ${shisoCount} 回復。`);
    emitFx('heal', { side: sideKey, amount: side.hp - before });
  }

  drawCard(sideKey);
  render();
}

/**
 * ターン終了時処理
 */
function endTurnEffects(sideKey) {
  const side = state[sideKey];
  const name = sideKey === 'player' ? 'あなた' : 'CPU';

  // 《勤労の権利と義務》過労チェック
  side.field.forEach(c => {
    if (c.id === 'kinro') {
      c.kinroCounter += 1;
      if (c.kinroCounter >= 3) {
        c.kinroCounter = 0;
        addLog(`${name}の《勤労の権利と義務》で過労ダメージ！`);
        dealDamage(sideKey, 1, '過労');
      }
    }
  });

  if (state.gameOver) return;

  // 《生存権》自動回復
  const hasSeizon = side.field.some(c => c.id === 'seizon');
  if (hasSeizon && side.hp < 3) {
    const healed = 3 - side.hp;
    side.hp = 3;
    addLog(`${name}の《生存権》が発動！ 尊厳が3まで回復。`);
    emitFx('heal', { side: sideKey, amount: healed });
  }
}

/**
 * プレイヤーのターン終了ボタン
 */
function onPlayerEndTurn() {
  if (state.gameOver || state.active !== 'player' || state.busy) return;
  state.busy = true;
  endTurnEffects('player');
  if (state.gameOver) return;

  state.active = 'cpu';
  setBanner('CPUのターンです…');
  render();

  const match=state; setTimeout(()=>{if(state===match)runCpuTurn()},650);
}
