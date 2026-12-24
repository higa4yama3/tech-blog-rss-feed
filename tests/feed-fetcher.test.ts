import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFeedXml, removeInvalidXmlControlChars } from '../src/feed/feed-fetcher';

const feedXml = (title: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>t</title><item><title>${title}</title><link>https://example.com/1</link></item></channel></rss>`;

const stubFetch = (body: string, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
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
    expect(await fetchFeedXml('https://example.com/feed')).toBe(feedXml('報道資料の公表'));
  });

  it('HTTP エラーは失敗にする', async () => {
    stubFetch('Too Many Requests', 429);
    await expect(fetchFeedXml('https://example.com/feed')).rejects.toThrow('HTTP Error: 429');
  });

  it('XML として壊れていれば失敗にする', async () => {
    stubFetch('<html><body>not a feed');
    await expect(fetchFeedXml('https://example.com/feed')).rejects.toThrow();
  });
});
