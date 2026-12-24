// 人権カードバトル — カード定義（CARD_DB）とデッキレシピ（DECK_TEMPLATE）
// Issue #3 で index.html から分割（元の記述順どおり）

/**
 * カード定義（日本国憲法＋西洋法＋UR神格）
 */
const CARD_DB = {
  disclosure:{id:'disclosure',name:'情報公開請求',cost:1,type:'行使',isAttack:false,
  text:'相手の《公共の福祉》を解除し、相手の信頼を1減らす。構えていなければ1枚引く。',
  flavor:'「開示されたのは、紙のサイズだけだった。」'},
  hyogen: {
    id: 'hyogen',
    name: '表現の自由',
    cost: 2,
    type: '行使',
    isAttack: true,
    text: '相手に2ダメージを与える。',
    flavor: '「言いたいことを言える自由には、言われたくないことを聞く忍耐も付いてくる。」'
  },
  shiso: {
    id: 'shiso',
    name: '思想及び良心の自由',
    cost: 1,
    type: '権利',
    text: '自分のターン開始時、尊厳を1回復（上限10）。',
    flavor: '「頭の中で何を思っていようと、それは誰にも裁けない。」'
  },
  kinro: {
    id: 'kinro',
    name: '勤労の権利と義務',
    cost: 1,
    type: '権利',
    text: '毎ターン世論上限+1。ただし3ターンごとに自分に1ダメージ（過労）。',
    flavor: '「権利であるはずなのに、義務の顔だけが大きくなっていた。」'
  },
  seizon: {
    id: 'seizon',
    name: '生存権',
    cost: 4,
    type: '権利',
    text: 'ターン終了時、尊厳が3未満なら3まで回復する。',
    flavor: '「『健康で文化的』の定義をめぐり、今日も誰かが計算機を叩く。」'
  },
  byodo: {
    id: 'byodo',
    name: '法の下の平等',
    cost: 3,
    type: '行使',
    isAttack: true,
    text: '相手の場の《権利》を1枚ランダムに破壊し、相手に1ダメージ。',
    flavor: '「区別は許されても、差別は許されない。」'
  },
  gakumon: {
    id: 'gakumon',
    name: '学問の自由',
    cost: 2,
    type: '行使',
    text: '山札からカードを2枚引く。',
    flavor: '「真理はときに、今すぐ役に立たない顔をしてやってくる。」'
  },
  senkyo: {
    id: 'senkyo',
    name: '選挙権',
    cost: 0,
    type: '行使',
    text: 'カードを1枚引き、現在の世論を+1する。',
    flavor: '「行かなければ、文句のカードはコストが2倍になる。」'
  },
  danketsu: {
    id: 'danketsu',
    name: '団結権・団体交渉権',
    cost: 2,
    type: '行使',
    isAttack: true,
    text: '自分の場の《権利》の数×1ダメージを相手に与える（最低1）。',
    flavor: '「一人では通らない声も、並べば無視できなくなる。」'
  },
  kokyo: {
    id: 'kokyo',
    name: '公共の福祉',
    cost: 1,
    type: 'カウンター',
    text: '次の相手の攻撃系カードを1回無効化。自分の信頼を1消費（0で即敗北）。無効化に成功したら信頼+1（上限3）。',
    flavor: '「最も便利な魔法の言葉。使いすぎると誰かが黙り始める。」'
  },
  iken: {
    id: 'iken',
    name: '違憲立法審査権',
    cost: 4,
    type: '行使',
    isAttack: true,
    text: '尊厳5以下でのみ使用可。相手の場の《権利》を全破壊し、3ダメージ。',
    flavor: '「『それはやりすぎだ』と言える最後のブレーキ。」'
  },
  keiyaku: {
    id: 'keiyaku',
    name: '社会契約',
    cost: 2,
    type: '権利',
    isContract: true,
    text: '毎ターン世論上限+1。相手が《公共の福祉》を使うと破棄され、手札に《抵抗権》を加える。',
    flavor: '「お前を守るために剣を預けたのであって、私を殴るためではない。」'
  },
  teiko: {
    id: 'teiko',
    name: '抵抗権',
    cost: 0,
    type: '行使',
    isAttack: true,
    text: '《社会契約》破棄で入手。相手に3ダメージを与える。',
    flavor: '「契約は破られるためにある。その時、権利は牙を剥く。」'
  },
  mokuhi: {
    id: 'mokuhi',
    name: '黙秘権',
    cost: 0,
    type: '行使',
    text: '次の相手ターンに受けるダメージを1軽減し、カードを1枚引く。',
    flavor: '「言わない自由。ただし場の空気はめちゃくちゃ重くなる。」'
  },
  umaregu: {
    id: 'umaregu',
    name: '生具別尊',
    cost: 0,
    type: 'UR',
    isAttack: false,
    text: '尊厳2以下でのみ降臨（1試合1回）。尊厳を10に回復し、相手に2ダメージ。',
    flavor: '「誰から与えられたものでもない。ただ在るものを数え始めたにすぎぬ。」'
  },
  leviathan: {
    id: 'leviathan',
    name: 'リヴァイアサン',
    cost: 5,
    type: 'UR',
    isAttack: true,
    text: '双方の場の《権利》をすべて破壊し、相手に4ダメージ。',
    flavor: '「殺し合う自由より、怪物に服従する平和を。」'
  }
};

// デッキレシピ（20枚構成・テンポよく回せる 改訂版 仕様）
const DECK_TEMPLATE = [
  'disclosure', 'hyogen', 'hyogen',
  'shiso', 'shiso',
  'kinro',
  'seizon',
  'byodo',
  'gakumon', 'gakumon',
  'senkyo', 'senkyo',
  'danketsu',
  'kokyo', 'kokyo', 'kokyo',
  'iken',
  'keiyaku',
  'mokuhi',
  'umaregu',
  'leviathan'
];
