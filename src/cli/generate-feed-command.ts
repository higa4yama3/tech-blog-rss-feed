import * as path from 'node:path';
import * as url from 'node:url';
import constants from '../common/constants';
import type { EnrichedFeedItem } from '../feed/enriched-feed-item';
import { FeedCrawler } from '../feed/feed-crawler';
import { FeedGenerator } from '../feed/feed-generator';
import { selectPicks, selectShelfItems } from '../feed/feed-item-processor';
import { FeedStorer } from '../feed/feed-storer';
import { FeedValidator } from '../feed/feed-validator';
import { logger } from '../feed/logger';
import { FEED_INFO_LIST } from '../resources/feed-info-list';
import { SHELVES, type ShelfId } from '../resources/interest-profile';

const dirName = url.fileURLToPath(new URL('.', import.meta.url));

const STORE_FEEDS_DIR_PATH = path.join(dirName, '../site/feeds');
const STORE_BLOG_FEEDS_DIR_PATH = path.join(dirName, '../site/blog-feeds');

const feedCrawler = new FeedCrawler();
const feedGenerator = new FeedGenerator();
const feedValidator = new FeedValidator();
const feedStorer = new FeedStorer();

(async () => {
  const crawlFeedsResult = await feedCrawler.crawlFeeds(
    FEED_INFO_LIST,
    constants.feedFetchConcurrency,
    constants.feedOgFetchConcurrency,
  );

  const allItems = crawlFeedsResult.feedItems;
  const hatenaCountMap = crawlFeedsResult.feedItemHatenaCountMap;

  const picks = selectPicks(allItems);
  const shelfItems = {} as Record<ShelfId, EnrichedFeedItem[]>;
  for (const shelf of SHELVES) {
    shelfItems[shelf.id] = selectShelfItems(allItems, shelf.id);
  }

  const ogObjectMap = new Map([...crawlFeedsResult.feedItemOgObjectMap, ...crawlFeedsResult.feedBlogOgObjectMap]);

  const bundle = feedGenerator.generateFeedBundle(allItems, ogObjectMap, hatenaCountMap, picks, shelfItems);

  try {
    await feedStorer.storeFeeds(
      bundle,
      STORE_FEEDS_DIR_PATH,
      crawlFeedsResult.feeds,
      ogObjectMap,
      hatenaCountMap,
      STORE_BLOG_FEEDS_DIR_PATH,
    );
  } catch (e) {
    const error = new Error('Failed to store feeds', { cause: e });
    console.error(error);
    throw error;
  }

  try {
    logger.info('フィードのバリデーション開始');

    await feedValidator.assertFeed(bundle.aggregatedFeed);
    await feedValidator.assertXmlFeed('atom', bundle.all.atom);
    await feedValidator.assertXmlFeed('rss', bundle.all.rss);
    await feedValidator.assertXmlFeed('picks', bundle.picks.atom);
    for (const shelf of SHELVES) {
      await feedValidator.assertXmlFeed(`shelf-${shelf.id}`, bundle.shelves[shelf.id].atom);
    }

    logger.info('フィードのバリデーション完了');
  } catch (e) {
    const error = new Error('Failed to validate feed', { cause: e });
    console.error(error);
    throw error;
  }
})();
