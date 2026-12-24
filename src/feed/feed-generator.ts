import dayjs from 'dayjs';
import { Feed, type FeedOptions } from 'feed';
import constants from '../common/constants.js';
import { SHELF_BY_ID, SHELVES, type ShelfId } from '../resources/interest-profile';
import { textToMd5Hash, textTruncate } from './common-util';
import type { EnrichedFeedItem } from './enriched-feed-item';
import type { FeedItemHatenaCountMap, OgObjectMap } from './feed-crawler';
import type { PickSlot, PickSlotId } from './feed-item-processor';
import { type ItemScore, formatPickReason, scoreItem } from './item-scorer';
import { logger } from './logger';

// 棚を問わない枠の呼び名
const FREE_SLOT_LABEL = 'もう1本';
// 同じ画像・同じ説明文がこの数以上の記事に付いていたら、記事のものではなくサイトの定型とみなす
const BOILERPLATE_MIN_USES = 3;
// カードに出す本文の冒頭として短すぎる長さ
const MIN_SUMMARY_LENGTH = 40;

export interface FeedDistributionSet {
  atom: string;
  rss: string;
  json: string;
}

export interface GenerateFeedOptions {
  id: string;
  link: string;
  title: string;
  description: string;
  feedLinks: {
    atom: string;
    rss: string;
    json: string;
  };
  /** 題の先頭に棚の名前を入れる。RSS リーダーでは棚の区別が見えないため */
  prefixShelf?: boolean;
  /** 説明文の先頭に選んだ理由を入れる。RSS リーダーでは _custom が見えないため */
  prependReason?: boolean;
  /** 今日の枠。記事の URL から引く */
  slotByLink?: Map<string, PickSlotId>;
  /** 3記事以上に使い回されている画像の URL と OG の説明文。サイトの定型 */
  boilerplate?: Boilerplate;
  scoreBySourceAndLink?: Map<string, ItemScore>;
}

export interface FeedDistributions<T> {
  /** 全件を時系列で */
  all: T;
  picks: T;
  shelves: Record<ShelfId, T>;
}

export interface GenerateFeedBundleResult extends FeedDistributions<FeedDistributionSet> {
  /** バリデーション用 */
  aggregatedFeed: Feed;
}

const escapeTextForXml = (text: string) => {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

const escapeAmpersand = (text: string) => {
  return text.replace(/&/g, '&amp;');
};

const formatItemTitle = (feedItem: EnrichedFeedItem, prefixShelf: boolean): string => {
  const prefix = prefixShelf ? `[${SHELF_BY_ID.get(feedItem.shelf)?.label ?? feedItem.shelf}] ` : '';
  return `${prefix}${feedItem.title ?? ''} | ${feedItem.blogTitle}`;
};

interface Boilerplate {
  imageUrls: Set<string>;
  descriptions: Set<string>;
}

const normalizeText = (text: string) => text.replace(/(\n|\t+|\s+)/g, ' ').trim();

const getOgDescription = (feedItem: EnrichedFeedItem, feedItemOgObjectMap: OgObjectMap): string =>
  normalizeText(feedItemOgObjectMap.get(feedItem.link)?.ogDescription ?? '');

/** 2回以上出てきた値のうち、定型とみなす回数に届いたもの */
const collectRepeated = (values: string[]): Set<string> => {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return new Set([...counts].filter(([, count]) => count >= BOILERPLATE_MIN_USES).map(([value]) => value));
};

/**
 * 記事の説明文。OG の説明がサイト共通の定型文（省庁のサイトなど）なら、フィードの本文を使う
 */
const getItemBody = (
  feedItem: EnrichedFeedItem,
  feedItemOgObjectMap: OgObjectMap,
  boilerplate?: Boilerplate,
): string => {
  const snippet = normalizeText(feedItem.summary || feedItem.contentSnippet || '');
  const ogDescription = getOgDescription(feedItem, feedItemOgObjectMap);
  if (ogDescription && !boilerplate?.descriptions.has(ogDescription)) {
    return ogDescription;
  }
  return snippet || ogDescription;
};

/** 題をなぞっただけでなく、記事ごとに違う中身が書かれているか。カードに本文の冒頭を出すかの判断に使う */
const hasDistinctSummary = (body: string, title: string, boilerplate?: Boilerplate): boolean => {
  if (body.length < MIN_SUMMARY_LENGTH || boilerplate?.descriptions.has(body)) {
    return false;
  }
  // 説明が題で始まる場合と、題の途中（「Weekly Report: 」の後ろなど）をなぞっている場合の両方を見る
  const normalizedTitle = normalizeText(title);
  const titleHead = normalizedTitle.slice(0, 20);
  const echoesTitleHead = titleHead.length > 0 && body.includes(titleHead);
  const echoedInTitle = normalizedTitle.includes(body.slice(0, 20));
  return !echoesTitleHead && !echoedInTitle;
};

const withReason = (body: string, maxLength: number, reason?: string): string =>
  textTruncate(reason ? `${reason}\n${body}` : body, maxLength);

// 同じ URL が複数のソースに載ることがあり、ソースで棚と重みが変わるので組で引く
const scoreKey = (feedItem: EnrichedFeedItem) => `${feedItem.sourceLabel}\n${feedItem.link}`;

const distributionFeedLinks = (basename: string) => ({
  atom: `${constants.feedsBaseUrl}${basename}.atom.xml`,
  rss: `${constants.feedsBaseUrl}${basename}.rss.xml`,
  json: `${constants.feedsBaseUrl}${basename}.json`,
});

export class FeedGenerator {
  public generateFeedBundle(
    feedItems: EnrichedFeedItem[],
    feedItemOgObjectMap: OgObjectMap,
    hatenaCountMap: FeedItemHatenaCountMap,
    picks: PickSlot[],
    shelfItems: Record<ShelfId, EnrichedFeedItem[]>,
  ): GenerateFeedBundleResult {
    // 全フィードで同じ時刻を基準に採点し、_custom.score をフィード間で比較できるようにする
    const now = dayjs();
    const scoreBySourceAndLink = new Map<string, ItemScore>();
    for (const item of feedItems) {
      scoreBySourceAndLink.set(scoreKey(item), scoreItem(item, { now }));
    }

    const boilerplate: Boilerplate = {
      imageUrls: collectRepeated(feedItems.map((item) => feedItemOgObjectMap.get(item.link)?.customOgImage?.url ?? '')),
      descriptions: collectRepeated(feedItems.map((item) => getOgDescription(item, feedItemOgObjectMap))),
    };

    const build = (items: EnrichedFeedItem[], basename: string, options: Partial<GenerateFeedOptions>) =>
      this.buildDistribution(items, feedItemOgObjectMap, hatenaCountMap, {
        id: `${constants.siteUrlStem}/feeds/${basename}`,
        link: distributionFeedLinks(basename).atom,
        title: constants.feedTitle,
        description: constants.feedDescription,
        feedLinks: distributionFeedLinks(basename),
        scoreBySourceAndLink,
        boilerplate,
        ...options,
      });

    const allBuilt = this.buildDistribution(feedItems, feedItemOgObjectMap, hatenaCountMap, {
      id: `${constants.siteUrlStem}/`,
      link: constants.siteUrlStem,
      title: constants.feedTitle,
      description: constants.feedDescription,
      feedLinks: constants.feedUrls,
      prefixShelf: true,
      scoreBySourceAndLink,
      boilerplate,
    });

    const shelves = {} as Record<ShelfId, FeedDistributionSet>;
    for (const shelf of SHELVES) {
      shelves[shelf.id] = build(shelfItems[shelf.id] ?? [], `shelf-${shelf.id}`, {
        title: `${constants.feedTitle} (${shelf.label})`,
        description: shelf.note,
        prependReason: true,
      }).distribution;
    }

    return {
      all: allBuilt.distribution,
      picks: build(
        picks.map(({ item }) => item),
        'picks',
        {
          title: `${constants.feedTitle} (今日)`,
          description: '毎日、棚ごとに1本ずつ。新しい記事のなかった棚は空けています',
          prefixShelf: true,
          prependReason: true,
          slotByLink: new Map(picks.map(({ slot, item }) => [item.link, slot])),
        },
      ).distribution,
      shelves,
      aggregatedFeed: allBuilt.feed,
    };
  }

  private buildDistribution(
    feedItems: EnrichedFeedItem[],
    feedItemOgObjectMap: OgObjectMap,
    hatenaCountMap: FeedItemHatenaCountMap,
    options: GenerateFeedOptions,
  ): { distribution: FeedDistributionSet; feed: Feed } {
    const outputFeed = new Feed({
      title: options.title,
      description: options.description,
      language: constants.feedLanguage,
      id: options.id,
      link: options.link,
      feedLinks: options.feedLinks,
      image: `${constants.siteUrlStem}/images/icon.png`,
      favicon: `${constants.siteUrlStem}/images/favicon.ico`,
      copyright: constants.feedCopyright,
      generator: constants.feedGenerator,
      updated: new Date(),
    } as FeedOptions);

    const descriptionLength = constants.maxFeedDescriptionLength;
    const contentLength = constants.maxFeedContentLength;
    const getItemScore = (feedItem: EnrichedFeedItem) =>
      options.scoreBySourceAndLink?.get(scoreKey(feedItem)) ?? scoreItem(feedItem);

    for (const feedItem of feedItems) {
      logger.info('[create-feed-item]', options.title, feedItem.isoDate, feedItem.title);

      const feedItemId = feedItem.guid || feedItem.link;
      const ogObject = feedItemOgObjectMap.get(feedItem.link);
      const ogImage = ogObject?.customOgImage;

      if (ogImage?.alt) {
        ogImage.alt = escapeTextForXml(ogImage.alt);
      }

      if (!feedItem.isoDate) {
        continue;
      }

      const itemScore = getItemScore(feedItem);
      const body = getItemBody(feedItem, feedItemOgObjectMap, options.boilerplate);
      const pickReason = formatPickReason(itemScore);
      const descriptionReason = options.prependReason ? pickReason : undefined;
      const shelfLabel = SHELF_BY_ID.get(feedItem.shelf)?.label ?? feedItem.shelf;
      const slot = options.slotByLink?.get(feedItem.link);
      const categories = [shelfLabel, ...(feedItem.categories || [])].map((category) => ({
        name: escapeTextForXml(category),
      }));

      outputFeed.addItem({
        id: feedItemId,
        guid: feedItemId,
        title: escapeTextForXml(formatItemTitle(feedItem, options.prefixShelf ?? false)),
        description: escapeTextForXml(withReason(body, descriptionLength, descriptionReason)),
        content: escapeTextForXml(withReason(body, contentLength, descriptionReason)),
        link: feedItem.link,
        category: categories,
        author:
          feedItem.creator && typeof feedItem.creator === 'string'
            ? [{ name: escapeTextForXml(feedItem.creator) }]
            : undefined,
        image: ogImage?.url ? ogImage : undefined,
        published: new Date(feedItem.isoDate),
        date: new Date(feedItem.isoDate),
        extensions: [
          {
            name: '_custom',
            objects: {
              hatenaCount: hatenaCountMap.get(feedItem.link) || 0,
              originalTitle: escapeTextForXml(feedItem.title ?? ''),
              blogTitle: escapeTextForXml(feedItem.blogTitle),
              blogLink: feedItem.blogLink,
              blogLinkMd5Hash: textToMd5Hash(feedItem.blogLink),
              favicon: ogObject?.favicon,
              // 省庁や arXiv は全記事が同じロゴなので、棚では絵を出さず本文の冒頭を見せる
              genericImage: !ogImage?.url || (options.boilerplate?.imageUrls.has(ogImage.url) ?? false),
              distinctSummary: hasDistinctSummary(body, feedItem.title ?? '', options.boilerplate),
              pickReason: escapeTextForXml(pickReason),
              shelf: feedItem.shelf,
              shelfLabel,
              // 今日のフィードだけに入る。棚の id か 'free'
              slot,
              slotLabel: slot === 'free' ? FREE_SLOT_LABEL : slot ? SHELF_BY_ID.get(slot)?.label : undefined,
              sourceLabel: escapeTextForXml(feedItem.sourceLabel),
              score: itemScore.score,
              signals: itemScore.signals.map(escapeTextForXml),
              penalties: itemScore.penalties.map(escapeTextForXml),
            },
          },
        ],
      });
    }

    const distribution = {
      atom: escapeAmpersand(outputFeed.atom1()),
      rss: escapeAmpersand(outputFeed.rss2()),
      json: outputFeed.json1(),
    };

    return { distribution, feed: outputFeed };
  }
}
