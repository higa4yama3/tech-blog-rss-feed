import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAME_HOST_INTERVAL_MS, fetchFeedXml, removeInvalidXmlControlChars } from '../src/feed/feed-fetcher';

const feedXml = (title: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>t</title><item><title>${title}</title><link>https://example.com/1</link></item></channel></rss>`;

const stubFetch = (body: string, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('removeInvalidXmlControlChars', () => {
  it('制御文字を取り除き、改行・タブ・復帰は残す', () => {
    expect(removeInvalidXmlControlChars('a\u0008b\u001Fc\u0085d')).toBe('abcd');
    expect(removeInvalidXmlControlChars('a\nb\tc\rd')).toBe('a\nb\tc\rd');
  });
});

describe('fetchFeedXml', () => {
  it('題に制御文字が混ざっていても、取り除いてフィードを受け取る', async () => {
    stubFetch(feedXml('報道資料\u0008の公表'));
    expect(await fetchFeedXml('https://control-char.example/feed')).toBe(feedXml('報道資料の公表'));
  });

  it('HTTP エラーは失敗にする', async () => {
    stubFetch('Too Many Requests', 429);
    await expect(fetchFeedXml('https://rate-limited.example/feed')).rejects.toThrow('HTTP Error: 429');
  });

  it('XML として壊れていれば失敗にする', async () => {
    stubFetch('<html><body>not a feed');
    await expect(fetchFeedXml('https://broken.example/feed')).rejects.toThrow();
  });

  it('同じホストへは、間を空けて1つずつ取りに行く', async () => {
    vi.useFakeTimers();
    const startedAt: Record<string, number> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        startedAt[url] = Date.now();
        return new Response(feedXml('記事'));
      }),
    );

    const all = Promise.all([
      fetchFeedXml('https://same.example/first'),
      fetchFeedXml('https://same.example/second'),
      fetchFeedXml('https://other.example/feed'),
    ]);
    await vi.advanceTimersByTimeAsync(SAME_HOST_INTERVAL_MS * 2);
    await all;

    const first = startedAt['https://same.example/first'];
    expect(startedAt['https://same.example/second'] - first).toBeGreaterThanOrEqual(SAME_HOST_INTERVAL_MS);
    // 別のホストは待たせない
    expect(startedAt['https://other.example/feed'] - first).toBeLessThan(SAME_HOST_INTERVAL_MS);
  });
});
