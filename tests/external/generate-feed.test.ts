import { describe, expect, it } from 'vitest';
import type { EnrichedFeedItem } from '../../src/feed/enriched-feed-item';
import { FeedCrawler } from '../../src/feed/feed-crawler';
import { FeedGenerator } from '../../src/feed/feed-generator';
import { selectPicks, selectShelfItems } from '../../src/feed/feed-item-processor';
import { FEED_INFO_LIST } from '../../src/resources/feed-info-list';
import { SHELVES, type ShelfId } from '../../src/resources/interest-profile';

const FEED_FETCH_CONCURRENCY = 50;
const FEED_OG_FETCH_CONCURRENCY = 20;

const feedCrawler = new FeedCrawler();
const feedGenerator = new FeedGenerator();

describe('フィード生成', async () => {
  it('フィードを正しく生成できるか', async () => {
    // 30個ランダムに取得
    const shuffledFeedInfoList = FEED_INFO_LIST.sort(() => 0.5 - Math.random());
    const feedInfoList = shuffledFeedInfoList.slice(0, 30);

    // フィード取得
    const crawlFeedsResult = await feedCrawler.crawlFeeds(
      feedInfoList,
      FEED_FETCH_CONCURRENCY,
      FEED_OG_FETCH_CONCURRENCY,
    );

    // まとめフィード作成
    const ogObjectMap = new Map([...crawlFeedsResult.feedItemOgObjectMap, ...crawlFeedsResult.feedBlogOgObjectMap]);
    const shelfItems = {} as Record<ShelfId, EnrichedFeedItem[]>;
    for (const shelf of SHELVES) {
      shelfItems[shelf.id] = selectShelfItems(crawlFeedsResult.feedItems, shelf.id);
    }
    const generateFeedsResult = feedGenerator.generateFeedBundle(
      crawlFeedsResult.feedItems,
      ogObjectMap,
      crawlFeedsResult.feedItemHatenaCountMap,
      selectPicks(crawlFeedsResult.feedItems),
      shelfItems,
    );

    // 一つでもimageがあればok
    let isImageFound = false;
    for (const item of generateFeedsResult.aggregatedFeed.items) {
      if (item.image) {
        isImageFound = true;
        break;
      }
    }
    expect(isImageFound).toBeTruthy();
  });
});
