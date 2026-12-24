const siteUrlStem = 'https://higa4yama3.github.io/tech-blog-rss-feed';
const siteUrl = `${siteUrlStem}/`;
const feedsBase = `${siteUrl}feeds/`;

export default {
  // サイト設定
  siteUrl: `${siteUrl}`,
  siteUrlStem: siteUrlStem,
  siteTitle: 'RSS',
  // ひとこと目。トップの一番上と、検索結果・SNS の説明に出る
  // 文節で区切って持つ。狭い画面では、この切れ目でだけ折り返す
  siteTagline: ['あっ、ふだん読まないものを', '読むためのRSSフィード'],
  siteLead: ['セキュリティ、論文、行政、遠い分野。', '毎日、棚ごとに1本ずつ。'],
  siteDescription:
    'あっ、ふだん読まないものを読むためのRSSフィード。セキュリティ、論文、行政、遠い分野を、毎日、棚ごとに1本ずつ。',

  // フィード設定（atom/rss/json は全件を時系列で並べたもの）
  feedTitle: 'RSS',
  feedDescription: 'ふだん読まないものを読むためのRSSフィード。セキュリティ、論文、行政、遠い分野',
  feedLanguage: 'ja',
  feedCopyright: 'higa4yama3/tech-blog-rss-feed',
  feedGenerator: 'higa4yama3/tech-blog-rss-feed',
  feedUrls: {
    atom: `${feedsBase}atom.xml`,
    rss: `${feedsBase}rss.xml`,
    json: `${feedsBase}feed.json`,
    picks: `${feedsBase}picks.atom.xml`,
  },
  // 棚別フィードは `${feedsBaseUrl}shelf-<id>.atom.xml`
  feedsBaseUrl: feedsBase,

  // リンク
  author: 'higa4yama3',
  gitHubUserUrl: 'https://github.com/higa4yama3/',
  gitHubRepositoryUrl: 'https://github.com/higa4yama3/tech-blog-rss-feed/',
  xUserUrl: 'https://x.com/higa4yama3',

  // Google Analytics系
  googleSiteVerification: '',
  globalSiteTagKey: '',

  // サイトの追加方法のリンク
  howToAddSiteLink: '',

  // フィードの取得などに使う UserAgent
  requestUserAgent: 'facebookexternalhit/1.1; higa4yama3/tech-blog-rss-feed',

  // 処理の設定
  feedFetchConcurrency: 50,
  feedOgFetchConcurrency: 20,
  maxFeedDescriptionLength: 200,
  maxFeedContentLength: 500,
  processImageConcurrency: 50,
  eleventyFetchConcurrency: 50,
  fetchedFeedCacheDurationInHours: 1,
  fetchedOgCacheDurationInHours: 24,

  // 棚。定義は src/resources/interest-profile.ts
  shelfMaxItems: 30,
  shelfMaxItemsPerSource: 5,
  // トップの各棚に並べる件数
  shelfPreviewItems: 3,
};
