import RssParser from 'rss-parser';
// フィード取得テスト
import { describe, expect, it } from 'vitest';
import { exponentialBackoff } from '../../src/feed/common-util';
import { fetchFeedXml } from '../../src/feed/feed-fetcher';
import { FEED_INFO_LIST, type FeedInfo } from '../../src/resources/feed-info-list';

const TEST_TIMEOUT_MS = 90 * 1000;
const FETCH_RETRIES = 3;

const rssParser = new RssParser();

describe('フィードが取得可能', () => {
  FEED_INFO_LIST.map((feedInfo: FeedInfo) => {
    const testTitle = `${feedInfo.label} / ${feedInfo.url}`;
    it.concurrent(
      testTitle,
      async () => {
        // クローラと同じ関数で取る。取り方が違うと、クローラで取れるソースがここでだけ落ちる
        const feedData = await exponentialBackoff(async () => fetchFeedXml(feedInfo.url), 3000, FETCH_RETRIES);
        const feed = await rssParser.parseString(feedData);
        // 取れても中身が空のフィードは、ソースとして役に立たない
        expect(feed.items.length).toBeGreaterThan(0);
      },
      TEST_TIMEOUT_MS,
    );
  });
});
