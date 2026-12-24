##### RSS (Customized)

セキュリティ・論文・行政・遠い分野を、古くなる速さの違う4つの棚で読むRSSフィード。
このリポジトリは [yamadashy/tech-blog-rss-feed](https://github.com/yamadashy/tech-blog-rss-feed) をフォークし、**デザインBento風** に変更させていただいたものです。

##### 並べ方
はてブや Hacker News の反応は並べ替えに使いません。皆が読んだ記事を上げると、反応の付かない論文や行政文書が沈むためです。

- 棚: 記事の拍で分ける。鮮度の半減期はセキュリティ12時間、論文・研究14日、行政・政策30日、遠い分野は古くならない
- 今日（`feeds/picks.atom.xml`）: 点数の上位5本ではなく、棚ごとに1本ずつと、棚を問わない「もう1本」。候補期間に新着のない棚は空ける
- 棚別フィード: `feeds/shelf-<id>.atom.xml`（`security` / `papers` / `policy` / `far`）
- 全件: `feeds/atom.xml`（時系列）

##### サイトのカスタマイズ方法
##### 1. フィードの追加・削除
`src/resources/feed-info-list.ts` を編集します。ソースは必ずどれか1つの棚に置きます。

```typescript
defineFeed({ label: 'piyolog', url: 'https://piyolog.hatenadiary.jp/feed', shelf: 'security' }),
// 件数の多いソースはスコア順で上限まで残す。必ず読みたいソースは weight を上げる
defineFeed({ label: '総務省', url: 'https://www.soumu.go.jp/news.rdf', shelf: 'policy', maxItemsInAggregate: 5 }),
```

##### 2. 記事の選び方を変える
基準は `src/resources/interest-profile.ts` にまとめています。

- 棚（`SHELVES`）: 半減期 `halfLifeHours`、取り込む期間 `aggregateHours`、今日の一本の候補期間 `pickWindowHours`
- 加点（`SIGNAL_PATTERNS`）: 手口の分析、反証・限界、意見募集、報告書・指針など。`shelves` で効かせる棚を限る
- 減点（`DULL_PATTERNS`）: 定例の更新、製品発表、人事・式典・調達など、読む前から中身の予想がつく記事
- `PICK_HALF_LIFE_HOURS`: 今日の一本を選ぶときの半減期の上限。論文や政策の記事が何日も居座らないようにする

各記事の点数と根拠は JSON フィードの `_custom.score` / `signals` / `penalties` に出るので、違和感のある並びはそこから原因を辿れます。

##### 3. ソースの健康診断
`npm run feed-generate` の後に `npm run audit-sources` を実行すると、取得失敗・半年以上更新のないソース・件数上限なしで週20件を超えるソースを一覧します。

##### 初回セットアップ

1. **リポジトリをフォーク**

2. **GitHub Pages有効化**
   - Settings → Pages → Source: `gh-pages` ブランチ

##### ライセンス
MIT
