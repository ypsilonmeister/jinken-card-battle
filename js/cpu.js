// 人権カードバトル — CPU の思考（ターンの実行とカード評価）
// Issue #3 で index.html から分割（元の記述順どおり）

/**
 * CPUの思考ルーチン（簡易AI）
 */
function runCpuTurn() {
  if (state.gameOver) return;
  startTurn('cpu');if(state.gameOver)return;

  const match=state; const step = () => {
    if(state!==match)return;
    if (state.gameOver) return;

    // プレイ可能なカードをスコア付きで評価
    const playable = state.cpu.hand.filter(c => canPlayCard('cpu', c));
    if (playable.length === 0) {
      endTurnEffects('cpu');
      if (state.gameOver) return;
      state.turn += 1;
      state.active = 'player';
      state.busy = false;
      startTurn('player');
      setBanner(`TURN ${state.turn}：あなたのターンです。`);
      render();
      return;
    }

    // 信頼が1のときは《公共の福祉》を原則使わない
    const candidates = playable.filter(c => {
      if (c.id === 'kokyo' && (state.cpu.trust <= 1 || state.cpu.shield)) return false;
      return true;
    });

    if (candidates.length === 0) {
      endTurnEffects('cpu');
      if (state.gameOver) return;
      state.turn += 1;
      state.active = 'player';
      state.busy = false;
      startTurn('player');
      setBanner(`TURN ${state.turn}：あなたのターンです。`);
      render();
      return;
    }

    // 優先度スコア
    candidates.sort((a, b) => scoreCpuCard(b) - scoreCpuCard(a));
    playCard('cpu', candidates[0].uid);

    if (!state.gameOver) {
      setTimeout(step, 700);
    }
  };

  step();
}

function scoreCpuCard(card) {
  if(card.id==='disclosure') return state.player.shield?200:55;
  if(state.player.shield && card.isAttack) return 40-card.cost;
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
