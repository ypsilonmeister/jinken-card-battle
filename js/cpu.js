// 人権カードバトル — CPU の思考（ターンの実行とカード評価）
// Issue #3 で index.html から分割（元の記述順どおり）

// 対戦相手ごとの判断の偏り（js/characters.js）。手順は全員同じで、数値だけが違う。
function cpuPolicy() {
  return getCpuCharacter(state.cpuCharacterId).policy;
}

/**
 * CPUの思考ルーチン（簡易AI）
 * 参照するのは公開情報と自分の手札だけ（相手の手札と山札の中身は読まない）。
 */
function runCpuTurn() {
  if (state.gameOver) return;
  startTurn('cpu');if(state.gameOver)return;

  const match=state; const step = () => {
    if(state!==match)return;
    if (state.gameOver) return;

    const card = chooseCpuCard();
    if (!card) {
      finishCpuTurn();
      return;
    }
    // playCard より前に決める。この一手で決着した場合は、勝敗のセリフが上書きする
    updateCpuLine(card);
    playCard('cpu', card.uid);

    if (!state.gameOver) {
      setTimeout(step, 700);
    }
  };

  step();
}

function updateCpuLine(card) {
  if (card.id === 'kokyo') {
    state.cpuLine = 'guard';
  } else if (getCpuCharacter(state.cpuCharacterId).signatureCards.includes(card.id)
      && !(card.isAttack && state.player.shield)) {
    state.cpuLine = 'signature';
  }
}

function finishCpuTurn() {
  endTurnEffects('cpu');
  if (state.gameOver) return;
  state.turn += 1;
  state.active = 'player';
  state.busy = false;
  startTurn('player');
  setBanner(`TURN ${state.turn}：あなたのターンです。`);
  render();
}

// 次に使うカードを返す。使わないなら null。状態は変更しない。
function chooseCpuCard() {
  const playable = state.cpu.hand.filter(c => canPlayCard('cpu', c));
  const card = findCpuLethal()
    || playable.filter(c => !shouldCpuHold(c))
      .sort((a, b) => scoreCpuCard(b) - scoreCpuCard(a))[0]
    || findCpuOverflowEscape(playable);
  // 使えないカードを返すと playCard が何もせず、CPUのターンが終わらなくなる
  return card && canPlayCard('cpu', card) ? card : null;
}

function shouldCpuHold(card) {
  const policy = cpuPolicy();
  if (card.id === 'kokyo') {
    return state.cpu.trust < policy.guardMinTrust || state.cpu.hp > policy.guardHp
      || state.cpu.shield || (!policy.guardIntoContract && hasPlayerContract());
  }
  if (policy.holdIntoShield && state.player.shield && ['teiko', 'iken', 'leviathan'].includes(card.id)) return true;
  return !isCpuDrawSafe(card);
}

// ドローするカードが、抱え込み・枯渇を招かないか（ドローしないカードは true）
function isCpuDrawSafe(card) {
  let draws = 0;
  if (card.id === 'gakumon') draws = 2;
  else if (card.id === 'senkyo' || card.id === 'mokuhi') draws = 1;
  else if (card.id === 'disclosure' && !state.player.shield) draws = 1;
  if (draws === 0) return true;
  return state.cpu.hand.length - 1 + draws <= 8
    && state.cpu.deck.length - draws >= cpuPolicy().deckReserve;
}

function hasPlayerContract() {
  return state.player.field.some(c => c.id === 'keiyaku');
}

// 他に使うカードがないとき、次の強制ドローで抱え込まないように手札を減らす
function findCpuOverflowEscape(playable) {
  const cpu = state.cpu;
  if (cpu.hand.length < 8 || cpu.deck.length === 0) return null;

  if (state.player.shield) {
    for (const id of ['iken', 'leviathan', 'teiko']) {
      const held = playable.find(c => c.id === id);
      if (held) return held;
    }
    return null;
  }

  // 9枚以上では1枚減らしても抱え込むので、信頼を払う意味がない
  if (cpuPolicy().guardHp === 0) return null;
  if (cpu.hand.length !== 8 || cpu.trust < 2 || hasPlayerContract()) return null;
  return playable.find(c => c.id === 'kokyo') || null;
}

/**
 * このターンに確実に勝てる手順の1枚目を返す。なければ null。
 * 引くカードが不確定なドロー系と、ダメージにならない《公共の福祉》は使わない。
 */
function findCpuLethal() {
  const { cpu, player } = state;
  const hasDanketsu = cpu.hand.some(c => c.id === 'danketsu');
  const usable = cpu.hand.filter(c => c.isAttack || c.id === 'umaregu'
    || c.id === 'disclosure' || (hasDanketsu && c.type === '権利'));
  const failed = new Set();

  // game.js の canPlayCard・playCard・dealDamage と同じ遷移を仮想状態で辿る
  function apply(s, card) {
    if (card.cost > s.mana) return null;
    if (card.id === 'iken' && s.hp > 5) return null;
    if (card.id === 'umaregu' && (s.hp > 2 || cpu.usedUmaregu)) return null;
    const next = { ...s, mana: s.mana - card.cost };

    if (card.id === 'disclosure') {
      if (!s.oppShield) return null;
      next.oppShield = false;
      next.oppTrust -= 1;
      return next;
    }
    if (card.isAttack && s.oppShield) {
      next.oppShield = false;
      return next;
    }
    if (card.type === '権利') {
      next.field += 1;
      return next;
    }

    let damage = 0;
    switch (card.id) {
      case 'hyogen': damage = 2; break;
      case 'byodo': damage = 1; break;
      case 'danketsu': damage = Math.max(1, s.field); break;
      case 'iken':
      case 'teiko': damage = 3; break;
      case 'umaregu': next.hp = 10; damage = 2; break;
      case 'leviathan': next.field = 0; damage = 4; break;
    }
    if (next.oppSilence) {
      damage -= 1;
      next.oppSilence = false;
    }
    next.oppHp -= damage;
    return next;
  }

  function search(hand, s) {
    const key = [hand.map(c => c.uid), s.mana, s.hp, s.field,
      s.oppHp, s.oppTrust, s.oppShield, s.oppSilence].join('|');
    if (failed.has(key)) return null;
    for (const card of hand) {
      const next = apply(s, card);
      if (!next) continue;
      if (next.oppHp <= 0 || next.oppTrust <= 0
        || search(hand.filter(c => c !== card), next)) return card;
    }
    failed.add(key);
    return null;
  }

  return search(usable, {
    mana: cpu.mana, hp: cpu.hp, field: cpu.field.length,
    oppHp: player.hp, oppTrust: player.trust,
    oppShield: player.shield, oppSilence: player.silence
  });
}

function scoreCpuCard(card) {
  // 防御中の相手への評価は全員共通。それ以外は対戦相手の上書きが先
  if(card.id==='disclosure' && state.player.shield) return 200;
  if(state.player.shield && card.isAttack) return 40-card.cost;
  const { scores } = cpuPolicy();
  if (Object.hasOwn(scores, card.id)) return scores[card.id];
  if (card.id === 'disclosure') return 55;
  if (card.id === 'umaregu') return 100;
  if (card.id === 'iken') return 95;
  if (card.id === 'teiko') return 90;
  if (card.id === 'leviathan' && state.player.field.length >= 2) return 88;
  if (card.id === 'senkyo' || card.id === 'mokuhi') return 80;
  if (card.id === 'shiso' || card.id === 'kinro' || card.id === 'keiyaku') return 75;
  if (card.id === 'hyogen') return 65;
  if (card.id === 'byodo' && state.player.field.length > 0) return 68;
  if (card.id === 'seizon') return 60;
  if (card.id === 'gakumon') return 58;
  if (card.id === 'danketsu') return 45 + state.cpu.field.length * 10;
  if (card.id === 'kokyo') return state.cpu.trust >= 2 ? 40 : -10;
  return 10;
}
