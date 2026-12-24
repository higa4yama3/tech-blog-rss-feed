# tech-blog-rss-feed

An RSS feed for the things I would not otherwise read: security, research papers, public policy, and fields far from tech. One article per shelf, every day.

**Site:** https://higa4yama3.github.io/tech-blog-rss-feed/

![The top page: four picks, one per shelf, and one extra](docs/screenshot.jpg)

## Why

Most aggregators rank by popularity, so an article nobody has bookmarked yet (a new paper, a ministry report) never reaches the top. This feed does not use social signals for ranking at all. Hatena Bookmark counts are shown on the cards, but they do not move anything.

Instead, sources are grouped into four shelves by how fast their articles go stale, and each shelf gives one article a day.

## Shelves

| Shelf | What is on it | Half-life |
|---|---|---|
| Security (`security`) | Advisories and write-ups that trace how an attack worked | 12 hours |
| Papers (`papers`) | New papers, and explainers written by researchers | 14 days |
| Policy (`policy`) | Reports, public comments and committee materials from Japan's Digital Agency and other ministries | 30 days |
| Far afield (`far`) | Science, humanities, craft, infrastructure | never decays |

## Feeds

All paths are relative to `https://higa4yama3.github.io/tech-blog-rss-feed/`.

| Feed | Path | Contents |
|---|---|---|
| Today | `feeds/picks.atom.xml` | One article per shelf, plus one extra from any shelf. A shelf with nothing new stays empty. |
| One shelf | `feeds/shelf-<id>.atom.xml` | Up to 30 articles from that shelf, best first, at most 5 per source |
| Everything | `feeds/atom.xml` | Every article, newest first |

Today and the shelf feeds also come as `.rss.xml` and `.json`. Everything also comes as `feeds/rss.xml` and `feeds/feed.json`.

## How articles are ranked

```
score = source weight × (1 + signals − penalties) × freshness
```

- **Signals and penalties** are regular expressions matched against the title. Most apply to one shelf only: "analysis of an attack" on Security, "negative result" on Papers, "public comment" on Policy. Penalties catch articles whose content is predictable from the title, such as monthly patch notes, product launches and personnel notices.
- **Freshness** halves once per half-life of the shelf.
- **Today** takes the best article published within each shelf's pick window (36 hours, 3 days, 3 days, 7 days). The half-life is capped at 24 hours for this, so the same paper does not stay on top for days.

Every item in the JSON feeds carries `_custom.score`, `_custom.signals` and `_custom.penalties`, so an odd ranking can be traced back to its cause.

## Customizing

### Sources

Edit [`src/resources/feed-info-list.ts`](src/resources/feed-info-list.ts). Every source belongs to exactly one shelf.

```typescript
defineFeed({ label: 'piyolog', url: 'https://piyolog.hatenadiary.jp/feed', shelf: 'security' }),
defineFeed({ label: '総務省', url: 'https://www.soumu.go.jp/news.rdf', shelf: 'policy', maxItemsInAggregate: 5 }),
```

| Option | Meaning |
|---|---|
| `shelf` | Which shelf the source sits on |
| `weight` | Multiplier for the score. Default `1` |
| `maxItemsInAggregate` | Cap for busy sources. The best-scored articles are kept, not the newest |
| `cacheHours` | How long a fetched feed is reused. Default 1 hour. Raise it for rate-limited sources |

### Selection

Edit [`src/resources/interest-profile.ts`](src/resources/interest-profile.ts).

| Name | Meaning |
|---|---|
| `SHELVES` | Label, description, half-life, aggregation window and pick window of each shelf |
| `SIGNAL_PATTERNS` | Title patterns that add points |
| `DULL_PATTERNS` | Title patterns that subtract points |
| `PICK_HALF_LIFE_HOURS` | Upper limit of the half-life used when choosing today's articles |

### Source health

```bash
npm run feed-generate
```

```bash
npm run audit-sources
```

The second command lists sources that failed to fetch, sources with no update in six months, and uncapped sources with more than 20 articles a week. The crawler also logs a warning for any source that was fetched but had no article inside its shelf's window.

## Development

Requires Node.js 24 (see `.tool-versions`).

```bash
npm ci
```

| Command | What it does |
|---|---|
| `npm run feed-generate` | Crawls the sources and writes the feeds to `src/site/feeds` |
| `npm run site-build` | Builds the site into `public/` |
| `npm run site-serve` | Builds and serves the site locally |
| `npm run lint` | Biome, TypeScript and secretlint |
| `npm test` | All tests, including the ones that reach the network |
| `npm run test-internal` | Unit tests only |
| `npm run test-external` | Fetches every source and checks that it returns articles |

## Deployment

[`generate-feed.yml`](.github/workflows/generate-feed.yml) crawls, builds and publishes to the `gh-pages` branch every 3 hours on weekdays, every 4 hours on weekends, and on every push to `main`. Setting `SITE_OFFLINE` to `'true'` in that workflow stops the crawl and publishes a placeholder page.

To run your own copy:

1. Fork this repository.
2. Change the URLs and names in [`src/common/constants.ts`](src/common/constants.ts).
3. In **Settings → Pages**, choose the `gh-pages` branch as the source.

## Credits

Forked from [yamadashy/tech-blog-rss-feed](https://github.com/yamadashy/tech-blog-rss-feed), which aggregates Japanese company tech blogs. The crawler and the site generator come from there. The shelves, the ranking and the Bento-style design were changed here.

## License

[MIT](LICENSE.txt)
