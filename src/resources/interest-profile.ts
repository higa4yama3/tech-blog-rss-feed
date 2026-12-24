/**
 * 関心プロファイル。「何を読みたい記事とみなすか」の定義
 *
 * 棚（shelf）は記事の拍で分ける。注意喚起は数時間、論文は数週間、政策は数か月で古くなるので、
 * 鮮度の半減期を棚ごとに持つ。棚はソースで決まり、記事ごとのキーワード判定はしない。
 * 並べ替えに、はてブ・HN の反応は使わない。皆が読んだ記事を上げると、反応の付かない論文や行政文書が沈む。
 * 数値はすべて仮置き。出力を見て違和感があればここを直す
 */

export type ShelfId = 'security' | 'papers' | 'policy' | 'far';

export interface ShelfDefinition {
  id: ShelfId;
  label: string;
  /** 棚の説明。トップと棚ページ、フィードの説明に出す。読む人に向けた文で書く */
  note: string;
  /** 古くなる速さをひとことで。購読欄に出す */
  pace: string;
  /** 棚の中での鮮度の半減期（時間）。Infinity は古くならない */
  halfLifeHours: number;
  /** ソースから取り込む期間（時間） */
  aggregateHours: number;
  /** 今日の一本の候補にする期間（時間）。この間に新着がなければ、その日の枠は空ける */
  pickWindowHours: number;
}

export interface SignalPattern {
  label: string;
  pattern: RegExp;
  /** 加点はプラス、減点はマイナス */
  points: number;
  /** 効かせる棚。省くと全棚 */
  shelves?: ShelfId[];
  /** 点数には入れるが、カードの「選んだ理由」には出さない */
  silent?: boolean;
}

const HOURS_PER_DAY = 24;

// 表示順も兼ねる
export const SHELVES: ShelfDefinition[] = [
  {
    id: 'security',
    label: 'セキュリティ',
    note: '注意喚起と、手口を追った記事。半日もすれば古くなるので、今日のうちに',
    pace: '半日で入れ替わる',
    halfLifeHours: 12,
    aggregateHours: 7 * HOURS_PER_DAY,
    pickWindowHours: 36,
  },
  {
    id: 'papers',
    label: '論文・研究',
    note: '新しい論文と、研究者が自分の言葉で書いた解説。2週間は並べておきます',
    pace: '2週間は並べておく',
    halfLifeHours: 14 * HOURS_PER_DAY,
    aggregateHours: 30 * HOURS_PER_DAY,
    pickWindowHours: 72,
  },
  {
    id: 'policy',
    label: '行政・政策',
    note: 'デジタル庁をはじめ、省庁の報告書や意見募集、検討会の資料。1か月は効きます',
    pace: '1か月は効く',
    halfLifeHours: 30 * HOURS_PER_DAY,
    aggregateHours: 30 * HOURS_PER_DAY,
    pickWindowHours: 72,
  },
  {
    id: 'far',
    label: '遠い分野',
    note: '科学、人文、手仕事、インフラ。技術から離れた読みもの。古くならないので、急がずに',
    pace: '急がずに読める',
    halfLifeHours: Number.POSITIVE_INFINITY,
    aggregateHours: 30 * HOURS_PER_DAY,
    pickWindowHours: 7 * HOURS_PER_DAY,
  },
];

export const SHELF_BY_ID = new Map(SHELVES.map((shelf) => [shelf.id, shelf]));

/**
 * 今日の一本を選ぶときの半減期の上限（時間）
 * 棚の半減期のままだと、論文や政策は同じ記事が候補期間じゅう居座る
 */
export const PICK_HALF_LIFE_HOURS = 24;

/**
 * 読む価値の手がかり。タイトルに対して判定する
 * 1記事あたりの加点は SIGNAL_MAX_POINTS で頭打ち
 */
export const SIGNAL_PATTERNS: SignalPattern[] = [
  {
    label: '仕組みを掘る',
    pattern:
      /仕組み|内部|裏側|解剖|深掘り|徹底解説|読み解|from scratch|ゼロから|internals|under the hood|deep dive|how .+ works?|anatomy of/i,
    points: 1,
  },
  {
    // 遠い分野には効かせない。古くならない棚なので、料理や工作の「作ってみた」が1か月上に残る
    label: '作って確かめた',
    pattern: /作ってみた|作った|自作|試してみた|検証してみた|I built|We built|benchmark|ベンチマーク/i,
    points: 1,
    shelves: ['security', 'papers'],
  },
  {
    label: '問い直す',
    pattern: /なぜ.+のか|再考|誤解|rethinking|revisit|reconsider|the case (for|against)|\bmyths?\b/i,
    points: 1,
  },

  // セキュリティ
  {
    label: '悪用を確認',
    pattern: /悪用|exploited in the wild|actively exploited|zero[- ]day|ゼロデイ|\b0-day|緊急/i,
    points: 1.5,
    shelves: ['security'],
  },
  {
    label: '手口の分析',
    pattern:
      /分析|解析|調査|手口|攻撃手法|攻撃キャンペーン|まとめてみた|analysis|analyzing|dissect|reverse engineer|root cause|write-?up|post-?mortem|exploit(ing|ation)\b|bypass/i,
    points: 1.5,
    shelves: ['security'],
  },
  {
    label: 'AI の攻撃面',
    pattern: /prompt injection|プロンプトインジェクション|\bLLMs?\b|\bAI\b|生成AI|\bagents?\b|エージェント/i,
    points: 1,
    shelves: ['security'],
  },

  // 論文・研究
  {
    label: '総説・サーベイ',
    pattern: /survey|サーベイ|総説|overview|a review of|tutorial|\bprimer\b/i,
    points: 1,
    shelves: ['papers'],
  },
  {
    label: '反証・限界',
    pattern:
      /再現|reproduc|replicat|\b(fail|fails|failed|failure|failures)\b|limits? of|limitations?|does(n't| not)|\bcannot\b|can't|negative results?|限界|できない|失敗/i,
    points: 1.5,
    shelves: ['papers'],
  },
  {
    label: '中身を解釈',
    pattern: /interpretab|mechanistic|解釈|\bcircuits?\b|why .+ works?/i,
    points: 1,
    shelves: ['papers'],
  },

  // 行政・政策
  {
    label: '意見募集',
    pattern: /意見募集|意見公募|パブリック・?コメント|consultation|call for (evidence|input)/i,
    points: 1.5,
    shelves: ['policy'],
  },
  {
    label: '報告書・指針',
    pattern:
      /報告書|とりまとめ|取りまとめ|中間整理|ガイドライン|指針|基本方針|白書|ロードマップ|white paper|guidance|\breport\b/i,
    points: 1.5,
    shelves: ['policy'],
  },
  {
    label: '検討の過程',
    pattern: /検討会|ワーキンググループ|\bWG\b|有識者会議|審議会|分科会|議事録|議事要旨|会議資料/,
    points: 1,
    shelves: ['policy'],
  },
  {
    label: '実証・データ',
    pattern: /実証|効果検証|調査結果|統計|オープンデータ|ダッシュボード|EBPM|エビデンス|evaluation|evidence/i,
    points: 1.5,
    shelves: ['policy'],
  },
  {
    // 総務省など件数の多いソースで、件数上限で残す側をこの語で決める。
    // デジタル庁の記事には題に「デジタル庁」があるだけで当たるので、選んだ理由としては出さない
    label: 'デジタル・産業政策',
    silent: true,
    pattern:
      /デジタル|\bAI\b|人工知能|データ|個人情報|プライバシー|サイバー|セキュリティ|マイナンバー|クラウド|情報システム|\bDX\b|ガバメント|スタートアップ|地域|産業政策|イノベーション|\bdigital\b|\bdata\b|service design/i,
    points: 1,
    shelves: ['policy'],
  },
];

export const SIGNAL_MAX_POINTS = 3;

export const SILENT_SIGNAL_LABELS = new Set(SIGNAL_PATTERNS.filter(({ silent }) => silent).map(({ label }) => label));

/** 読む前から中身の予想がつく記事 */
export const DULL_PATTERNS: SignalPattern[] = [
  {
    // 行政の「検討会を開催しました」は資料が付くので、政策の棚では減点しない
    label: 'イベント告知・参加記',
    pattern:
      /参加レポート|参加してきました|参加しました|参加記|登壇しました|登壇します|開催しました|開催します|開催決定|開催レポート|イベントレポート|勉強会|ミートアップ|Meetup|ウェビナー|webinar|セミナー|スポンサー|協賛|ブース出展|speaking engagements/i,
    points: -2,
    shelves: ['security', 'papers', 'far'],
  },
  {
    label: '採用',
    pattern:
      /採用(情報|イベント|試験|案内|説明会)|エンジニア採用|募集中|求人|職員の?募集|We're hiring|is hiring|join our team/i,
    points: -1.5,
  },
  {
    label: '定期配信・有料',
    pattern:
      /ポッドキャスト|Podcast|今週の|ニュースレター|アドベントカレンダー|Advent Calendar|open thread|有料記事|メンバーシップ|会員限定|subscribers? only|for paid subscribers/i,
    points: -1.5,
  },
  {
    // JPCERT/CC の「Weekly Report: 個別の話題」は1件ずつ中身が違うので、ここでは減点しない
    label: '定例の更新',
    pattern: /月例|定例|Patch Tuesday|Critical Patch Update|セキュリティ更新プログラム|Friday Squid Blogging/i,
    points: -1.5,
    shelves: ['security'],
  },
  {
    label: '製品発表',
    pattern:
      /\b(launch(es|ed|ing)?|now available|generally available|pricing|partnership|announc(e|es|ing)|rolling out)\b|提供開始|発売|提携/i,
    points: -1.5,
    shelves: ['papers'],
  },
  {
    label: '人事・式典・調達',
    pattern: /人事異動|人事発令|幹部名簿|表彰|式典|会見|挨拶|あいさつ|視察|表敬|入札|調達情報|公告|叙勲|褒章|傍聴/,
    points: -2,
    shelves: ['policy'],
  },
];
