// 人権カードバトル — 共通エンジン（card-battle-engine）用ルールパック
// DOM 非依存。ブラウザ（window.JinkenRules）と Node（module.exports）の両方で動作する。
(function (global) {
  'use strict';

  const MAX_HP = 10;
  const MAX_TRUST = 3;
  const MAX_MANA = 10;
  const HAND_LIMIT = 8;
  const INITIAL_HAND = 5;

  function noop() {}
  // The optional readout formats only explicit, public values. Tests and the
  // headless simulation do not need a browser (or the presentation bundle).
  function changeText(reason, label, before, after) {
    if (before === after) return '';
    const readout = global.CardBattleReadout;
    return readout ? readout.formatChange({reason,label,before,after})
      : reason + '：' + label + ' ' + before + ' → ' + after;
  }

  function playerLabel(player) {
    return player.id === 'player' ? 'あなた' : 'CPU';
  }

  function opponentOf(api, player) {
    return api.opponentsOf(player)[0];
  }

  function buildEngineCardDefs(cardDb) {
    const defs = {};
    for (const [id, card] of Object.entries(cardDb)) {
      const def = {
        id: card.id,
        name: card.name,
        cardType: card.type,
        isAttack: !!card.isAttack,
        isContract: !!card.isContract,
        afterPlay: card.afterPlay || 'discard',
        effects: card.effects ? card.effects.map((e) => ({ ...e })) : [],
      };
      if (card.cost > 0) {
        def.cost = { resource: 'mana', amount: card.cost };
      }
      if (card.playCondition) {
        def.playCondition = Array.isArray(card.playCondition)
          ? card.playCondition.map((c) => ({ ...c }))
          : { ...card.playCondition };
      }
      defs[id] = def;
    }
    return defs;
  }

  function resolveIo(io) {
    const opts = io || {};
    let localTrustLossCause = null;
    return {
      addLog: opts.addLog || noop,
      setBanner: opts.setBanner || noop,
      emitFx: opts.emitFx || noop,
      onShake: opts.onShake || noop,
      onGoldFlash: opts.onGoldFlash || noop,
      onPinch: opts.onPinch || noop,
      onCardCreated: opts.onCardCreated || null,
      onGameOver: opts.onGameOver || noop,
      getDrawSilent: opts.getDrawSilent || (() => false),
      getTrustLossCause: opts.getTrustLossCause || (() => localTrustLossCause),
      setTrustLossCause: opts.setTrustLossCause || ((cause) => { localTrustLossCause = cause; }),
      drawCard: opts.drawCard || ((api, player) => { api.drawCards(player, 1); }),
    };
  }

  function dealDamage(api, target, amount, sourceLabel, io) {
    if (api.state.over || amount <= 0 || !target) return;
    const h = resolveIo(io);
    let finalDmg = amount;
    const label = playerLabel(target);

    if (target.states.some((s) => s.id === 'silence')) {
      finalDmg = Math.max(0, finalDmg - 1);
      api.applyEffect({ op: 'state.remove', state: 'silence', target: 'self' }, target);
      h.addLog(`《黙秘権》により${label}へのダメージが1軽減された！`);
    }

    const newHp = Math.max(0, target.resources.hp - finalDmg);
    if (finalDmg >= 2) h.onShake();
    if (finalDmg > 0) {
      h.addLog(`${sourceLabel ? sourceLabel + '：' : ''}${label}に ${finalDmg} ダメージ！（尊厳 ${newHp}）`);
    }
    h.emitFx('damage', { side: target.id, amount: finalDmg, hp: newHp });

    api.setResource(target, 'hp', newHp);

    if (target.id === 'cpu' && finalDmg > 0 && !api.state.over && newHp <= 3) {
      h.onPinch(target);
    }
  }

  function runTurnStart(api, player, io) {
    if (!player) return;
    const h = resolveIo(io);
    const name = playerLabel(player);

    let bonus = 0;
    for (const c of player.zones.field) {
      if (c.defId === 'kinro' || c.defId === 'keiyaku') bonus += 1;
    }
    const oldMana = player.resources.mana;
    const newMaxMana = Math.min(MAX_MANA, player.resources.maxMana + 1 + bonus);
    api.setResource(player, 'maxMana', newMaxMana);
    api.setResource(player, 'mana', newMaxMana);

    if (oldMana !== newMaxMana) {
      h.addLog(changeText('手番開始の世論補充', name+'の世論', oldMana, newMaxMana));
    }

    const shisoCount = player.zones.field.filter((c) => c.defId === 'shiso').length;
    if (shisoCount > 0 && player.resources.hp < MAX_HP) {
      const before = player.resources.hp;
      const after = Math.min(MAX_HP, before + shisoCount);
      api.setResource(player, 'hp', after);
      h.addLog(changeText('《思想及び良心の自由》',name+'の尊厳',before,after));
      h.emitFx('heal', { side: player.id, amount: after - before });
    }

    h.drawCard(api, player, false);
  }

  function runTurnEnd(api, player, io) {
    if (!player) return;
    const h = resolveIo(io);
    const name = playerLabel(player);

    for (const c of player.zones.field) {
      if (c.defId === 'kinro') {
        if (!c.meta) c.meta = {};
        c.meta.kinroCounter = (c.meta.kinroCounter || 0) + 1;
        if (c.meta.kinroCounter >= 3) {
          c.meta.kinroCounter = 0;
          h.addLog(`${name}の《勤労の権利と義務》で過労ダメージ！`);
          dealDamage(api, player, 1, '過労', h);
        }
      }
    }

    // 過労ダメージで決着した場合は《生存権》の回復を抑止する
    if (api.state.over) return;

    const hasSeizon = player.zones.field.some((c) => c.defId === 'seizon');
    if (hasSeizon && player.resources.hp < 3) {
      const healed = 3 - player.resources.hp;
      api.setResource(player, 'hp', 3);
      h.addLog(`${name}の《生存権》が発動！ 尊厳が3まで回復。`);
      h.emitFx('heal', { side: player.id, amount: healed });
    }
  }

  function buildRules(deckTemplate, io) {
    const h = resolveIo(io);
    const deckCopy = Array.from(deckTemplate);

    function heal(api, actor, amount, label) {
      const before = actor.resources.hp;
      const after=Math.min(MAX_HP,before+amount);
      if (after===before) return;
      api.setResource(actor,'hp',after);
      h.addLog(changeText('《'+label+'》',playerLabel(actor)+'の尊厳',before,after));
      h.emitFx('heal',{side:actor.id,amount:after-before});
    }

    const handlers = {
      bocho(api, {actor}) {
        if (actor.resources.hp < opponentOf(api,actor).resources.hp) heal(api,actor,1,'傍聴の自由');
      },
      igi(api, {actor}) {
        const guard=actor.resources.shield>0;
        if(guard) {
          api.setResource(actor,'shield',0);
          h.addLog(playerLabel(actor)+'は《異議申立て》で防御を攻撃に転用。信頼は払い戻されない。');
        }
        dealDamage(api,opponentOf(api,actor),guard?3:1,'《異議申立て》',h);
      },
      shosu(api,{actor}) {
        const opp=opponentOf(api,actor);
        const minority=actor.zones.field.length<opp.zones.field.length;
        dealDamage(api,opp,minority?3:1,minority?'《少数意見書》少数側の反論':'《少数意見書》',h);
      },
      kyukai(api,{actor}) {
        const latest=actor.zones.field.pop();
        if(latest) {
          // Draw uses pop(): the bottom is index 0. No shuffle or new instance.
          latest.meta.kinroCounter=0;
          actor.zones.deck.unshift(latest);
          h.addLog(playerLabel(actor)+'の《'+api.cardDefs[latest.defId].name+'》が山札の底へ戻った。');
        }
        heal(api,actor,latest?2:1,'休会動議');
      },
      toron(api,{actor}) {
        h.addLog('《公開討論》：'+playerLabel(actor)+'から順に1枚ずつドロー。');
        h.drawCard(api,actor,false);
        if(actor.resources.trust>0) h.drawCard(api,opponentOf(api,actor),false);
      },
      disclosure(api, ctx) {
        const actor = ctx.actor;
        const opp = opponentOf(api, actor);
        const actorName = playerLabel(actor);
        if (opp.resources.shield > 0) {
          const newTrust = opp.resources.trust - 1;
          api.setResource(opp, 'shield', 0);
          h.setTrustLossCause('disclosure');
          h.addLog(actorName + 'が情報公開を請求。相手の防御解除、信頼 −1。');
          h.emitFx('trust', { side: opp.id, to: newTrust, cause: 'disclosure' });
          api.addResource(opp, 'trust', -1);
        } else {
          h.drawCard(api, actor, false);
          h.addLog(actorName + 'が公開資料を調査。');
        }
      },

      dealDamage(api, ctx, effect) {
        const opp = opponentOf(api, ctx.actor);
        dealDamage(api, opp, effect.amount, effect.label || '', h);
      },

      byodo(api, ctx) {
        const actor = ctx.actor;
        const opp = opponentOf(api, actor);
        if (opp.zones.field.length > 0) {
          api.applyEffect(
            { op: 'card.move', from: 'field', to: 'discard', target: 'opponent', which: 'random', amount: 1 },
            actor
          );
          const removed = opp.zones.discard[opp.zones.discard.length - 1];
          const removedDef = api.cardDefs[removed.defId];
          h.emitFx('destroy', { side: opp.id, uids: [removed.uid] });
          h.addLog(`《法の下の平等》で相手の《${removedDef ? removedDef.name : removed.defId}》を破壊！`);
        }
        dealDamage(api, opp, 1, '《法の下の平等》', h);
      },

      gakumon(api, ctx) {
        const actor = ctx.actor;
        const actorName = playerLabel(actor);
        const initialDeck = actor.zones.deck.length;
        h.drawCard(api, actor, false);
        h.drawCard(api, actor, false);
        h.addLog(`${actorName}の《学問の自由》：山札から引いたのは ${initialDeck-actor.zones.deck.length} 枚。`);
      },

      senkyo(api, ctx) {
        const actor = ctx.actor;
        const actorName = playerLabel(actor);
        h.drawCard(api, actor, false);
        if (!api.state.over && actor.resources.trust > 0) {
          api.addResource(actor, 'mana', 1);
        }
        h.addLog(`${actorName}は《選挙権》で1枚ドロー＆世論+1。`);
      },

      danketsu(api, ctx) {
        const actor = ctx.actor;
        const opp = opponentOf(api, actor);
        const dmg = Math.max(1, actor.zones.field.length);
        dealDamage(api, opp, dmg, `《団結権》(${dmg}点)`, h);
      },

      kokyoGuard(api, ctx) {
        const actor = ctx.actor;
        const actorName = playerLabel(actor);
        const newTrust = actor.resources.trust - 1;
        api.setResource(actor, 'shield', 1);
        h.setTrustLossCause('kokyo');
        h.addLog(`${actorName}は《公共の福祉》を構えた！（信頼 -1）`);
        h.emitFx('guard', { side: actor.id });
        h.emitFx('trust', { side: actor.id, to: newTrust, cause: 'kokyo' });
        api.addResource(actor, 'trust', -1);
      },

      contractBreak(api, ctx) {
        // 《公共の福祉》で信頼が尽きたら即敗北。エンジンは1枚のカードの効果を解決し切ってから
        // 勝敗を判定するため、ここで止めて《社会契約》→《抵抗権》の変換を起こさない。
        if (ctx.actor.resources.trust <= 0) return;
        const opp = opponentOf(api, ctx.actor);
        const idx = opp.zones.field.findIndex((c) => c.defId === 'keiyaku');
        if (idx !== -1) {
          h.emitFx('resist', { side: opp.id, contractUid: opp.zones.field[idx].uid });
          // defId 指定の場からの1枚破棄のみ、card.move の対象外のため例外的に直接移動（メガバンク版前例と同型）
          opp.zones.discard.push(opp.zones.field.splice(idx, 1)[0]);
          const inst = api.giveCard(opp.id, 'teiko', 'hand');
          if (h.onCardCreated) h.onCardCreated(inst);
          const name = playerLabel(opp);
          h.addLog(`《公共の福祉》に反応し、${name}の《社会契約》が破棄 → 《抵抗権》を入手！`);
          h.setBanner(`${name}の《社会契約》が牙を剥いた！ 手札に《抵抗権》が加わる！`);
        }
      },

      destroyField(api, ctx, effect) {
        const actor = ctx.actor;
        if (effect.target === 'allPlayers') {
          for (const p of api.state.players) {
            if (p.zones.field.length > 0) {
              h.emitFx('destroy', { side: p.id, uids: p.zones.field.map((c) => c.uid) });
            }
          }
          api.applyEffect(
            { op: 'card.move', from: 'field', to: 'discard', target: 'allPlayers', which: 'all' },
            actor
          );
          h.addLog('【UR降臨】《リヴァイアサン》！ 双方の《権利》をすべて破壊！');
        } else {
          const opp = opponentOf(api, actor);
          if (opp.zones.field.length > 0) {
            const count = opp.zones.field.length;
            const uids = opp.zones.field.map((c) => c.uid);
            h.addLog(`${effect.label || ''}で相手の《権利》${count}枚をすべて破壊！`);
            h.emitFx('destroy', { side: opp.id, uids });
            api.applyEffect(
              { op: 'card.move', from: 'field', to: 'discard', target: 'opponent', which: 'all' },
              actor
            );
          }
        }
      },

      mokuhiDraw(api, ctx) {
        const actor = ctx.actor;
        const actorName = playerLabel(actor);
        h.drawCard(api, actor, false);
        h.addLog(`${actorName}は《黙秘権》で次のダメージを-1し、1枚ドロー。`);
      },

      umareguHeal(api, ctx) {
        const actor = ctx.actor;
        const actorName = playerLabel(actor);
        api.setResource(actor, 'usedUmaregu', 1);
        const healed = MAX_HP - actor.resources.hp;
        api.setResource(actor, 'hp', MAX_HP);
        h.addLog(`【UR降臨】${actorName}の《生具別尊》！ 尊厳が10に完全回復！`);
        if (healed > 0) h.emitFx('heal', { side: actor.id, amount: healed });
      },
    };

    // 信頼が尽きた後のドロー（《学問の自由》2枚目）で、敗因を上書きしない
    function setLossCause(player, cause) {
      if (player.resources.trust > 0) h.setTrustLossCause(cause);
    }

    const hooks = {
      onPhaseEnter(api, phase) {
        if (phase.id === 'main') {
          const player = api.currentPlayer();
          if (api.state.turn === 1 && player.id === 'player') return;
          runTurnStart(api, player, h);
        } else if (phase.id === 'end') {
          runTurnEnd(api, api.currentPlayer(), h);
        }
      },

      beforeCardEffects(api, player, instance, def) {
        const opp = opponentOf(api, player);
        const actorName = playerLabel(player);
        h.emitFx('play', {
          side: player.id,
          uid: instance.uid,
          id: def.id,
          cardType: def.cardType,
          isAttack: !!def.isAttack,
        });

        if (def.isAttack && opp.resources.shield > 0) {
          api.setResource(opp, 'shield', 0);
          h.emitFx('negate', { side: opp.id, id: def.id });
          h.setBanner(`《公共の福祉》発動！ ${actorName}の《${def.name}》は無効化された！`);
          h.addLog(`${playerLabel(opp)}の《公共の福祉》が《${def.name}》を無効化！`);
          if (opp.resources.trust < MAX_TRUST) {
            api.addResource(opp, 'trust', 1);
            h.addLog(`${playerLabel(opp)}の防御が成功。信頼 +1。`);
          }
          return { cancel: true };
        }

        if (def.cardType === 'UR') {
          h.onGoldFlash();
        }
        h.setBanner(`${actorName}が《${def.name}》を発動！`);
        if (def.afterPlay === 'field') {
          h.addLog(`${actorName}は《${def.name}》を場に展開した。`);
        }
        return null;
      },

      onDeckEmpty(api, player) {
        setLossCause(player, 'deckout');
        const newTrust = player.resources.trust - 1;
        h.addLog(changeText('空の山札からのドロー',playerLabel(player)+'の信頼',Math.max(0,player.resources.trust),Math.max(0,newTrust)));
        h.emitFx('trust', { side: player.id, to: newTrust, cause: 'depletion' });
        api.addResource(player, 'trust', -1);
        if (!h.getDrawSilent()) {
          h.addLog(`${playerLabel(player)}の山札が尽きた！`);
        }
      },

      onHandOverflow(api, player) {
        if (!api.state.over && player.resources.trust > 0) {
          api.applyEffect(
            { op: 'card.move', from: 'hand', to: 'discard', target: 'self', which: 'last', amount: 1 },
            player
          );
        }
        setLossCause(player, 'hoard');
        const newTrust = player.resources.trust - 1;
        h.addLog(changeText('手札上限を超えてドロー',playerLabel(player)+'の信頼',Math.max(0,player.resources.trust),Math.max(0,newTrust)));
        h.emitFx('trust', { side: player.id, to: newTrust, cause: 'hoard' });
        api.addResource(player, 'trust', -1);
      },
    };

    return {
      resources: [
        { id: 'hp', scope: 'player', initial: MAX_HP, min: 0, max: MAX_HP },
        // min 未指定: 決着後の《学問の自由》2枚目で trust=-1 となる現行挙動・既存テストに整合
        { id: 'trust', scope: 'player', initial: MAX_TRUST, max: MAX_TRUST },
        { id: 'mana', scope: 'player', initial: 1, min: 0, max: MAX_MANA },
        { id: 'maxMana', scope: 'player', initial: 1, min: 1, max: MAX_MANA },
        { id: 'shield', scope: 'player', initial: 0, min: 0, max: 1 },
        { id: 'usedUmaregu', scope: 'player', initial: 0, min: 0, max: 1 },
      ],
      playerZones: ['deck', 'hand', 'field', 'discard'],
      sharedZones: [],
      deck: deckCopy,
      initialHand: INITIAL_HAND,
      handLimit: HAND_LIMIT,
      phases: [
        { id: 'ready', actor: 'current' },
        { id: 'main', actor: 'current' },
        { id: 'end', actor: 'current' },
      ],
      handlers,
      hooks,
      winConditions: [
        {
          id: 'jinken-win',
          check(state) {
            const player = state.players.find((p) => p.id === 'player') || state.players[0];
            const cpu = state.players.find((p) => p.id === 'cpu') || state.players[1];
            let winner = null;
            let reason = '';
            let ending = h.getTrustLossCause();

            if (player.resources.trust <= 0) {
              winner = cpu.id;
              reason = 'あなたの信頼カウンターが0になり、「信用失墜」で即敗北しました。';
            } else if (cpu.resources.trust <= 0) {
              winner = player.id;
              reason = 'CPUの信頼が尽き、「信用失墜」であなたの勝利です！';
            } else if (player.resources.hp <= 0) {
              winner = cpu.id;
              reason = 'あなたの尊厳（HP）が0になりました。';
              ending = 'dignity';
            } else if (cpu.resources.hp <= 0) {
              winner = player.id;
              reason = 'CPUの尊厳（HP）を0にし、あなたの勝利です！';
              ending = 'dignity';
            }

            if (winner) {
              h.onGameOver({ winner, reason, ending });
              return { winner };
            }
            h.setTrustLossCause(null);
            return null;
          },
        },
      ],
    };
  }

  const exported = {
    MAX_HP,
    MAX_TRUST,
    MAX_MANA,
    HAND_LIMIT,
    INITIAL_HAND,
    buildEngineCardDefs,
    buildRules,
    runTurnStart,
    runTurnEnd,
    dealDamage,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  global.JinkenRules = exported;
})(typeof window !== 'undefined' ? window : globalThis);
