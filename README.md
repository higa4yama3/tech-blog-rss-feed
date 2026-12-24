<p align="center">
  <a href="https://higa4yama3.github.io/tech-blog-rss-feed/"><img src="docs/header.svg" alt="tech-blog-rss-feed: for the things I would not otherwise read. One article per shelf, every day." width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/higa4yama3/tech-blog-rss-feed/actions/workflows/generate-feed.yml"><img src="https://github.com/higa4yama3/tech-blog-rss-feed/actions/workflows/generate-feed.yml/badge.svg?branch=main" alt="Generate feeds and site"></a>
  <a href="https://github.com/higa4yama3/tech-blog-rss-feed/actions/workflows/ci.yml"><img src="https://github.com/higa4yama3/tech-blog-rss-feed/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

<p align="center">
  <b><a href="https://higa4yama3.github.io/tech-blog-rss-feed/">Open the site</a></b> ·
  <a href="#subscribe">Subscribe</a> ·
  <a href="#how-it-picks">How it picks</a> ·
  <a href="#make-your-own">Make your own</a>
</p>

**A small daily reading list, picked automatically from sources I would otherwise miss.** It collects articles from security teams, researchers, government agencies and essayists, then picks one a day from each of four shelves.

Most aggregators show what is already popular, so a new paper or a ministry report that nobody has shared yet never reaches the top. This one does not look at popularity when it picks.

The site is in Japanese. The articles are a mix of English and Japanese.

## Subscribe

Copy one of these links into any feed reader, such as Feedly or Inoreader. No account is needed here.

Not sure? Start with **Today**.

| Feed | What you get | Links |
|---|---|---|
| **Today** | One article per shelf, plus one extra | [Atom](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/picks.atom.xml)&nbsp;·&nbsp;[RSS](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/picks.rss.xml)&nbsp;·&nbsp;[JSON](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/picks.json) |
| **Security** | Warnings, and write-ups of how attacks worked | [Atom](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-security.atom.xml)&nbsp;·&nbsp;[RSS](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-security.rss.xml)&nbsp;·&nbsp;[JSON](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-security.json) |
| **Papers** | New research, and explainers by researchers | [Atom](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-papers.atom.xml)&nbsp;·&nbsp;[RSS](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-papers.rss.xml)&nbsp;·&nbsp;[JSON](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-papers.json) |
| **Policy** | Reports and consultations, mostly from the Japanese government | [Atom](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-policy.atom.xml)&nbsp;·&nbsp;[RSS](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-policy.rss.xml)&nbsp;·&nbsp;[JSON](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-policy.json) |
| **Far afield** | Science, humanities, craft, infrastructure | [Atom](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-far.atom.xml)&nbsp;·&nbsp;[RSS](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-far.rss.xml)&nbsp;·&nbsp;[JSON](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/shelf-far.json) |
| **Everything** | Every article, newest first | [Atom](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/atom.xml)&nbsp;·&nbsp;[RSS](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/rss.xml)&nbsp;·&nbsp;[JSON](https://higa4yama3.github.io/tech-blog-rss-feed/feeds/feed.json) |

If a shelf has nothing new, Today leaves it empty instead of filling it with something old.

## How it picks

Every article gets a score, and the best one on each shelf wins the day.

```
score = source weight × (1 + signals − penalties) × freshness
```

- **Source weight:** how much I trust the source to be worth reading.
- **Signals** raise the score when the title suggests substance, such as an attack analysis or a negative result.
- **Penalties** lower it when the title already tells you everything, such as a product launch or a personnel notice.
- **Freshness** fades at a different speed on each shelf:

<p align="center">
  <img src="docs/freshness.svg" alt="Freshness over the first 30 days. Security fades within days, papers over weeks, policy over months, and far afield never fades." width="100%">
</p>

To see why something was picked, look at `_custom` in the JSON feeds. It lists the score and every signal and penalty that matched.

## Make your own

1. Fork this repository, then enable workflows in the **Actions** tab.
2. Put your own URLs and names in [`constants.ts`](src/common/constants.ts).
3. Choose what to read. The options are explained in the files themselves.
   - [`feed-info-list.ts`](src/resources/feed-info-list.ts): the sources, and which shelf each one sits on
   - [`interest-profile.ts`](src/resources/interest-profile.ts): the shelves, how fast they fade, and the signals and penalties
4. Push to `main`. GitHub Actions builds the site and publishes it to the `gh-pages` branch.
5. In **Settings → Pages**, choose `gh-pages` as the source.

After that it updates itself on the schedule in [`generate-feed.yml`](.github/workflows/generate-feed.yml).

### Try it locally

You need the Node.js version in [`.tool-versions`](.tool-versions).

```bash
npm ci
npm run feed-generate
npm run site-serve
```

Before you push, run `npm run lint` and `npm run test-internal`. To find sources that have died or gone quiet, run `npm run audit-sources`. The other commands are in [`package.json`](package.json).

## Credits

Built on [yamadashy/tech-blog-rss-feed](https://github.com/yamadashy/tech-blog-rss-feed), which collects Japanese company tech blogs. The crawler and site generator come from there. The shelves, the scoring and the design are new.

## License

[MIT](LICENSE.txt)
