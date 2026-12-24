import { to } from 'await-to-js';
import { create as flatCacheCreate } from 'flat-cache';
import constants from '../common/constants';
import { exponentialBackoff, sleep, textToMd5Hash } from './common-util';
import { FeedValidator } from './feed-validator';
import { logger } from './logger';

const REQUEST_TIMEOUT_MS = 30 * 1000;
// 取得に失敗したとき、前回取れた内容をさかのぼって使う期間
const LAST_GOOD_CACHE_HOURS = 7 * 24;

// 同じホストへ続けて取りに行くときに空ける間。arXiv の API は3秒に1回までを求めている
export const SAME_HOST_INTERVAL_MS = 3000;

const feedValidator = new FeedValidator();

const hostQueue = new Map<string, Promise<void>>();

/**
 * 同じホストへの取得を、間を空けて1つずつ行う
 * 同時に取りに行くと、同じサービスに複数の検索を持つソース（arXiv）が 429 で落ちる
 */
const runInHostQueue = <T>(url: string, task: () => Promise<T>): Promise<T> => {
  const host = new URL(url).host;
  const previous = hostQueue.get(host) ?? Promise.resolve();
  const result = previous.then(task);
  // 成否にかかわらず、次の取得まで間を空ける
  const waitForNext = async () => {
    await sleep(SAME_HOST_INTERVAL_MS);
  };
  hostQueue.set(host, result.then(waitForNext, waitForNext));
  return result;
};

/** XML に置けない制御文字を取り除く。改行・タブ・復帰は残す */
export const removeInvalidXmlControlChars = (xml: string): string =>
  // biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字を取り除くための正規表現
  xml.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, '');

/**
 * フィードを1回取りに行き、検証して返す
 * 取得テスト（tests/external/feed-availability.test.ts）もこれを使い、クローラと同じ取り方に保つ
 */
export const fetchFeedXml = (url: string): Promise<string> =>
  runInHostQueue(url, async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status}`);
    }
    // 記事の題に制御文字が1つ混ざっただけで、フィード全体を捨てない
    const feedData = removeInvalidXmlControlChars(await response.text());
    await feedValidator.assertXmlFeed('fetched-feed', feedData);
    return feedData;
  });

const openCache = (prefix: string, url: string, ttlHours: number) => {
  const cacheId = `${prefix}-${textToMd5Hash(url)}`;
  const cache = flatCacheCreate({ cacheId, ttl: ttlHours * 60 * 60 * 1000 });
  return {
    get: () => cache.get<string>(cacheId),
    set: (value: string) => {
      cache.set(cacheId, value);
      cache.save();
    },
  };
};

export interface FetchedFeedXml {
  feedData: string;
  /** network: いま取得した / cache: 期限内のキャッシュ / last-good: 取得に失敗し、前回取れた内容で代用 */
  source: 'network' | 'cache' | 'last-good';
}

/**
 * キャッシュがあればそれを、なければリトライつきで取得する
 * 取得に失敗しても、前回取れた内容が残っていればそれで続ける。
 * レート制限（429）や一時的な障害で、ソースが丸ごと棚から消えるのを防ぐ
 */
export const fetchFeedXmlWithCache = async (
  url: string,
  cacheHours: number = constants.fetchedFeedCacheDurationInHours,
): Promise<FetchedFeedXml> => {
  const freshCache = openCache('feed', url, cacheHours);
  const lastGoodCache = openCache('feed-last-good', url, LAST_GOOD_CACHE_HOURS);

  const cachedData = freshCache.get();
  if (cachedData) {
    return { feedData: cachedData, source: 'cache' };
  }

  const [error, feedData] = await to(
    exponentialBackoff(async (attemptCount: number) => {
      if (attemptCount > 0) {
        logger.warn(`[fetch-feed] retry ${url}`);
      }
      return fetchFeedXml(url);
    }),
  );
  if (!error) {
    freshCache.set(feedData);
    lastGoodCache.set(feedData);
    return { feedData, source: 'network' };
  }

  const lastGoodData = lastGoodCache.get();
  if (lastGoodData) {
    return { feedData: lastGoodData, source: 'last-good' };
  }
  throw error;
};
