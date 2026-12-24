import { URL } from 'node:url';
import { PromisePool } from '@supercharge/promise-pool';
import { to } from 'await-to-js';
import { create as flatCacheCreate } from 'flat-cache';
import { default as ogs } from 'open-graph-scraper';
import type { ImageObject, OgObject, OpenGraphScraperOptions } from 'open-graph-scraper/types/lib/types';
import RssParser from 'rss-parser';
import constants from '../common/constants';
import type { FeedInfo } from '../resources/feed-info-list';
import { SHELF_BY_ID, type ShelfId } from '../resources/interest-profile';
import {
  exponentialBackoff,
  fetchHatenaCountMap,
  isValidHttpUrl,
  objectDeepCopy,
  removeInvalidUnicode,
  textToMd5Hash,
  urlRemoveQueryParams,
} from './common-util';
import { type EnrichedFeedItem, enrichFeedItem } from './enriched-feed-item';
import { capItemsPerSourceByScore } from './feed-item-processor';
import { FeedValidator } from './feed-validator';
import { logger } from './logger';

export type CustomOgObject = OgObject & {
  // 画像は一つだけとする
  customOgImage?: ImageObject;
};
export type OgObjectMap = Map<string, CustomOgObject>;
export type FeedItemHatenaCountMap = Map<string, number>;
export type CustomRssParserItem = RssParser.Item & {
  link: string;
  isoDate: string;
  blogTitle: string;
  blogLink: string;
};
export type CustomRssParserFeed = RssParser.Output<CustomRssParserItem> & {
  link: string;
  title: string;
  sourceLabel: string;
  shelf: ShelfId;
};

export interface ClawlFeedsResult {
  feeds: CustomRssParserFeed[];
  feedItems: EnrichedFeedItem[];
  feedItemOgObjectMap: OgObjectMap;
  feedItemHatenaCountMap: FeedItemHatenaCountMap;
  feedBlogOgObjectMap: OgObjectMap;
}

export class FeedCrawler {
  private rssParser;
  private feedValidator;

  constructor() {
    this.rssParser = new RssParser({
      maxRedirects: 5,
      timeout: 1000 * 10,
      headers: {
        'user-agent': constants.requestUserAgent,
      },
    });
    this.feedValidator = new FeedValidator();
  }

  public async crawlFeeds(
    feedInfoList: FeedInfo[],
    feedFetchConcurrency: number,
    feedOgFetchConcurrency: number,
  ): Promise<ClawlFeedsResult> {
    const feeds = await this.fetchFeedsAsync(feedInfoList, feedFetchConcurrency);
    const aggregatedItems = this.aggregateFeeds(feeds, feedInfoList);

    const maxItemsBySource = new Map<string, number>();
    for (const feedInfo of feedInfoList) {
      if (feedInfo.maxItemsInAggregate !== undefined) {
        maxItemsBySource.set(feedInfo.label, feedInfo.maxItemsInAggregate);
      }
    }
    const allFeedItems = capItemsPerSourceByScore(aggregatedItems, maxItemsBySource);

    // はてブ数は並べ替えに使わず、カードに出すだけ。件数上限で残った記事の分だけ取る
    const [errorFetchFeedData, results] = await to(
      Promise.all([
        this.fetchFeedItemOgObjectMap(allFeedItems, feedOgFetchConcurrency),
        this.fetchFeedBlogOgObjectMap(feeds, feedOgFetchConcurrency),
        this.fetchHatenaCountMap(allFeedItems),
      ]),
    );
    if (errorFetchFeedData) {
      throw new Error('フィード関連データの取得に失敗しました', { cause: errorFetchFeedData });
    }

    return {
      feeds: feeds,
      feedItems: allFeedItems,
      feedItemOgObjectMap: results[0],
      feedItemHatenaCountMap: results[2],
      feedBlogOgObjectMap: results[1],
    };
  }

  /**
   * フィード取得 + 取得後の調整
   */
  private async fetchFeedsAsync(feedInfoList: FeedInfo[], concurrency: number): Promise<CustomRssParserFeed[]> {
    FeedCrawler.validateFeedInfoList(feedInfoList);

    const feedInfoListLength = feedInfoList.length;
    let fetchProcessCounter = 1;

    const feeds: CustomRssParserFeed[] = [];
    const feedLinkSet = new Set<string>();

    await PromisePool.for(feedInfoList)
      .withConcurrency(concurrency)
      .process(async (feedInfo) => {
        const [error, feed] = await to(
          exponentialBackoff(async (attemptCount: number) => {
            if (attemptCount > 0) {
              logger.warn(`[fetch-feed] retry ${feedInfo.url}`);
            }

            const feedCacheKey = `feed-${textToMd5Hash(feedInfo.url)}`;
            const feedCache = flatCacheCreate({
              cacheId: feedCacheKey,
              ttl: constants.fetchedFeedCacheDurationInHours * 60 * 60 * 1000,
            });
            const cachedData = feedCache.get<string>(feedCacheKey);
            let feedData: string;

            if (cachedData) {
              logger.trace('[fetch-feed] cache hit', feedInfo.label, feedInfo.url);
              feedData = cachedData;
            } else {
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), 30 * 1000);
              const response = await fetch(feedInfo.url, { signal: controller.signal });
              clearTimeout(timeoutId);
              if (!response.ok) {
                throw new Error(`HTTP Error: ${response.status}`);
              }
              feedData = await response.text();

              // バリデーション
              await this.feedValidator.assertXmlFeed('fetched-feed', feedData);

              feedCache.set(feedCacheKey, feedData);
              feedCache.save();
            }

            return (await this.rssParser.parseString(feedData)) as CustomRssParserFeed;
          }),
        );
        if (error) {
          logger.error(
            '[fetch-feed] error',
            `${fetchProcessCounter++}/${feedInfoListLength}`,
            feedInfo.label,
            feedInfo.url,
          );
          logger.trace(error);
          return;
        }

        const postProcessedFeed = FeedCrawler.postProcessFeed(feedInfo, feed);

        // フィードのリンクの重複チェック。すでにあったらスキップ
        if (feedLinkSet.has(postProcessedFeed.link)) {
          logger.warn('フィードのリンクが重複しているのでスキップしました ', feedInfo.label, postProcessedFeed.link);
          return;
        }
        feedLinkSet.add(postProcessedFeed.link);

        feeds.push(postProcessedFeed);
        logger.info('[fetch-feed] fetched', `${fetchProcessCounter++}/${feedInfoListLength}`, feedInfo.label);
      });

    logger.info('[fetch-feed] finished');

    return feeds;
  }

  /**
   * フィード情報のチェック
   */
  public static validateFeedInfoList(feedInfoList: FeedInfo[]): void {
    const allLabels = feedInfoList.map((feedInfo) => feedInfo.label);
    const allUrls = feedInfoList.map((feedInfo) => feedInfo.url);

    const labelSet = new Set<string>();
    const urlSet = new Set<string>();

    // label の重複チェック
    for (const label of allLabels) {
      if (labelSet.has(label)) {
        throw new Error(`フィードのラベル「${label}」が重複しています`);
      }
      labelSet.add(label);
    }

    // url の重複チェック
    for (const url of allUrls) {
      if (urlSet.has(url)) {
        throw new Error(`フィードのURL「${url}」が重複しています`);
      }
      urlSet.add(url);
    }

    // url の正当性チェック
    for (const url of allUrls) {
      if (!isValidHttpUrl(url)) {
        throw new Error(`フィードのURL「${url}」が正しくありません`);
      }
    }
  }

  /**
   * 取得したフィードの調整
   */
  private static postProcessFeed(feedInfo: FeedInfo, feed: CustomRssParserFeed): CustomRssParserFeed {
    const customFeed = feed as CustomRssParserFeed;
    customFeed.sourceLabel = feedInfo.label;
    customFeed.shelf = feedInfo.shelf;

    // ブログごとの調整
    switch (feedInfo.label) {
      // arXiv の検索 API は題が検索式そのもの、リンクが API の URL になるので、読める名前と一覧ページに替える
      case 'arXiv: AI の攻撃面':
        customFeed.title = 'arXiv（セキュリティ × LLM・エージェント）';
        customFeed.link = 'https://arxiv.org/list/cs.CR/recent';
        break;
      case 'arXiv: 行政とデータ':
        customFeed.title = 'arXiv（社会と計算機 × 行政）';
        customFeed.link = 'https://arxiv.org/list/cs.CY/recent';
        break;
    }

    if (!isValidHttpUrl(customFeed.link)) {
      logger.warn('取得したフィードのURLが正しくありません。 ', feedInfo.label, customFeed.link);
    }

    if (customFeed.items.length === 0) {
      logger.warn('取得したフィードの記事がありません', feedInfo.label);
    }

    // 全ブログの調整
    for (const feedItem of customFeed.items) {
      feedItem.link = feedItem.link || '';

      // 記事URLのクエリパラメーター削除。はてな用
      feedItem.link = urlRemoveQueryParams(feedItem.link);

      // 不正な文字列の削除
      feedItem.title = feedItem.title ? removeInvalidUnicode(feedItem.title) : '';
      feedItem.summary = feedItem.summary ? removeInvalidUnicode(feedItem.summary) : '';
      feedItem.content = feedItem.content ? removeInvalidUnicode(feedItem.content) : '';
      feedItem.contentSnippet = feedItem.contentSnippet ? removeInvalidUnicode(feedItem.contentSnippet) : '';
      feedItem.creator = feedItem.creator ? removeInvalidUnicode(feedItem.creator) : '';
      feedItem.categories = feedItem.categories?.map(removeInvalidUnicode) || [];

      // view用
      feedItem.blogTitle = customFeed.title || '';
      feedItem.blogLink = customFeed.link || '';
    }

    return customFeed;
  }

  private aggregateFeeds(feeds: CustomRssParserFeed[], feedInfoList: FeedInfo[]): EnrichedFeedItem[] {
    const feedInfoByLabel = new Map(feedInfoList.map((info) => [info.label, info]));
    const copiedFeeds: CustomRssParserFeed[] = objectDeepCopy(feeds);
    const currentIsoDate = new Date().toISOString();
    const enrichedItems: EnrichedFeedItem[] = [];

    for (const feed of copiedFeeds) {
      const feedInfo = feedInfoByLabel.get(feed.sourceLabel);
      if (!feedInfo) {
        continue;
      }

      const aggregateHours = SHELF_BY_ID.get(feedInfo.shelf)?.aggregateHours ?? 0;
      const aggregateStartAt = new Date(Date.now() - aggregateHours * 60 * 60 * 1000).toISOString();

      let items = feed.items.filter((feedItem) => feedItem.isoDate && feedItem.isoDate >= aggregateStartAt);

      items = items.filter((feedItem) => {
        if (!feedItem.isoDate) {
          return false;
        }
        if (feedItem.isoDate > currentIsoDate) {
          logger.warn('[aggregate-feed] 記事の公開日時が未来になっています。', feedItem.title, feedItem.link);
          return false;
        }
        return true;
      });

      items.sort((a, b) => b.isoDate.localeCompare(a.isoDate));

      // 取得はできても棚に1件も出ないソースを、ログで見つけられるようにする
      if (items.length === 0 && feed.items.length > 0) {
        const newestIsoDate =
          feed.items
            .map((feedItem) => feedItem.isoDate ?? '')
            .sort()
            .at(-1) || '日付なし';
        logger.warn(
          '[aggregate-feed] 取り込み期間内の記事がありません',
          feedInfo.label,
          `${feed.items.length}件中0件`,
          `最新: ${newestIsoDate}`,
        );
      }

      for (const feedItem of items) {
        enrichedItems.push(enrichFeedItem(feedItem, feedInfo.shelf, feedInfo.label, feedInfo.weight));
      }
    }

    enrichedItems.sort((a, b) => b.isoDate.localeCompare(a.isoDate));

    return enrichedItems;
  }

  private async fetchFeedItemOgObjectMap(feedItems: EnrichedFeedItem[], concurrency: number): Promise<OgObjectMap> {
    const feedItemOgObjectMap: OgObjectMap = new Map();
    const feedItemsLength = feedItems.length;
    let fetchProcessCounter = 1;

    await PromisePool.for(feedItems)
      .withConcurrency(concurrency)
      .process(async (feedItem) => {
        const [error, ogObject] = await to(
          exponentialBackoff((attemptCount: number) => {
            if (attemptCount > 0) {
              logger.warn(`[fetch-feed-item-og] retry ${feedItem.link}`);
            }

            return FeedCrawler.fetchOgObject(feedItem.link);
          }),
        );
        if (error) {
          logger.error(
            '[fetch-feed-item-og] error',
            `${fetchProcessCounter++}/${feedItemsLength}`,
            feedItem.title,
            feedItem.link,
          );
          logger.trace(error);
          return;
        }

        feedItemOgObjectMap.set(feedItem.link, ogObject);
        logger.info('[fetch-feed-item-og] fetched', `${fetchProcessCounter++}/${feedItemsLength}`, feedItem.title);
      });

    logger.info('[fetch-feed-item-og] finished');

    return feedItemOgObjectMap;
  }

  private async fetchFeedBlogOgObjectMap(feeds: CustomRssParserFeed[], concurrency: number): Promise<OgObjectMap> {
    const feedOgObjectMap: OgObjectMap = new Map();
    const feedsLength = feeds.length;
    let fetchProcessCounter = 1;

    await PromisePool.for(feeds)
      .withConcurrency(concurrency)
      .process(async (feed) => {
        const [error, ogObject] = await to(
          exponentialBackoff((attemptCount: number) => {
            if (attemptCount > 0) {
              logger.warn(`[fetch-feed-blog-og] retry ${feed.link}`);
            }

            return FeedCrawler.fetchOgObject(feed.link);
          }),
        );
        if (error) {
          logger.error('[fetch-feed-blog-og] error', `${fetchProcessCounter++}/${feedsLength}`, feed.title, feed.link);
          logger.trace(error);
          return;
        }

        feedOgObjectMap.set(feed.link, ogObject);
        logger.info('[fetch-feed-blog-og] fetched', `${fetchProcessCounter++}/${feedsLength}`, feed.title);
      });

    logger.info('[fetch-feed-blog-og] finished');

    return feedOgObjectMap;
  }

  private static async fetchOgObject(url: string): Promise<CustomOgObject> {
    const ogObjectCacheKey = `og-object-${textToMd5Hash(url)}`;
    const ogObjectCache = flatCacheCreate({
      cacheId: ogObjectCacheKey,
      ttl: constants.fetchedOgCacheDurationInHours * 60 * 60 * 1000,
    });
    const cachedData = ogObjectCache.get<string>(ogObjectCacheKey);
    let ogObject: OgObject;

    if (cachedData) {
      logger.trace('[fetch-og] cache hit', url);
      ogObject = JSON.parse(cachedData);
    } else {
      const options: OpenGraphScraperOptions = {
        url: url,
        timeout: 10 * 1000,
        fetchOptions: {
          headers: {
            'user-agent': constants.requestUserAgent,
          },
        },
      };
      const [error, ogsResponse] = await to<{ result: OgObject }>(ogs(options));
      if (error) {
        return Promise.reject(
          new Error(`OGの取得に失敗しました。 url: ${url}`, {
            cause: error,
          }),
        );
      }

      ogObject = ogsResponse.result;

      ogObjectCache.set(ogObjectCacheKey, JSON.stringify(ogObject));
      ogObjectCache.save();
    }

    const ogImages = ogObject?.ogImage;

    const validOgImages: ImageObject[] = [];

    // データの調整しつつ、利用可能なものを取得
    if (ogImages !== undefined) {
      for (const ogImage of ogImages) {
        const ogImageUrl = ogImage.url;

        // 画像がないものはスキップ
        if (ogImageUrl == null || ogImageUrl.trim() === '') {
          continue;
        }

        // 一部URLがおかしいものの対応
        if (ogImageUrl?.startsWith('https://tech.fusic.co.jphttps')) {
          ogImage.url = ogImageUrl.substring('https://tech.fusic.co.jp'.length);
        }

        // http から始まってなければ調整
        if (ogImageUrl && !ogImageUrl.startsWith('http')) {
          ogImage.url = new URL(ogImageUrl, url).toString();
        }

        validOgImages.push(ogImage);
      }
    }

    // 画像は一つとして扱いたいのでカスタム
    const customOgObject: CustomOgObject = ogObject;
    customOgObject.customOgImage = validOgImages[0] || null;

    // faviconはフルURLにする
    if (customOgObject.favicon && !customOgObject.favicon.startsWith('http')) {
      customOgObject.favicon = new URL(customOgObject.favicon, url).toString();
    }

    return customOgObject;
  }

  private async fetchHatenaCountMap(feedItems: EnrichedFeedItem[]): Promise<FeedItemHatenaCountMap> {
    const feedItemHatenaCountMap = new Map<string, number>();
    const feedItemUrlsChunks: string[][] = [];
    let feedItemCounter = 0;

    for (const feedItem of feedItems) {
      // API的に50個まで
      const chunkIndex = Math.floor(feedItemCounter / 50);

      if (!feedItemUrlsChunks[chunkIndex]) {
        feedItemUrlsChunks[chunkIndex] = [];
      }

      feedItemUrlsChunks[chunkIndex].push(feedItem.link);

      feedItemCounter++;
    }

    for (const feedItemUrls of feedItemUrlsChunks) {
      const [error, hatenaCountMap] = await to(fetchHatenaCountMap(feedItemUrls));

      if (error) {
        // 件数が取れなくてもフィードは出せるので、0件扱いで続ける
        logger.warn('[hatena-count] Fail to get hatena bookmark count', error.message);
        continue;
      }

      for (const feedItemUrl in hatenaCountMap) {
        feedItemHatenaCountMap.set(feedItemUrl, hatenaCountMap[feedItemUrl]);
      }
    }

    logger.info('[fetch-feed-item-hatena-count] fetched', feedItemHatenaCountMap);

    return feedItemHatenaCountMap;
  }
}
