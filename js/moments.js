// Public facts only. These captions describe settled effects; they never adjudicate a card.
const JinkenMoments = (() => {
  const who = side => side === 'player' ? 'あなた' : (typeof state !== 'undefined' && state?.lan ? '相手' : 'CPU');
  const other = side => side === 'player' ? 'cpu' : 'player';
  let lane, flourish;
  function snapshot(state) {
    const side = p => ({ hp:p.hp, trust:Math.max(0,p.trust), shield:p.shield, field:p.field.length });
    return {player:side(state.player), cpu:side(state.cpu)};
  }
  function moment(side, card, before, after, winner) {
    const rival = other(side), actor = who(side), defender = who(rival);
    const label = side === 'player' ? 'good' : 'bad';
    const change = (id, key, name) => ({ label:who(id)+'の'+name, before:before[id][key], after:after[id][key] });
    const changes = (items) => items.filter(x => x.before !== x.after);
    const lostHp=before[rival].hp-after[rival].hp;
    const crossed=before[side].hp<before[rival].hp && after[side].hp>after[rival].hp;
    const detail=actor+'の尊厳 '+before[side].hp+' → '+after[side].hp+' ／ '+defender+' '+before[rival].hp+' → '+after[rival].hp;
    let special=null;
    if(card.id==='igi' && before[side].shield && !after[side].shield && lostHp>0)
      special={kind:'combo',title:'盾を下ろして異議',detail:actor+'が防御を手放し、'+defender+'の尊厳 '+before[rival].hp+' → '+after[rival].hp};
    else if(card.id==='shosu'&&before[side].field<before[rival].field && lostHp>0)
      special={kind:'combo',title:actor+'の少数意見が響いた',detail:'場の権利 '+before[side].field+' 対 '+before[rival].field+' ／ '+defender+'の尊厳 '+before[rival].hp+' → '+after[rival].hp};
    else if(card.id==='toron'&&after[rival].trust<before[rival].trust)
      special={kind:'combo',title:actor+'が討論の順番を生かした',detail:defender+'のドローで信頼 '+before[rival].trust+' → '+after[rival].trust};
    if(crossed) special={kind:'comeback',title:actor+'が《'+card.name+'》で尊厳を逆転',detail};
    if (winner) {
      const lost = other(winner), key = after[lost].trust === 0 ? 'trust' : 'hp';
      const delta = change(lost,key,key === 'trust' ? '信頼' : '尊厳');
      return {finish:true, title:actor+'の《'+card.name+'》', detail:delta.label+' '+delta.before+' → '+delta.after+(special?' ／ '+special.title:'')};
    }
    if ((card.id === 'leviathan' || card.id === 'iken') && before[rival].shield && !after[rival].shield) {
      return {title:'《公共の福祉》が大技を止めた', detail:actor+'の《'+card.name+'》は無効。場の権利も尊厳も失われなかった。',
        changes:changes([change(rival,'trust','信頼')]), major:true, tone:side==='player'?'bad':'good'};
    }
    if (card.id === 'leviathan') {
      const ownLoss = before[side].field-after[side].field, rivalLoss = before[rival].field-after[rival].field;
      return {title:'《リヴァイアサン》降臨', detail:ownLoss && rivalLoss ? '相手の権利も、自分が積んだ権利も場を離れた。'
        : ownLoss ? actor+'は、自分の権利を犠牲にして放った。'
        : rivalLoss ? actor+'の場は空。失われたのは'+defender+'の権利だけ。'
        : '場に壊す権利はない。'+defender+'の尊厳に直撃。',
        changes:changes([change(side,'field','権利'),change(rival,'field','権利'),change(rival,'hp','尊厳')]),
        kind:crossed?'comeback':'power',major:true,tone:'neutral'};
    }
    if (card.id === 'umaregu' && before[side].hp < after[side].hp) {
      return {title:'《生具別尊》、一度きりの降臨', detail:actor+'の尊厳が全回復。この対戦でもう一度は使えない。',
        changes:changes([change(side,'hp','尊厳'),change(rival,'hp','尊厳')]),kind:crossed?'comeback':'power',major:true,tone:label};
    }
    if(special) return {...special,tone:label,major:true};
    if (card.id==='kokyo' && before[side].trust===2 && after[side].trust===1) {
      return {title:'守るために、信頼をひとつ',detail:actor+'は攻撃を一度防げる。だが、ここで《情報公開請求》を受ければ信頼が尽きる。',
        changes:[change(side,'trust','信頼')],tone:'warning'};
    }
    return null;
  }
  function clear() {
    lane?.clear();flourish?.clear();
    const recap=document.getElementById('decisivePlay');
    if(recap){recap.textContent='';recap.hidden=true;}
  }
  function present(beat) {
    if(!beat)return;
    if(beat.finish){
      lane?.clear();flourish?.clear();
      const el=document.getElementById('decisivePlay');
      if(el){el.textContent='決着の一手：'+beat.title+' ／ '+beat.detail;el.hidden=false;}
    } else if(beat.kind && typeof CardBattleMoment!=='undefined'){
      lane?.clear();
      flourish ||= CardBattleMoment.create({host:document.getElementById('momentSlot'),motion:()=>typeof Fx==='undefined'||Fx.motion()!=='reduced'});
      const deltas=(beat.changes||[]).map(c=>c.label+' '+c.before+' → '+c.after).join(' ／ ');
      flourish.show({kind:beat.kind,title:beat.title,detail:beat.detail+(deltas?' '+deltas:'')});
    } else if(typeof CardBattleFeedback!=='undefined'){
      flourish?.clear();
      lane ||= CardBattleFeedback.create({host:document.getElementById('momentSlot'),motion:()=>typeof Fx==='undefined'||Fx.motion()!=='reduced'});
      lane.show(beat);
    }
  }
  return {snapshot,moment,present,clear};
})();
