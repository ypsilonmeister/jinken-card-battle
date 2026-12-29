// LAN authoritative match. No transport, DOM or CPU dependencies.
// Only per-seat views leave the authority; the engine/seed/log/RNG never do.
(function (global) {
  'use strict';
  const SEATS = ['player', 'cpu'];
  const label = side => side === 'player' ? '先攻' : '後攻';
  const neutral = text => String(text).replaceAll('あなた', '先攻').replaceAll('CPU', '後攻');
  function create({ engineFactory, rules, cardDb, deckTemplate, seed, token }) {
    const logs = ['双方とも尊厳10、信頼3、手札5枚。'];
    let banner = '対戦開始。先攻の手番です。', ending = null, revision = 0;
    let lastPlay = null, effects = [];
    const tokens = new Map();
    const ids = new Set();
    function opaque(uid) {
      if (!tokens.has(uid)) {
        let id;
        do { id = token(); } while (ids.has(id));
        ids.add(id); tokens.set(uid, id);
      }
      return tokens.get(uid);
    }
    const eng = engineFactory.createGame({
      seed, players: SEATS.map(id => ({ id, name: label(id) })),
      cardDefs: rules.buildEngineCardDefs(cardDb),
      rules: rules.buildRules(deckTemplate, {
        addLog(msg) { if (msg) logs.unshift(neutral(msg)); },
        setBanner(msg) { banner = neutral(msg); },
        emitFx(type,d) {
          // Only rule events known to be public. Do not forward the engine event log.
          if (!SEATS.includes(d.side)) return;
          const base={type,side:d.side};
          if(type==='play') effects.push({...base,id:d.id,uid:opaque(d.uid)});
          else if(type==='destroy') effects.push({...base,uids:d.uids.map(opaque)});
          else if(type==='resist') effects.push({...base,contractUid:opaque(d.contractUid)});
          else if(type==='damage') effects.push({...base,amount:d.amount,hp:d.hp});
          else if(type==='heal') effects.push({...base,amount:d.amount});
          else if(type==='trust') effects.push({...base,to:d.to,cause:d.cause});
          else if(type==='negate') effects.push({...base,id:d.id});
          else if(type==='guard') effects.push(base);
        },
        onGameOver(info) { ending = { winner: info.winner, ending: info.ending || null }; },
      }),
    });
    eng.start(); eng.advancePhase(); eng.checkWin();
    function card(inst) {
      return { id: inst.defId, uid: opaque(inst.uid), kinroCounter: inst.meta?.kinroCounter || 0 };
    }
    function side(id, own) {
      const p = eng.playerById(id), r = p.resources;
      return {
        hp: r.hp, maxHp: rules.MAX_HP, trust: r.trust, maxTrust: rules.MAX_TRUST,
        mana: r.mana, maxMana: r.maxMana, shield: r.shield > 0,
        silence: p.states.some(s => s.id === 'silence'), usedUmaregu: r.usedUmaregu > 0,
        deckCount: p.zones.deck.length, handCount: p.zones.hand.length,
        field: p.zones.field.map(card),
        ...(own ? { hand: p.zones.hand.map(c => ({ ...card(c), playable: eng.canPlay(p, c).ok })) } : {}),
      };
    }
    function view(seat) {
      if (!SEATS.includes(seat)) throw new Error('invalid seat');
      const other = seat === 'player' ? 'cpu' : 'player';
      return {
        revision, turn: eng.state.turn, active: eng.currentPlayer().id === seat ? 'player' : 'cpu',
        gameOver: eng.state.over, player: side(seat, true), cpu: side(other, false),
        logs: logs.slice(0, 100), banner, seat: label(seat),
        result: ending ? { winner: ending.winner === seat ? 'player' : 'cpu', ending: ending.ending } : null,
        effects: effects.map(e=>({...e,side:e.side===seat?'player':'cpu'})),
        lastPlay: lastPlay ? { id: lastPlay.id, side: lastPlay.seat === seat ? 'player' : 'cpu' } : null,
      };
    }
    function act(seat, action) {
      if (!SEATS.includes(seat) || !action || typeof action !== 'object' ||
          action.revision !== revision || eng.state.over || eng.currentPlayer().id !== seat ||
          eng.currentPhase().id !== 'main') return false;
      if (action.kind === 'play') {
        if (typeof action.uid !== 'string') return false;
        const p = eng.playerById(seat);
        const c = p.zones.hand.find(x => opaque(x.uid) === action.uid);
        if (!c || !eng.canPlay(p, c).ok) return false;
        effects = []; lastPlay = { id: c.defId, seat };
        if (!eng.playCard(seat, c.uid).ok) return false;
      } else if (action.kind === 'end') {
        effects = []; lastPlay = null;
        eng.advancePhase(); // main -> end, including end effects
        eng.checkWin();
        if (!eng.state.over) {
          eng.advancePhase(); // ready of next seat
          if (!eng.state.over) eng.advancePhase(); // main, start effects
          eng.checkWin();
        }
        banner = eng.state.over ? '対戦終了。' : label(eng.currentPlayer().id) + 'の手番です。';
      } else return false;
      revision += 1;
      return true;
    }
    return Object.freeze({ view, act });
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.JinkenLanMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
