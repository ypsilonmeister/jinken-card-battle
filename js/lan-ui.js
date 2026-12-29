// Jinken's LAN UI adapter. Host and guest use the same public-board renderer.
const JinkenLan = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let current = null, active = false, lastRevision = -1;
  let pendingTimer = null, connectionTimer = null;
  const token = () => 'l' + Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
  const msg = text => { $('lanStatus').textContent = text; };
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
  function clearTimers() { clearTimeout(pendingTimer); clearTimeout(connectionTimer); }
  function stopSilently() {
    const old=current; current=null; active=false; lastRevision=-1; clearTimers();
    old?.peer?.close();
  }
  function finishConnection(s, reason) {
    if (current!==s) return;
    clearTimers(); s.failed=true;
    if (s.connected && active) {
      if (state) { state.busy=true; render(); }
      setBanner(reason + ' CPU戦に戻るか、新しく接続してください。');
      $('zoomModal').classList.add('hidden');
    }
    msg(reason);
    $('lanControls').hidden=true;
    $('lanChoose').hidden=false;
    $('lanBack').textContent='CPU戦に戻る';
    if (!$('lanDialog').open) $('lanDialog').showModal();
  }
  function updateControls() {
    $('restartBtnTop').textContent=active?'LAN対戦を終了':'やり直し';
    $('rematchBtn').textContent=active?'CPU戦に戻る':'もう一度対戦する';
  }
  function present(view, rejected=false) {
    if (!view || !bounded(view.revision,0,100000) || !bounded(view.turn,1,100000) ||
        !['player','cpu'].includes(view.active) || typeof view.gameOver!=='boolean' ||
        !['先攻','後攻'].includes(view.seat) || !Array.isArray(view.logs) || view.logs.length>100 ||
        view.logs.some(x=>typeof x!=='string'||x.length>512) || typeof view.banner!=='string'||view.banner.length>512 ||
        (view.gameOver && (!view.result || !['player','cpu'].includes(view.result.winner))) ||
        (!view.gameOver && view.result!==null)) throw Error('view');
    if (view.revision < lastRevision) return;
    const mine=checkSide(view.player,true), opponent=checkSide(view.cpu,false);
    if(!Array.isArray(view.effects)||view.effects.length>100)throw Error('effects');
    const effects=view.effects.map(checkEffect);
    if (view.lastPlay && (!['player','cpu'].includes(view.lastPlay.side) || !Object.hasOwn(CARD_DB,view.lastPlay.id))) throw Error('play');
    const first=lastRevision<0, changed=view.revision>lastRevision;
    const before=!first&&changed&&typeof JinkenMoments!=='undefined'?JinkenMoments.snapshot(state):null;
    clearTimeout(pendingTimer);
    if(before) {
      // The renderer is still on the previous view: capture public card positions
      // before replacing it, then the existing effects dispatch against the new view.
      for(const e of effects) emitFx(e.type,e.detail);
      if(effects.some(e=>e.type==='damage'&&e.detail.amount>=2))triggerShake();
      if(effects.some(e=>e.type==='play'&&e.detail.cardType==='UR')&&!effects.some(e=>e.type==='negate'))triggerGoldFlash();
    }
    active=true; lastRevision=view.revision; engine=null;
    state={lan:true,lanRevision:view.revision,seat:view.seat,player:mine,cpu:opponent,active:view.active,turn:view.turn,
      busy:false,gameOver:view.gameOver,logs:view.logs.slice(),cpuLine:'start',cpuCharacterId:'standard'};
    if(first) {
      emitFx('reset');
      if(typeof JinkenMoments!=='undefined') JinkenMoments.clear();
      $('gameOverModal').classList.add('hidden');
      $('zoomModal').classList.add('hidden');
      if($('opponentModal').open) $('opponentModal').close();
      if($('lanDialog').open) $('lanDialog').close();
    }
    updateControls();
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
  function publish(s, rejected=false) {
    if(current!==s) return;
    const mine=s.match.view('player'), guest=s.match.view('cpu');
    present(mine);
    if(!s.peer.send({type:'view',version:1,view:guest,rejected})) s.peer.close('相手に盤面を送信できませんでした。');
  }
  function newSession(role) {
    stopSilently();
    const s={role,connected:false,failed:false,peer:null,match:null};
    current=s;
    s.peer=CardBattleLanPeer.create({
      onOpen() {
        if(current!==s) return;
        clearTimeout(connectionTimer); s.connected=true;
        if(role==='host') {
          s.match=JinkenLanMatch.create({engineFactory:CardBattleEngine,rules:JinkenRules,cardDb:CARD_DB,
            deckTemplate:DECK_TEMPLATE,seed:crypto.getRandomValues(new Uint32Array(1))[0],token});
          publish(s);
        } else {
          msg('接続できました。盤面を待っています…');
          connectionTimer=setTimeout(()=>s.peer.close('盤面が届きませんでした。'),15000);
        }
      },
      onMessage(data) {
        if(current!==s || !s.connected) return;
        if(!data || data.version!==1) throw Error('version');
        if(role==='host') {
          if(data.type!=='action' || !s.match) throw Error('type');
          const accepted=s.match.act('cpu',data.action);
          publish(s,!accepted);
        } else {
          if(data.type!=='view') throw Error('type');
          clearTimeout(connectionTimer); present(data.view,data.rejected===true);
        }
      },
      onClose(reason) { finishConnection(s,reason); }
    });
    return s;
  }
  function showControls(role) {
    $('lanChoose').hidden=true; $('lanControls').hidden=false;
    $('lanInputLabel').textContent=role==='host'?'相手から届いた返答コード':'ホストから届いた招待コード';
    $('lanApply').textContent=role==='host'?'返答を受け取って接続':'招待に返答する';
    $('lanOutputLabel').textContent=role==='host'?'招待コード（相手に渡す）':'返答コード（ホストに渡す）';
    $('lanOutputGroup').hidden=true; $('lanInputGroup').hidden=false;
    $('lanInput').value=''; $('lanOutput').value=''; $('lanApply').disabled=false;
  }
  async function host() {
    if(typeof RTCPeerConnection==='undefined') {msg('このブラウザはWebRTCに対応していません。');return;}
    showControls('host'); $('lanApply').disabled=true; msg('招待コードを作成中…');
    let s;
    try { s=newSession('host'); const code=await s.peer.offer(); if(current!==s||s.failed)return;
      $('lanOutput').value=code;$('lanOutputGroup').hidden=false;$('lanApply').disabled=false;
      msg('招待コードを相手に渡し、相手の返答をここに貼り付けます。');
    } catch(e) { if(s&&current===s)s.peer.close(e.message);else if(!s)msg(e.message); }
  }
  function join() {
    if(typeof RTCPeerConnection==='undefined') {msg('このブラウザはWebRTCに対応していません。');return;}
    stopSilently(); showControls('guest');msg('相手の招待コードを貼り付けてください。');
  }
  async function apply() {
    const code=$('lanInput').value.trim(); if(!code){msg('コードを貼り付けてください。');return;}
    $('lanApply').disabled=true;
    let s=current;
    try {
      if(s?.role==='host') {
        CardBattleLanPeer.decode(code,'answer'); // typos can be corrected before touching the peer
        await s.peer.accept(code);
        if(current!==s||s.connected||s.failed)return;
        msg('接続を待っています。同じWi-Fiにつながっていることを確認してください。');
        connectionTimer=setTimeout(()=>s.peer.close('接続できませんでした。同じWi-Fiを確認して再試行してください。'),90000);
      } else {
        CardBattleLanPeer.decode(code,'offer');
        s=newSession('guest'); msg('返答コードを作成中…');
        const answer=await s.peer.answer(code); if(current!==s||s.connected||s.failed)return;
        $('lanOutput').value=answer;$('lanOutputGroup').hidden=false;$('lanInputGroup').hidden=true;
        msg('返答コードをホストに渡してください。');
        connectionTimer=setTimeout(()=>s.peer.close('接続がタイムアウトしました。'),180000);
      }
    } catch(e) {
      if(current===s || !s) { msg(e.message); $('lanApply').disabled=false; }
    }
  }
  function open() {
    if($('opponentModal').open)$('opponentModal').close();
    stopSilently(); // when starting a fresh LAN setup, leave any previous match
    if(state?.lan) { startGame(); }
    $('lanChoose').hidden=false; $('lanControls').hidden=true;
    $('lanBack').textContent='閉じる';
    msg('同じWi-Fiの相手と招待・返答コードを交換します。');
    $('lanDialog').showModal();
  }
  function back() {
    const wasActive=active;
    stopSilently(); if($('lanDialog').open)$('lanDialog').close();
    if(wasActive || state?.lan)startGame(); updateControls();
  }
  function action(kind,uid) {
    const s=current;
    if(!active || !s?.connected || s.failed || !state || state.busy || state.gameOver || state.active!=='player') return;
    const a={kind,revision:lastRevision,...(kind==='play'?{uid}:{})};
    if(s.role==='host') {
      try { if(s.match.act('player',a)) publish(s); } catch { s.peer.close('対戦の処理に失敗しました。'); }
    } else {
      state.busy=true;render();$('zoomModal').classList.add('hidden');
      if(!s.peer.send({type:'action',version:1,action:a})) {s.peer.close('送信できませんでした。');return;}
      pendingTimer=setTimeout(()=>s.peer.close('相手の応答がありません。'),15000);
    }
  }
  $('lanOpenBtn').addEventListener('click',open);
  $('lanHost').addEventListener('click',host);
  $('lanJoin').addEventListener('click',join);
  $('lanApply').addEventListener('click',apply);
  $('lanCopy').addEventListener('click',async()=>{
    $('lanOutput').select();
    try {await navigator.clipboard.writeText($('lanOutput').value);msg('コードをコピーしました。相手に渡してください。');}
    catch {msg('コードを選択しました。端末のコピー操作で相手に渡してください。');}
  });
  if(typeof navigator.share==='function'){
    $('lanShare').hidden=false;
    $('lanShare').addEventListener('click',async()=>{
      try {await navigator.share({title:'人権カードバトル 接続コード',text:$('lanOutput').value});}
      catch(e){if(e.name!=='AbortError')msg('共有できませんでした。コピーで相手に渡してください。');}
    });
  }
  $('lanBack').addEventListener('click',back);
  $('lanDialog').addEventListener('cancel',e=>{e.preventDefault();back();});
  return Object.freeze({isActive:()=>active,action,leave(){stopSilently();updateControls();}});
})();
