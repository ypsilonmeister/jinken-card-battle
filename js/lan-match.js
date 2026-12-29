// Jinken rules, public events and game-specific viewer projection.
// The optional engine LAN authority owns turn validation and hidden-information filtering.
(function (global) {
  'use strict';
  const SEATS = ['player', 'cpu'];
  const label = side => side === 'player' ? '先攻' : '後攻';
  const neutral = text => String(text).replaceAll('あなた', '先攻').replaceAll('CPU', '後攻');
  function create({ engineFactory, rules, cardDb, deckTemplate, seed, token }) {
    const logs = ['双方とも尊厳10、信頼3、手札5枚。'];
    let banner = '対戦開始。先攻の手番です。', ending = null;
    let effects = [], authority;
    const opaque = rawUid => authority.tokenFor(rawUid);
    const shared = global.CardBattleLanMatch || (typeof require === 'function' && require('../engine/lan-match.js'));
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
    function card(c) {
      return { id: c.id, uid: c.uid, kinroCounter: c.meta?.kinroCounter || 0 };
    }
    function side(p, own) {
      const r = p.resources;
      return {
        hp: r.hp, maxHp: rules.MAX_HP, trust: r.trust, maxTrust: rules.MAX_TRUST,
        mana: r.mana, maxMana: r.maxMana, shield: r.shield > 0,
        silence: p.states.some(s => s.id === 'silence'), usedUmaregu: r.usedUmaregu > 0,
        deckCount: p.counts.deck, handCount: p.counts.hand, field: p.zones.field.map(card),
        ...(own ? { hand: p.zones.hand.map(c => ({ ...card(c), playable: c.playable })) } : {}),
      };
    }
    authority = shared.create({
      game: eng, seats: SEATS, token,
      policy: {
        resources: ['hp', 'trust', 'mana', 'maxMana', 'shield', 'usedUmaregu'],
        stateFields: { silence: [] }, publicZones: ['field'], countZones: ['deck', 'hand'],
        cardMeta: ['kinroCounter'],
      },
      beforeAction() { effects = []; },
      afterAction({ kind }) {
        if (kind === 'end') banner = eng.state.over ? '対戦終了。' : label(eng.currentPlayer().id) + 'の手番です。';
      },
      project({ turn, active, over, seat, own, other, lastPlay }) {
        const relative = actual => actual === seat ? 'player' : 'cpu';
        return {
          turn, active: relative(active), gameOver: over, player: side(own, true), cpu: side(other, false),
          logs: logs.slice(0, 100), banner, seat: label(seat),
          result: ending ? { winner: relative(ending.winner), ending: ending.ending } : null,
          effects: effects.map(e => ({ ...e, side: relative(e.side) })),
          lastPlay: lastPlay ? { id: lastPlay.id, side: relative(lastPlay.seat) } : null,
        };
      },
    });
    return authority;
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.JinkenLanMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
