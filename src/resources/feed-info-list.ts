import type { ShelfId } from './interest-profile';

type ValidUrl = `${'http' | 'https'}://${string}.${string}`;

export interface FeedInfo {
  label: string;
  url: ValidUrl;
  /** 置く棚。拍（鮮度の半減期）と取り込み期間が棚で決まる */
  shelf: ShelfId;
  /** ソースの重み。既定は 1。必ず読みたいソースだけ上げる */
  weight: number;
  /** 集約時の件数上限。新しい順ではなくスコア順で残す */
  maxItemsInAggregate?: number;
}

type FeedInput = Omit<FeedInfo, 'weight'> & { weight?: number };

const defineFeed = ({ weight = 1, ...rest }: FeedInput): FeedInfo => ({ ...rest, weight });

/**
 * フィード情報一覧。棚ごとに並べる
 * ラベルが被るとバリデーションエラーになるので別のラベルを設定してください
 */
// prettier-ignore
export const FEED_INFO_LIST: FeedInfo[] = [
  // セキュリティ: 注意喚起（一次情報）と、手口を分析する書き手
  defineFeed({ label: 'JPCERT/CC', url: 'https://www.jpcert.or.jp/rss/jpcert.rdf', shelf: 'security' }),
  defineFeed({ label: 'JPCERT/CC Eyes', url: 'https://blogs.jpcert.or.jp/ja/atom.xml', shelf: 'security' }),
  defineFeed({
    label: 'IPA 重要なセキュリティ情報',
    url: 'https://www.ipa.go.jp/security/alert-rss.rdf',
    shelf: 'security',
  }),
  defineFeed({ label: 'piyolog', url: 'https://piyolog.hatenadiary.jp/feed', shelf: 'security' }),
  defineFeed({ label: 'GMO Flatt Security', url: 'https://blog.flatt.tech/feed', shelf: 'security' }),
  defineFeed({ label: '徳丸浩の日記', url: 'https://blog.tokumaru.org/feeds/posts/default', shelf: 'security' }),
  defineFeed({ label: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/', shelf: 'security' }),
  defineFeed({ label: 'Schneier on Security', url: 'https://www.schneier.com/feed/atom/', shelf: 'security' }),
  defineFeed({
    label: 'Google Project Zero',
    url: 'https://googleprojectzero.blogspot.com/feeds/posts/default',
    shelf: 'security',
  }),
  defineFeed({
    label: 'Google Security Blog',
    url: 'https://security.googleblog.com/feeds/posts/default',
    shelf: 'security',
  }),
  defineFeed({ label: 'PortSwigger Research', url: 'https://portswigger.net/research/rss', shelf: 'security' }),
  defineFeed({ label: 'Trail of Bits', url: 'https://blog.trailofbits.com/feed/', shelf: 'security' }),
  defineFeed({
    label: 'Simon Willison (security)',
    url: 'https://simonwillison.net/tags/security.atom',
    shelf: 'security',
  }),

  // 論文・研究: arXiv をそのまま取ると1日数百本になるので、人か反応で絞られた経路だけ入れる
  defineFeed({
    label: 'arXiv (HN 100pt+)',
    url: 'https://hnrss.org/newest?q=arxiv.org&points=100',
    shelf: 'papers',
    maxItemsInAggregate: 5,
  }),
  defineFeed({
    label: 'Anthropic Research',
    url: 'https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_research.xml',
    shelf: 'papers',
  }),
  defineFeed({ label: 'joisino', url: 'https://joisino.hatenablog.com/feed', shelf: 'papers' }),
  defineFeed({ label: 'AI-SCHOLAR', url: 'https://ai-scholar.tech/feed', shelf: 'papers', maxItemsInAggregate: 5 }),
  defineFeed({ label: 'Import AI', url: 'https://importai.substack.com/feed', shelf: 'papers' }),
  defineFeed({ label: "Lil'Log", url: 'https://lilianweng.github.io/index.xml', shelf: 'papers' }),
  defineFeed({ label: 'Ahead of AI', url: 'https://magazine.sebastianraschka.com/feed', shelf: 'papers' }),
  defineFeed({ label: 'The Gradient', url: 'https://thegradient.pub/rss/', shelf: 'papers' }),
  defineFeed({ label: 'BAIR', url: 'https://bair.berkeley.edu/blog/feed.xml', shelf: 'papers' }),
  defineFeed({
    label: 'Google Research',
    url: 'https://research.google/blog/rss/',
    shelf: 'papers',
    maxItemsInAggregate: 5,
  }),
  defineFeed({
    label: 'Google DeepMind',
    url: 'https://deepmind.google/blog/rss.xml',
    shelf: 'papers',
    maxItemsInAggregate: 5,
  }),
  defineFeed({
    label: 'Alignment Forum',
    url: 'https://www.alignmentforum.org/feed.xml',
    shelf: 'papers',
    maxItemsInAggregate: 5,
  }),

  // 行政・政策: 発表より、意見募集・報告書・検討会の資料を拾いたい
  defineFeed({
    label: 'デジタル庁',
    url: 'https://www.digital.go.jp/rss/news.xml',
    shelf: 'policy',
    weight: 1.3,
    maxItemsInAggregate: 15,
  }),
  defineFeed({ label: 'デジタル庁 note', url: 'https://digital-gov.note.jp/rss', shelf: 'policy', weight: 1.3 }),
  defineFeed({ label: '総務省', url: 'https://www.soumu.go.jp/news.rdf', shelf: 'policy', maxItemsInAggregate: 5 }),
  defineFeed({
    label: '経済産業省',
    url: 'https://www.meti.go.jp/ml_index_release_atom.xml',
    shelf: 'policy',
    maxItemsInAggregate: 5,
  }),
  defineFeed({
    label: 'e-Gov 意見募集',
    url: 'https://public-comment.e-gov.go.jp/rss/pcm_list.xml',
    shelf: 'policy',
    maxItemsInAggregate: 5,
  }),
  defineFeed({
    label: 'RIETI',
    url: 'https://www.rieti.go.jp/jp/rss/index.rdf',
    shelf: 'policy',
    maxItemsInAggregate: 5,
  }),
  defineFeed({ label: 'NISTEP', url: 'https://www.nistep.go.jp/feed', shelf: 'policy' }),
  defineFeed({ label: 'GDS (UK)', url: 'https://gds.blog.gov.uk/feed/', shelf: 'policy' }),

  // 遠い分野: 技術から離れた長文。反応の数では選ばない
  defineFeed({ label: '安宅和人', url: 'https://kaz-ataka.hatenablog.com/feed', shelf: 'far', weight: 1.6 }),
  defineFeed({ label: '遅いインターネット', url: 'https://slowinternet.jp/feed/', shelf: 'far' }),
  defineFeed({ label: '落合陽一', url: 'https://note.com/ochyai/rss', shelf: 'far', maxItemsInAggregate: 3 }),
  defineFeed({ label: 'SYNODOS', url: 'https://synodos.jp/feed/', shelf: 'far', maxItemsInAggregate: 3 }),
  defineFeed({ label: '考える人', url: 'https://kangaeruhito.jp/feed', shelf: 'far', maxItemsInAggregate: 3 }),
  defineFeed({ label: 'academist Journal', url: 'https://academist-cf.com/journal/?feed=rss2', shelf: 'far' }),
  defineFeed({
    label: 'デイリーポータルZ',
    url: 'https://dailyportalz.jp/feed/headline',
    shelf: 'far',
    maxItemsInAggregate: 3,
  }),
  defineFeed({ label: '東京銭湯', url: 'https://www.1010.or.jp/feed/', shelf: 'far', maxItemsInAggregate: 2 }),
  defineFeed({
    label: 'Quanta Magazine',
    url: 'https://www.quantamagazine.org/feed/',
    shelf: 'far',
    maxItemsInAggregate: 5,
  }),
  defineFeed({ label: 'Aeon', url: 'https://aeon.co/feed.rss', shelf: 'far', maxItemsInAggregate: 5 }),
  defineFeed({ label: 'Nautilus', url: 'https://nautil.us/feed/', shelf: 'far', maxItemsInAggregate: 3 }),
  defineFeed({
    label: 'The Marginalian',
    url: 'https://www.themarginalian.org/feed/',
    shelf: 'far',
    maxItemsInAggregate: 3,
  }),
  defineFeed({ label: 'Public Domain Review', url: 'https://publicdomainreview.org/rss.xml', shelf: 'far' }),
  defineFeed({ label: 'Low-tech Magazine', url: 'https://solar.lowtechmagazine.com/posts/index.xml', shelf: 'far' }),
  defineFeed({ label: 'Construction Physics', url: 'https://www.construction-physics.com/feed', shelf: 'far' }),
  defineFeed({ label: 'Works in Progress', url: 'https://www.worksinprogress.news/feed', shelf: 'far' }),
];
