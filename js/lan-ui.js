// Jinken's LAN UI adapter. Host and guest use the same public-board renderer.
const JinkenLan = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const entry = $('lanOpenBtn');
  // CPU play remains available even if an optional LAN script failed to load.
  if (typeof CardBattleLanLobby === 'undefined' || typeof CardBattleLanMatch === 'undefined' ||
      typeof CardBattleLanPeer === 'undefined' || typeof CardBattleLanSession === 'undefined' ||
      typeof JinkenLanMatch === 'undefined') {
    return Object.freeze({ isActive: () => false, action() {}, leave() {} });
  }
  const bounded = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const isToken=v=>typeof v==='string'&&/^l[0-9a-f]{24}$/.test(v);
  const isCard=v=>typeof v==='string'&&Object.hasOwn(CARD_DB,v);
  function checkEffect(e) {
    if(!e||!['player','cpu'].includes(e.side)) throw Error('effect');
    const d={side:e.side};
    switch(e.type){
      case 'play':
        if(!isToken(e.uid)||!isCard(e.id))throw Error('fx card');
        return {type:e.type,detail:{...d,uid:e.uid,id:e.id,cardType:CARD_DB[e.id].type,isAttack:!!CARD_DB[e.id].isAttack}};
      case 'destroy':
        if(!Array.isArray(e.uids)||e.uids.length>100||!e.uids.every(isToken))throw Error('fx destroy');
        return {type:e.type,detail:{...d,uids:e.uids.slice()}};
      case 'resist':
        if(!isToken(e.contractUid))throw Error('fx resist');
        return {type:e.type,detail:{...d,contractUid:e.contractUid}};
      case 'damage':
        if(!bounded(e.amount,0,100)||!bounded(e.hp,0,10))throw Error('fx damage');
        return {type:e.type,detail:{...d,amount:e.amount,hp:e.hp}};
      case 'heal':
        if(!bounded(e.amount,0,10))throw Error('fx heal');
        return {type:e.type,detail:{...d,amount:e.amount}};
      case 'trust':
        if(!bounded(e.to,-10,3)||!['kokyo','disclosure','depletion','hoard'].includes(e.cause))throw Error('fx trust');
        return {type:e.type,detail:{...d,to:e.to,cause:e.cause}};
      case 'negate':
        if(!isCard(e.id))throw Error('fx negate');
        return {type:e.type,detail:{...d,id:e.id}};
      case 'guard':return {type:e.type,detail:d};
      default:throw Error('fx type');
    }
  }
  function checkCard(c, own) {
    if (!c || !Object.prototype.hasOwnProperty.call(CARD_DB, c.id) ||
        typeof c.uid !== 'string' || !/^l[0-9a-f]{24}$/.test(c.uid) ||
        !bounded(c.kinroCounter, 0, 3) || (own && typeof c.playable !== 'boolean')) throw Error('card');
    return { ...CARD_DB[c.id], uid:c.uid, defId:c.id, kinroCounter:c.kinroCounter, playable:own && c.playable };
  }
  function checkSide(s, own) {
    if (!s || !bounded(s.hp,0,10) || s.maxHp!==10 || !bounded(s.trust,-10,3) || s.maxTrust!==3 ||
        !bounded(s.mana,0,10) || !bounded(s.maxMana,1,10) ||
        ['shield','silence','usedUmaregu'].some(k=>typeof s[k]!=='boolean') ||
        !bounded(s.deckCount,0,100) || !bounded(s.handCount,0,100) ||
        !Array.isArray(s.field) || s.field.length>100 ||
        (own && (!Array.isArray(s.hand) || s.hand.length!==s.handCount)) || (!own && 'hand' in s)) throw Error('side');
    return { hp:s.hp,maxHp:s.maxHp,trust:s.trust,maxTrust:s.maxTrust,mana:s.mana,maxMana:s.maxMana,
      shield:s.shield,silence:s.silence,usedUmaregu:s.usedUmaregu,deck:Array(s.deckCount).fill(null),
      hand:own?s.hand.map(c=>checkCard(c,true)):Array(s.handCount).fill(null),
      field:s.field.map(c=>checkCard(c,false)) };
  }
  function updateControls(active) {
    $('restartBtnTop').textContent=active?'LAN対戦を終了':'やり直し';
    $('rematchBtn').textContent=active?'CPU戦に戻る':'もう一度対戦する';
  }
  function present(view, { rejected, first }) {
    if (!view || !bounded(view.revision,0,100000) || !bounded(view.turn,1,100000) ||
        !['player','cpu'].includes(view.active) || typeof view.gameOver!=='boolean' ||
        !['先攻','後攻'].includes(view.seat) || !Array.isArray(view.logs) || view.logs.length>100 ||
        view.logs.some(x=>typeof x!=='string'||x.length>512) || typeof view.banner!=='string'||view.banner.length>512 ||
        (view.gameOver && (!view.result || !['player','cpu'].includes(view.result.winner))) ||
        (!view.gameOver && view.result!==null)) throw Error('view');
    const mine=checkSide(view.player,true), opponent=checkSide(view.cpu,false);
    if(!Array.isArray(view.effects)||view.effects.length>100)throw Error('effects');
    const effects=view.effects.map(checkEffect);
    if (view.lastPlay && (!['player','cpu'].includes(view.lastPlay.side) || !Object.hasOwn(CARD_DB,view.lastPlay.id))) throw Error('play');
    const changed=first || view.revision!==state?.lanRevision;
    const before=!first&&changed&&typeof JinkenMoments!=='undefined'?JinkenMoments.snapshot(state):null;
    if(before) {
      // The renderer is still on the previous view: capture public card positions
      // before replacing it, then the existing effects dispatch against the new view.
      for(const e of effects) emitFx(e.type,e.detail);
      if(effects.some(e=>e.type==='damage'&&e.detail.amount>=2))triggerShake();
      if(effects.some(e=>e.type==='play'&&e.detail.cardType==='UR')&&!effects.some(e=>e.type==='negate'))triggerGoldFlash();
    }
    engine=null;
    state={lan:true,lanRevision:view.revision,seat:view.seat,player:mine,cpu:opponent,active:view.active,turn:view.turn,
      busy:false,gameOver:view.gameOver,logs:view.logs.slice(),cpuLine:'start',cpuCharacterId:'standard'};
    if(first) {
      emitFx('reset');
      if(typeof JinkenMoments!=='undefined') JinkenMoments.clear();
      $('gameOverModal').classList.add('hidden');
      $('zoomModal').classList.add('hidden');
      if($('opponentModal').open) $('opponentModal').close();
    }
    updateControls(true);
    setBanner(rejected?'操作が無効でした。現在の盤面に同期しました。':view.banner+' '+(view.gameOver?'':view.active==='player'?'あなたの手番です。':'相手の手番です。'));
    if(changed) $('zoomModal').classList.add('hidden');
    render();
    if(view.gameOver&&changed) {
      const win=view.result.winner==='player';
      showGameOver(view.result.winner,(win?'相手':'あなた')+(view.result.ending==='dignity'?'の尊厳が0になりました。':'の信頼が尽きました。'));
    }
    if(before&&view.lastPlay) {
      try { JinkenMoments.present(JinkenMoments.moment(view.lastPlay.side,CARD_DB[view.lastPlay.id],before,JinkenMoments.snapshot(state),view.result?.winner)); } catch (e) { console.warn(e); }
    }
  }
  const lobby = CardBattleLanLobby.mount({
    gameId: 'jinken-v1',
    createAuthority() {
      return JinkenLanMatch.create({ engineFactory: CardBattleEngine, rules: JinkenRules, cardDb: CARD_DB,
        deckTemplate: DECK_TEMPLATE, seed: crypto.getRandomValues(new Uint32Array(1))[0] });
    },
    beforeOpen() {
      if ($('opponentModal').open) $('opponentModal').close();
      if (state?.lan) startGame();
    },
    onView: present,
    onPending(pending) {
      if (pending && state?.lan) { state.busy=true; render(); $('zoomModal').classList.add('hidden'); }
    },
    onDisconnect(reason) {
      if (!state?.lan) return;
      state.busy=true; render();
      setBanner(reason+' CPU戦に戻るか、新しく接続してください。');
      $('zoomModal').classList.add('hidden');
    },
    onLeave() {
      if (state?.lan) startGame();
    },
  });
  entry.hidden = false;
  entry.addEventListener('click', () => lobby.open());
  function action(kind, uid) {
    if (!state?.lan || state.busy || state.gameOver || state.active !== 'player') return;
    lobby.act(kind, uid);
  }
  return Object.freeze({
    isActive: () => lobby.isActive(), action,
    leave() { lobby.leave(); updateControls(false); },
  });
})();
