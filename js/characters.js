// 人権カードバトル — CPU の対戦相手の定義（Issue #8）
// 個性はここのデータだけで持つ。ルールと数値は全員同じで、js/cpu.js の判断の偏りだけが違う。
// policy: guardHp … この尊厳以下で《公共の福祉》を使う（0は不使用） / guardMinTrust … 使用に必要な信頼
//         guardIntoContract … 相手の《社会契約》があっても使う / deckReserve … ドロー後に山札へ残す枚数
//         holdIntoShield … 防御中の相手に大技を温存する / scores … js/cpu.js の点数表への上書き
// セリフは1場面1文、25字以内。乱数は使わない。

const CPU_CHARACTERS = {
  standard: {
    id: 'standard',
    name: 'ミンナ',
    title: '総合窓口（標準）',
    creed: 'ご用件を、公平に承ります。',
    style: '偏りのない打ち方。比較の基準。',
    portrait: 'assets/characters/standard.webp',
    alt: 'メイド服のアンドロイド、ミンナ',
    lines: {
      start: '本日の対戦を受け付けました。',
      guard: '恐れ入ります、規則ですので。',
      signature: '特別なお手続きを始めます。',
      pinch: '修理の予約をお願いします……',
      win: 'またのお越しをお待ちします。',
      lose: 'ご意見、確かに承りました。'
    },
    signatureCards: ['umaregu', 'leviathan'],
    policy: { guardHp: 3, guardMinTrust: 3, guardIntoContract: false, deckReserve: 8, holdIntoShield: true, scores: {} }
  },
  control: {
    id: 'control',
    name: '鷹司レイカ',
    title: '統制主義者',
    creed: '秩序のためなら、信頼など安いものです。',
    style: '早くから《公共の福祉》で守る。信頼が減りやすい。',
    portrait: 'assets/characters/control.webp',
    alt: '軍装風の礼装と制帽の女性、鷹司レイカ',
    lines: {
      start: '秩序の前に、整列なさい。',
      guard: '公共の福祉のためです。',
      signature: '力こそが平和を保つのです。',
      pinch: 'まだ統制は失われていません。',
      win: 'これが秩序というものです。',
      lose: '信頼を、安く見すぎましたか。'
    },
    signatureCards: ['leviathan'],
    policy: { guardHp: 10, guardMinTrust: 2, guardIntoContract: true, deckReserve: 8, holdIntoShield: true, scores: { kokyo: 98 } }
  },
  bureau: {
    id: 'bureau',
    name: '文月ツヅル',
    title: '官僚主義者',
    creed: 'まず制度を整えましょう。話はそれからです。',
    style: '権利を先に並べ、引き続ける。山札が尽きやすい。',
    portrait: 'assets/characters/bureau.webp',
    alt: '三つ揃いのスーツと眼鏡の男性、文月ツヅル',
    lines: {
      start: 'では、書類の確認から。',
      guard: '前例に従い、却下します。',
      signature: '制度がまた一つ整いました。',
      pinch: '想定外です。前例がない……',
      win: '手続きは滞りなく完了です。',
      lose: '差し戻し、ですか。'
    },
    signatureCards: ['seizon', 'keiyaku', 'gakumon'],
    policy: {
      guardHp: 3, guardMinTrust: 3, guardIntoContract: false, deckReserve: 4, holdIntoShield: true,
      scores: { seizon: 94, keiyaku: 93, shiso: 92, kinro: 91, gakumon: 89, teiko: 70, danketsu: 50 }
    }
  },
  populist: {
    id: 'populist',
    name: '天乃ヒカリ',
    title: '大衆迎合者',
    creed: 'みんなの声が、わたしの答え！',
    style: '世論を集めてすぐ攻撃。息切れが早く、守りは薄い。',
    portrait: 'assets/characters/populist.webp',
    alt: 'ステージ衣装でマイクを持つ女性、天乃ヒカリ',
    lines: {
      start: 'みんな、応援よろしくね！',
      guard: 'みんなのために守るよ！',
      signature: 'この声援、聞こえるでしょ？',
      pinch: 'まだアンコールには早いよ！',
      win: 'みんなの勝利だよ！',
      lose: '次はもっと声を集めるから！'
    },
    signatureCards: ['senkyo', 'hyogen'],
    policy: {
      guardHp: 2, guardMinTrust: 3, guardIntoContract: false, deckReserve: 3, holdIntoShield: true,
      scores: { senkyo: 99, kinro: 97, keiyaku: 96, mokuhi: 92, hyogen: 91, byodo: 86, gakumon: 84, shiso: 50, seizon: 20 }
    }
  },
  liberal: {
    id: 'liberal',
    name: '風間ジン',
    title: '自由放任者',
    creed: '止める理由がないなら、進むだけさ。',
    style: '権利より攻撃。《公共の福祉》は使わない。',
    portrait: 'assets/characters/liberal.webp',
    alt: '開襟シャツに上着をなびかせる男性、風間ジン',
    lines: {
      start: 'ルールは少ないほうがいい。',
      signature: '遠慮なく行かせてもらう。',
      pinch: 'これも自己責任ってやつか。',
      win: '自由ってのは気持ちいいね。',
      lose: '負けるのも自由のうちさ。'
    },
    signatureCards: ['hyogen', 'danketsu', 'leviathan'],
    policy: {
      guardHp: 0, guardMinTrust: 3, guardIntoContract: false, deckReserve: 8, holdIntoShield: false,
      scores: { leviathan: 96, hyogen: 94, byodo: 93, danketsu: 92, keiyaku: 54, kinro: 52, shiso: 50, seizon: 20 }
    }
  }
};

function getCpuCharacter(id) {
  return Object.hasOwn(CPU_CHARACTERS, id) ? CPU_CHARACTERS[id] : CPU_CHARACTERS.standard;
}

function pickRandomCpuId() {
  const ids = Object.keys(CPU_CHARACTERS);
  return ids[Math.floor(Math.random() * ids.length)];
}
