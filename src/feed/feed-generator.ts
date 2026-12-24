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

const FREE_SLOT_LABEL = '自由枠';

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

const getItemDescription = (
  feedItem: EnrichedFeedItem,
  feedItemOgObjectMap: OgObjectMap,
  maxLength: number,
  reason?: string,
): string => {
  const snippet = (feedItem.summary || feedItem.contentSnippet || '').replace(/(\n|\t+|\s+)/g, ' ');
  const ogDescription = feedItemOgObjectMap.get(feedItem.link)?.ogDescription?.replace(/(\n|\t+|\s+)/g, ' ') ?? '';
  const body = ogDescription || snippet;
  if (reason) {
    return textTruncate(`${reason}\n${body}`, maxLength);
  }
  return textTruncate(body, maxLength);
};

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

    const build = (items: EnrichedFeedItem[], basename: string, options: Partial<GenerateFeedOptions>) =>
      this.buildDistribution(items, feedItemOgObjectMap, hatenaCountMap, {
        id: `${constants.siteUrlStem}/feeds/${basename}`,
        link: distributionFeedLinks(basename).atom,
        title: constants.feedTitle,
        description: constants.feedDescription,
        feedLinks: distributionFeedLinks(basename),
        scoreBySourceAndLink,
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
          description: '棚ごとに1本ずつ。新着のない棚は空ける',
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
        description: escapeTextForXml(
          getItemDescription(feedItem, feedItemOgObjectMap, descriptionLength, descriptionReason),
        ),
        content: escapeTextForXml(getItemDescription(feedItem, feedItemOgObjectMap, contentLength, descriptionReason)),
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
