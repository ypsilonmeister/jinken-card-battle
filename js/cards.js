// 人権カードバトル — カード定義（CARD_DB）とデッキレシピ（DECK_TEMPLATE）
// Issue #3 で index.html から分割（元の記述順どおり）
// Issue #30 で共通エンジン（card-battle-engine）用の純データ属性（afterPlay / playCondition / effects）を併記

/**
 * カード定義（日本国憲法＋西洋法＋UR神格）
 */
const CARD_DB = {
  bocho: {
    id:'bocho', name:'傍聴の自由', cost:1, type:'権利', isAttack:false,
    text:'場に残る。出した時に自分の尊厳が相手より低ければ1回復。', flavor:'「補助椅子を一脚、議事堂のいちばん後ろに足した。」',
    afterPlay:'field', effects:[{op:'custom', handler:'bocho'}]
  },
  igi: {
    id:'igi', name:'異議申立て', cost:2, type:'行使', isAttack:true,
    text:'相手に1ダメージ。自分が防御中なら、防御を手放して3ダメージにする。信頼は戻らない。', flavor:'「盾を下ろす。発言のために、片手を空けた。」',
    afterPlay:'discard', effects:[{op:'custom', handler:'igi'}]
  },
  shosu: {
    id:'shosu', name:'少数意見書', cost:2, type:'行使', isAttack:true,
    text:'相手に1ダメージ。自分の場の権利が相手より少なければ3ダメージ。', flavor:'「採用されなかった一行にだけ、赤い付箋が貼ってある。」',
    afterPlay:'discard', effects:[{op:'custom', handler:'shosu'}]
  },
  kyukai: {
    id:'kyukai', name:'休会動議', cost:1, type:'行使', isAttack:false,
    text:'自分の場で最後に出した権利を山札の底に戻し、尊厳を2回復。場が空なら1回復。', flavor:'「議長が閉じたのは、議論ではなく今日の議事録だ。」',
    afterPlay:'discard', effects:[{op:'custom', handler:'kyukai'}]
  },
  toron: {
    id:'toron', name:'公開討論', cost:2, type:'行使', isAttack:false,
    text:'自分、相手の順に1枚ずつ引く。自分の信頼が尽きればそこで終了。抱え込み・山札切れの罰則も適用。', flavor:'「発言の機会は平等です。手札の空きまでは保証しません。」',
    afterPlay:'discard', effects:[{op:'custom', handler:'toron'}]
  },
  disclosure: {
    id: 'disclosure',
    name: '情報公開請求',
    cost: 1,
    type: '行使',
    isAttack: false,
    text: '相手の《公共の福祉》を解除し、相手の信頼を1減らす。構えていなければ1枚引く。',
    flavor: '「開示されたのは、紙のサイズだけだった。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'disclosure' }]
  },
  hyogen: {
    id: 'hyogen',
    name: '表現の自由',
    cost: 2,
    type: '行使',
    isAttack: true,
    text: '相手に2ダメージを与える。',
    flavor: '「言いたいことを言える自由には、言われたくないことを聞く忍耐も付いてくる。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'dealDamage', amount: 2, label: '《表現の自由》' }]
  },
  shiso: {
    id: 'shiso',
    name: '思想及び良心の自由',
    cost: 1,
    type: '権利',
    text: '自分のターン開始時、尊厳を1回復（上限10）。',
    flavor: '「頭の中で何を思っていようと、それは誰にも裁けない。」',
    afterPlay: 'field',
    effects: []
  },
  kinro: {
    id: 'kinro',
    name: '勤労の権利と義務',
    cost: 1,
    type: '権利',
    text: '毎ターン世論上限+1。ただし3ターンごとに自分に1ダメージ（過労）。',
    flavor: '「権利であるはずなのに、義務の顔だけが大きくなっていた。」',
    afterPlay: 'field',
    effects: []
  },
  seizon: {
    id: 'seizon',
    name: '生存権',
    cost: 4,
    type: '権利',
    text: 'ターン終了時、尊厳が3未満なら3まで回復する。',
    flavor: '「『健康で文化的』の定義をめぐり、今日も誰かが計算機を叩く。」',
    afterPlay: 'field',
    effects: []
  },
  byodo: {
    id: 'byodo',
    name: '法の下の平等',
    cost: 3,
    type: '行使',
    isAttack: true,
    text: '相手の場の《権利》を1枚ランダムに破壊し、相手に1ダメージ。',
    flavor: '「区別は許されても、差別は許されない。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'byodo' }]
  },
  gakumon: {
    id: 'gakumon',
    name: '学問の自由',
    cost: 2,
    type: '行使',
    text: '山札からカードを2枚引く。',
    flavor: '「真理はときに、今すぐ役に立たない顔をしてやってくる。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'gakumon' }]
  },
  senkyo: {
    id: 'senkyo',
    name: '選挙権',
    cost: 0,
    type: '行使',
    text: 'カードを1枚引き、現在の世論を+1する。',
    flavor: '「行かなければ、文句のカードはコストが2倍になる。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'senkyo' }]
  },
  danketsu: {
    id: 'danketsu',
    name: '団結権・団体交渉権',
    cost: 2,
    type: '行使',
    isAttack: true,
    text: '自分の場の《権利》の数×1ダメージを相手に与える（最低1）。',
    flavor: '「一人では通らない声も、並べば無視できなくなる。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'danketsu' }]
  },
  kokyo: {
    id: 'kokyo',
    name: '公共の福祉',
    cost: 1,
    type: 'カウンター',
    text: '次の相手の攻撃系カードを1回無効化。自分の信頼を1消費（0で即敗北）。無効化に成功したら信頼+1（上限3）。',
    flavor: '「最も便利な魔法の言葉。使いすぎると誰かが黙り始める。」',
    playCondition: { target: 'self', resource: 'shield', op: '==', value: 0 },
    afterPlay: 'discard',
    effects: [
      { op: 'custom', handler: 'kokyoGuard' },
      { op: 'custom', handler: 'contractBreak' }
    ]
  },
  iken: {
    id: 'iken',
    name: '違憲立法審査権',
    cost: 4,
    type: '行使',
    isAttack: true,
    text: '尊厳5以下でのみ使用可。相手の場の《権利》を全破壊し、3ダメージ。',
    flavor: '「『それはやりすぎだ』と言える最後のブレーキ。」',
    playCondition: { target: 'self', resource: 'hp', op: '<=', value: 5 },
    afterPlay: 'discard',
    effects: [
      { op: 'custom', handler: 'destroyField', target: 'opponent', label: '《違憲立法審査権》' },
      { op: 'custom', handler: 'dealDamage', amount: 3, label: '《違憲立法審査権》' }
    ]
  },
  keiyaku: {
    id: 'keiyaku',
    name: '社会契約',
    cost: 2,
    type: '権利',
    isContract: true,
    text: '毎ターン世論上限+1。相手が《公共の福祉》を使うと、この札は捨て札になり、持ち主の手札に《抵抗権》が入る。',
    flavor: '「お前を守るために剣を預けたのであって、私を殴るためではない。」',
    afterPlay: 'field',
    effects: []
  },
  teiko: {
    id: 'teiko',
    name: '抵抗権',
    cost: 0,
    type: '行使',
    isAttack: true,
    text: '《社会契約》破棄で入手。相手に3ダメージを与える。',
    flavor: '「契約は破られるためにある。その時、権利は牙を剥く。」',
    afterPlay: 'discard',
    effects: [{ op: 'custom', handler: 'dealDamage', amount: 3, label: '《抵抗権》' }]
  },
  mokuhi: {
    id: 'mokuhi',
    name: '黙秘権',
    cost: 0,
    type: '行使',
    text: '次の相手ターンに受けるダメージを1軽減し、カードを1枚引く。',
    flavor: '「言わない自由。ただし場の空気はめちゃくちゃ重くなる。」',
    afterPlay: 'discard',
    effects: [
      { op: 'state.add', state: 'silence', target: 'self' },
      { op: 'custom', handler: 'mokuhiDraw' }
    ]
  },
  umaregu: {
    id: 'umaregu',
    name: '生具別尊',
    cost: 0,
    type: 'UR',
    isAttack: false,
    text: '尊厳2以下でのみ降臨（1試合1回）。尊厳を10に回復し、相手に2ダメージ。',
    flavor: '「誰から与えられたものでもない。ただ在るものを数え始めたにすぎぬ。」',
    playCondition: [
      { target: 'self', resource: 'hp', op: '<=', value: 2 },
      { target: 'self', resource: 'usedUmaregu', op: '==', value: 0 }
    ],
    afterPlay: 'discard',
    effects: [
      { op: 'custom', handler: 'umareguHeal' },
      { op: 'custom', handler: 'dealDamage', amount: 2, label: '《生具別尊》' }
    ]
  },
  leviathan: {
    id: 'leviathan',
    name: 'リヴァイアサン',
    cost: 5,
    type: 'UR',
    isAttack: true,
    text: '双方の場の《権利》をすべて破壊し、相手に4ダメージ。',
    flavor: '「殺し合う自由より、怪物に服従する平和を。」',
    afterPlay: 'discard',
    effects: [
      { op: 'custom', handler: 'destroyField', target: 'allPlayers', label: '《リヴァイアサン》' },
      { op: 'custom', handler: 'dealDamage', amount: 4, label: '《リヴァイアサン》' }
    ]
  }
};

// デッキレシピ（23枚構成・テンポよく回せる 改訂版 仕様）
const DECK_TEMPLATE = [
  'disclosure', 'hyogen',
  'shiso', 'bocho',
  'kinro',
  'seizon',
  'byodo',
  'gakumon', 'toron',
  'senkyo', 'senkyo',
  'danketsu',
  'kokyo', 'kokyo', 'kokyo',
  'iken',
  'keiyaku',
  'mokuhi',
  'umaregu',
  'leviathan', 'igi', 'shosu', 'kyukai'
];
