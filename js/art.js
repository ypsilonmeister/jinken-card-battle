// 人権カードバトル — カードアート生成・陣営判定・カード拡大表示
// Issue #3 で index.html から分割（元の記述順どおり）

/**
 * 全カード固有のインラインSVGイラスト生成関数
 * （和風木版画 / 西洋銅版画 / UR金箔調）
 */
function getCardArtSvg(cardId) {
  const arts = {
    hyogen: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#211d18"/>
      <circle cx="60" cy="36" r="24" fill="#b84a39" opacity="0.85"/>
      <path d="M22 46 Q46 20 66 28 Q84 12 98 22 Q86 44 62 46 Q40 58 22 46Z" fill="#f3ead2" stroke="#1e1812" stroke-width="2"/>
      <path d="M36 42 L78 24 M44 48 L84 32" stroke="#9e2a2b" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M18 18 Q30 14 38 22 M86 52 Q96 46 106 54" stroke="#ebd07f" stroke-width="1.5" fill="none"/>
    </svg>`,
    shiso: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#18222a"/>
      <circle cx="60" cy="36" r="22" fill="none" stroke="#c9a24b" stroke-width="1.5" stroke-dasharray="4 3"/>
      <path d="M60 12 C45 12 36 24 38 38 C40 48 48 54 60 60 C72 54 80 48 82 38 C84 24 75 12 60 12Z" fill="#f2ead4" opacity="0.92"/>
      <circle cx="60" cy="33" r="9" fill="#2a5444"/>
      <circle cx="60" cy="33" r="3.5" fill="#ebd07f"/>
      <path d="M60 6 L60 11 M60 61 L60 66 M30 36 L35 36 M85 36 L90 36" stroke="#ebd07f" stroke-width="1.5"/>
    </svg>`,
    kinro: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#221e19"/>
      <circle cx="60" cy="36" r="23" fill="none" stroke="#d4af57" stroke-width="5" stroke-dasharray="7 5"/>
      <circle cx="60" cy="36" r="14" fill="#3a3022" stroke="#d4af57" stroke-width="2"/>
      <path d="M26 54 L94 54" stroke="#9e2a2b" stroke-width="3"/>
      <path d="M52 20 L68 50 M68 20 L52 50" stroke="#f5ead0" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
    seizon: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#1c2620"/>
      <circle cx="60" cy="24" r="14" fill="#ebd07f" opacity="0.88"/>
      <path d="M10 56 Q35 38 60 48 Q85 38 110 56 L110 72 L10 72Z" fill="#2f523e"/>
      <path d="M60 54 L60 28 M60 42 Q48 34 42 40 M60 38 Q72 30 78 36" stroke="#f5e9c8" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    </svg>`,
    byodo: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#202026"/>
      <line x1="60" y1="12" x2="60" y2="58" stroke="#e5c570" stroke-width="3"/>
      <line x1="28" y1="24" x2="92" y2="24" stroke="#e5c570" stroke-width="2.5"/>
      <path d="M28 24 L20 44 L36 44 Z" fill="none" stroke="#f6eed8" stroke-width="1.8"/>
      <path d="M92 24 L84 44 L100 44 Z" fill="none" stroke="#f6eed8" stroke-width="1.8"/>
      <rect x="44" y="56" width="32" height="6" rx="2" fill="#c9a24b"/>
    </svg>`,
    gakumon: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#1b2230"/>
      <circle cx="60" cy="24" r="18" fill="#ebd07f" opacity="0.22"/>
      <path d="M22 50 Q42 40 60 50 Q78 40 98 50 L94 28 Q76 18 60 28 Q44 18 26 28Z" fill="#f3ebd6" stroke="#2c2419" stroke-width="2"/>
      <line x1="60" y1="28" x2="60" y2="50" stroke="#8c7242" stroke-width="2"/>
      <path d="M34 34 H50 M34 40 H48 M70 34 H86 M72 40 H86" stroke="#5b5346" stroke-width="1.6"/>
    </svg>`,
    senkyo: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#231f1b"/>
      <rect x="34" y="34" width="52" height="28" rx="3" fill="#d9cbb0" stroke="#6e5a38" stroke-width="2"/>
      <rect x="46" y="38" width="28" height="4" fill="#1c1814"/>
      <rect x="52" y="10" width="16" height="26" transform="rotate(-12 60 23)" fill="#faf4e6" stroke="#9e2a2b" stroke-width="1.8"/>
      <circle cx="60" cy="23" r="3" fill="#9e2a2b"/>
    </svg>`,
    danketsu: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#2b1b19"/>
      <circle cx="60" cy="36" r="24" fill="#9e2a2b" opacity="0.55"/>
      <path d="M34 58 L44 26 L52 58 M52 58 L60 18 L68 58 M68 58 L76 26 L86 58" stroke="#f5ebd2" stroke-width="3.2" fill="none" stroke-linejoin="round"/>
      <rect x="32" y="42" width="56" height="6" rx="2" fill="#ebd07f"/>
    </svg>`,
    kokyo: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#2b1415"/>
      <path d="M60 10 L92 22 C92 44 78 56 60 64 C42 56 28 44 28 22 Z" fill="#9e2a2b" stroke="#ebd07f" stroke-width="2.5"/>
      <path d="M60 20 L78 27 C78 40 70 48 60 54 C50 48 42 40 42 27 Z" fill="#4e1314"/>
      <line x1="48" y1="36" x2="72" y2="36" stroke="#ebd07f" stroke-width="3"/>
      <line x1="60" y1="26" x2="60" y2="46" stroke="#ebd07f" stroke-width="3"/>
    </svg>`,
    iken: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#18151d"/>
      <rect x="44" y="16" width="38" height="16" rx="3" transform="rotate(-24 63 24)" fill="#c9a24b" stroke="#f7e4a6" stroke-width="1.5"/>
      <line x1="62" y1="26" x2="36" y2="56" stroke="#a68034" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M24 58 L96 58" stroke="#9e2a2b" stroke-width="3.5"/>
      <path d="M74 44 L86 34 M80 50 L94 42" stroke="#ebd07f" stroke-width="2"/>
    </svg>`,
    keiyaku: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#261e16"/>
      <rect x="26" y="14" width="68" height="44" rx="4" fill="#efe2c4" stroke="#8a6b39" stroke-width="2"/>
      <path d="M36 24 H84 M36 32 H78 M36 40 H66" stroke="#5b4d38" stroke-width="2"/>
      <circle cx="80" cy="46" r="10" fill="#9e2a2b" stroke="#f3c6a5" stroke-width="1.5"/>
      <path d="M76 54 L72 64 M84 54 L88 64" stroke="#9e2a2b" stroke-width="2.5"/>
    </svg>`,
    teiko: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#2c1212"/>
      <path d="M60 12 C76 26 84 40 72 56 C66 64 54 64 48 56 C36 40 44 26 60 12Z" fill="#e06d34"/>
      <path d="M60 26 C68 34 72 42 66 52 C62 56 58 56 54 52 C48 42 52 34 60 26Z" fill="#f6d573"/>
      <path d="M22 60 L98 16" stroke="#1a0b0b" stroke-width="5"/>
      <path d="M22 60 L98 16" stroke="#f4e6c3" stroke-width="1.8" stroke-dasharray="6 4"/>
    </svg>`,
    mokuhi: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#171e26"/>
      <path d="M30 36 Q60 14 90 36 Q60 58 30 36Z" fill="#2a3542" stroke="#8da1be" stroke-width="2"/>
      <line x1="36" y1="36" x2="84" y2="36" stroke="#d8e3f5" stroke-width="2.5"/>
      <line x1="60" y1="16" x2="60" y2="56" stroke="#9e2a2b" stroke-width="4" stroke-linecap="round"/>
    </svg>`,
    umaregu: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#1c150c"/>
      <circle cx="60" cy="36" r="26" fill="none" stroke="#ebd07f" stroke-width="2" stroke-dasharray="3 3"/>
      <circle cx="60" cy="36" r="18" fill="#ebd07f" opacity="0.28"/>
      <circle cx="60" cy="36" r="11" fill="#f7e3a2"/>
      <path d="M60 6 L64 20 L60 16 L56 20Z M60 66 L64 52 L60 56 L56 52Z M20 36 L34 32 L30 36 L34 40Z M100 36 L86 32 L90 36 L86 40Z" fill="#ebd07f"/>
    </svg>`,
    leviathan: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#14181e"/>
      <path d="M10 56 Q30 46 50 56 T90 56 T116 56 L116 72 L10 72Z" fill="#23303d"/>
      <path d="M40 52 C38 26 48 14 60 14 C72 14 82 26 80 52 Z" fill="#c9a24b" opacity="0.28" stroke="#ebd07f" stroke-width="2"/>
      <path d="M52 14 L56 6 L60 12 L64 6 L68 14 Z" fill="#ebd07f"/>
      <line x1="36" y1="20" x2="26" y2="54" stroke="#f0d890" stroke-width="2.5"/>
      <line x1="84" y1="20" x2="94" y2="54" stroke="#f0d890" stroke-width="2.5"/>
    </svg>`,
    // 追加・汎用フォールバック用（将来の拡張カードにも対応）
    disclosure: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg"><rect width="120" height="72" fill="#293944"/><g transform="rotate(-8 60 36)"><path fill="#f4e3bd" d="M36 5h48v62H36z"/><path stroke="#221e1a" stroke-width="5" d="M42 16h22M42 26h36M42 35h28M42 44h35M42 53h18"/><circle cx="77" cy="53" r="10" fill="none" stroke="#b13928" stroke-width="3"/></g></svg>`,
    kenetsu: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#231c18"/>
      <rect x="24" y="14" width="72" height="44" fill="#efe6d0"/>
      <rect x="32" y="24" width="56" height="8" fill="#111"/>
      <rect x="32" y="38" width="44" height="8" fill="#111"/>
      <line x1="20" y1="60" x2="100" y2="12" stroke="#9e2a2b" stroke-width="4"/>
    </svg>`,
    default: `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="72" fill="#1f1c18"/>
      <circle cx="60" cy="36" r="20" fill="none" stroke="#c9a24b" stroke-width="2"/>
      <path d="M48 36 L60 22 L72 36 L60 50 Z" fill="#ebd07f" opacity="0.8"/>
    </svg>`
  };
  return arts[cardId] || arts.default;
}

/**
 * 正式アート（ラスター画像、Issue #5）の対応表と取得関数
 * 画像があるカードは assets/cards/ の WebP を返し、無いカードは従来の SVG にフォールバックする
 */
const CARD_ART_IMAGES = {
  igi: 'assets/cards/igi.svg',
  bocho: 'assets/cards/bocho.svg',
  toron: 'assets/cards/toron.svg',
  kyukai: 'assets/cards/kyukai.svg',
  shosu: 'assets/cards/shosu.svg',
  disclosure: 'assets/cards/disclosure.webp',
  hyogen: 'assets/cards/hyogen.webp',
  shiso: 'assets/cards/shiso.webp',
  kinro: 'assets/cards/kinro.webp',
  seizon: 'assets/cards/seizon.webp',
  byodo: 'assets/cards/byodo.webp',
  gakumon: 'assets/cards/gakumon.webp',
  senkyo: 'assets/cards/senkyo.webp',
  danketsu: 'assets/cards/danketsu.webp',
  kokyo: 'assets/cards/kokyo.webp',
  iken: 'assets/cards/iken.webp',
  keiyaku: 'assets/cards/keiyaku.webp',
  teiko: 'assets/cards/teiko.webp',
  mokuhi: 'assets/cards/mokuhi.webp',
  umaregu: 'assets/cards/umaregu.webp',
  leviathan: 'assets/cards/leviathan.webp'
};

function getCardArt(cardId) {
  const src = CARD_ART_IMAGES[cardId];
  if (src) return `<img src="${src}" alt="" class="card-art-img">`;
  return getCardArtSvg(cardId);
}

function getCardFaction(cardId) {
  if (['keiyaku', 'teiko', 'leviathan'].includes(cardId)) return 'west';
  return 'jp';
}

/**
 * カード拡大プレビューモーダル
 */
function openCardZoom(card) {
  const mount = document.getElementById('zoomCardMount');
  const modal = document.getElementById('zoomModal');
  const faction = getCardFaction(card.id);
  const typeColor =
    card.type === 'UR' ? 'bg-[#c9a24b] text-[#1c1406]' :
    card.type === 'カウンター' ? 'bg-[#9e2a2b] text-white' :
    card.type === '権利' ? 'bg-[#2a5444] text-[#e8f5ef]' :
    'bg-[#38465c] text-[#e8eef7]';

  mount.innerHTML = `
    <div class="hr-card faction-${faction} ${card.type === 'UR' ? 'type-ur' : ''} rounded-2xl p-4 shadow-2xl cursor-pointer">
      <div class="flex items-center justify-between mb-2">
        <span class="px-2 py-0.5 rounded text-xs font-bold ${typeColor}">${card.type}</span>
        <span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#1d232b] border-2 border-[#ebd07f] text-[#ebd07f] text-sm font-bold">${card.cost}</span>
      </div>
      <div class="cb-card-title font-serif-jp font-black text-lg mb-2 ${card.type === 'UR' ? 'text-[#f4d782]' : 'text-[#1b1712]'}">《${card.name}》</div>
      <div class="art-frame ${card.type === 'UR' ? 'ur-frame' : ''} h-36 mb-3">
        ${getCardArt(card.id)}
      </div>
      <p class="text-sm leading-relaxed ${card.type === 'UR' ? 'text-[#f2e7ca]' : 'text-[#2f281f]'}">${card.text}</p>
      <p class="text-xs italic mt-3 pt-2 border-t ${card.type === 'UR' ? 'border-[#c9a24b]/40 text-[#d7be7a]' : 'border-[#b5985b]/40 text-[#665b48]'} leading-snug">
        ${card.flavor}
      </p>
      <div class="text-center text-[10px] mt-3 opacity-70">（クリックで閉じる）</div>
    </div>
  `;
  const p=state.player,o=state.cpu;
  if(p.hand.includes(card)&&state.active==='player'&&!state.busy&&!state.gameOver){
    const ok=canPlayCard('player',card), id=card.id;
    let nextDrawWarning='';
    let msg='世論 '+p.mana+' → '+(p.mana-card.cost);
    if(!ok)msg=card.cost>p.mana?'世論があと'+(card.cost-p.mana)+'必要':id==='kokyo'?'すでに防御中':id==='iken'?'尊厳5以下で発動':p.usedUmaregu?'降臨済み':'尊厳2以下で降臨';
    else if(id==='kokyo')msg+=' ／ 信頼 '+p.trust+' → '+(p.trust-1)+(p.trust===1?'。即敗北します。':'（無効化できれば信頼+1）'+(o.field.some(c=>c.id==='keiyaku')?'。相手に《抵抗権》を渡します。':'')+(p.trust===2?'《情報公開請求》で敗北の危険あり。':''));
    else if(id==='disclosure')msg+=o.shield?' ／ 相手の信頼 '+o.trust+' → '+(o.trust-1):' ／ 1枚引く';
    else if(card.isAttack&&o.shield)msg+=' ／ 防御を解除。カードの効果は無効。';
    else {
      if(id==='leviathan')msg+=' ／ 場から取り除く権利：あなた'+p.field.length+'枚・CPU'+o.field.length+'枚';
      else if(id==='iken')msg+=' ／ CPUの場の権利'+o.field.length+'枚を取り除く';
      else if(id==='umaregu')msg+=' ／ あなたの尊厳 '+p.hp+' → '+JinkenRules.MAX_HP+'（一度限り）';
      // Only the two public boards and the selected card: never simulate the next draw or name a random target.
      if (id==='bocho') msg+=' ／ 権利を場に置く'+(p.hp<o.hp?'・尊厳 '+p.hp+' → '+(p.hp+1):'（尊厳回復なし）');
      if (id==='igi'&&p.shield) msg+=' ／ 自分の防御を消費。信頼は戻らない';
      if (id==='shosu') msg+=' ／ 場の権利は自分'+p.field.length+'：相手'+o.field.length;
      if (id==='kyukai') msg+=(p.field.length?' ／ 《'+p.field[p.field.length-1].name+'》を山札の底へ':' ／ 戻す権利なし')+'・尊厳 '+p.hp+' → '+Math.min(10,p.hp+(p.field.length?2:1));
      if (id==='toron') {
        const mineFail=(!p.deck.length||p.hand.length-1>=JinkenRules.HAND_LIMIT) && p.trust===1;
        msg+=' ／ 自分から順に1枚ずつ引く';
        if(mineFail)msg+='。自分のドローで即敗北。相手は引かない。';
        else if(!o.deck.length||o.hand.length>=8)msg+=' ／ 相手の'+(!o.deck.length?'山札切れ':'抱え込み')+'で信頼 '+o.trust+' → '+(o.trust-1)+(o.trust===1?'。この一手で勝利。':'');
      }
      const fixed=CARD_DB[id].effects?.find(effect=>effect.handler==='dealDamage');
      const base=fixed?.amount ?? (id==='danketsu'?Math.max(1,p.field.length):id==='byodo'?1:id==='igi'?(p.shield?3:1):id==='shosu'?(p.field.length<o.field.length?3:1):0);
      if(base){
        const remaining=Math.max(0,o.hp-Math.max(0,base-(o.silence?1:0)));
        msg+=' ／ CPUの尊厳 '+o.hp+' → '+remaining+(o.silence?'（黙秘で1軽減）':'')+(remaining===0?'。この一手で勝利。':'');
      }
    }
    if(ok&&['gakumon','senkyo','mokuhi','toron',...(!o.shield?['disclosure']:[])].includes(id)){
      let hand=p.hand.length-1,deck=p.deck.length,empty=0,hoard=0;
      for(let i=0;i<(id==='gakumon'?2:1);i++){
        if(!deck)empty++;
        else{deck--;if(hand>=JinkenRules.HAND_LIMIT)hoard++;else hand++;}
      }
      if(id==='senkyo'){
        // 世論+1はドローの後に付く。ドローで信頼が尽きる時は付かない。
        const alive=empty+hoard<p.trust, after=alive?Math.min(JinkenRules.MAX_MANA,p.mana+1):p.mana;
        msg='世論 '+p.mana+' → '+after+(after>p.mana?'（選挙権の効果で+1）':alive?'（上限'+JinkenRules.MAX_MANA+'）':'')+(empty?'':' ／ 1枚引く');
      }
      if(empty)msg+=' ／ 山札不足で信頼 −'+empty;
      if(hoard)msg+=' ／ 抱え込みで信頼 −'+hoard;
      const remainingTrust=p.trust-empty-hoard;
      if(remainingTrust<=0)msg+='。即敗北します。';
      else if(deck===0) nextDrawWarning='山札は残り0枚。このまま次の自分のターンを迎えると、開始時のドローで信頼 −1'+(remainingTrust===1?'（信頼0で敗北）':'')+'。';
      else if(hand>=JinkenRules.HAND_LIMIT) nextDrawWarning='このまま手番を終えると手札が満杯。次のドローで信頼 −1'+(remainingTrust===1?'（信頼0で敗北）':'')+'。';
    }
    if(state.lan) msg=msg.replaceAll('CPU','相手');
    const d=document.createElement('div');d.id='decision';d.textContent=msg;mount.append(d);
    if(nextDrawWarning){
      const warning=document.createElement('p');warning.className='decision-forecast';warning.textContent=nextDrawWarning;d.append(warning);
    }
    if(ok){const b=document.createElement('button');b.id='commit';b.textContent=msg.includes('即敗北')?'敗北を承知で発動':'《'+card.name+'》を発動';if(msg.includes('即敗北'))b.className='danger';
    b.onclick=()=>{if(state.active==='player'&&!state.busy)playCard('player',card.uid)};d.append(b)}
  }
  modal.classList.remove('hidden');
}
