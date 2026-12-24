import RssParser from 'rss-parser';
// フィード取得テスト
import { describe, expect, it } from 'vitest';
import { exponentialBackoff } from '../../src/feed/common-util';
import { FeedValidator } from '../../src/feed/feed-validator';
import { FEED_INFO_LIST, type FeedInfo } from '../../src/resources/feed-info-list';

const REQUEST_TIMEOUT_MS = 30 * 1000;
const TEST_TIMEOUT_MS = 90 * 1000;
const FETCH_RETRIES = 3;

const rssParser = new RssParser();
const feedValidator = new FeedValidator();

/**
 * クローラ（FeedCrawler.fetchFeedsAsync）と同じ手順で取る
 * rss-parser の parseURL は送るヘッダーが違い、クローラでは取れるソースが 429 やタイムアウトになる。
 * 逆に、parseURL は通るがクローラの XML 検証で落ちるソースもある
 */
const fetchFeed = async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`HTTP Error: ${response.status}`);
  }
  const feedData = await response.text();
  await feedValidator.assertXmlFeed('fetched-feed', feedData);
  return rssParser.parseString(feedData);
};

describe('フィードが取得可能', () => {
  FEED_INFO_LIST.map((feedInfo: FeedInfo) => {
    const testTitle = `${feedInfo.label} / ${feedInfo.url}`;
    it.concurrent(
      testTitle,
      async () => {
        const feed = await exponentialBackoff(async () => fetchFeed(feedInfo.url), 3000, FETCH_RETRIES);
        // 取れても中身が空のフィードは、ソースとして役に立たない
        expect(feed.items.length).toBeGreaterThan(0);
      },
      TEST_TIMEOUT_MS,
    );
  });
});
