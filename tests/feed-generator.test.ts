import { describe, expect, it } from 'vitest';
import type { EnrichedFeedItem } from '../src/feed/enriched-feed-item';
import type { OgObjectMap } from '../src/feed/feed-crawler';
import { FeedGenerator } from '../src/feed/feed-generator';
import type { ShelfId } from '../src/resources/interest-profile';

let linkCounter = 0;
const createItem = (overrides: Partial<EnrichedFeedItem> = {}): EnrichedFeedItem => ({
  title: `記事${linkCounter}`,
  link: `https://example.com/${linkCounter++}`,
  isoDate: new Date().toISOString(),
  blogTitle: 'Example Blog',
  blogLink: 'https://example.com/',
  categories: [],
  shelf: 'policy',
  sourceLabel: 'Example',
  sourceWeight: 1,
  ...overrides,
});

const noShelfItems = { security: [], papers: [], policy: [], far: [] } as Record<ShelfId, EnrichedFeedItem[]>;

const generate = (items: EnrichedFeedItem[], ogObjectMap: OgObjectMap) => {
  const bundle = new FeedGenerator().generateFeedBundle(items, ogObjectMap, new Map(), [], noShelfItems);
  const jsonItems = JSON.parse(bundle.all.json).items as {
    url: string;
    content_html: string;
    _custom: { genericImage: boolean; distinctSummary: boolean };
  }[];
  return new Map(jsonItems.map((item) => [item.url, item]));
};

const og = (image: string, description: string) =>
  ({ customOgImage: { url: image }, ogDescription: description }) as NonNullable<ReturnType<OgObjectMap['get']>>;

describe('FeedGenerator', () => {
  const siteBoilerplate = '当庁は、社会全体のデジタル化を進める司令塔として、未来志向の取り組みを大胆に推進します。';

  it('3記事以上に使い回された画像はロゴとみなす', () => {
    const logoItems = [createItem(), createItem(), createItem()];
    const photoItem = createItem();
    const ogObjectMap: OgObjectMap = new Map([
      ...logoItems.map((item) => [item.link, og('https://example.com/logo.png', '')] as const),
      [photoItem.link, og('https://example.com/photo.jpg', '')],
    ]);

    const result = generate([...logoItems, photoItem], ogObjectMap);
    expect(logoItems.map((item) => result.get(item.link)?._custom.genericImage)).toEqual([true, true, true]);
    expect(result.get(photoItem.link)?._custom.genericImage).toBe(false);
  });

  it('画像のない記事もロゴ扱いにして、絵の枠を空けない', () => {
    const item = createItem();
    expect(generate([item], new Map()).get(item.link)?._custom.genericImage).toBe(true);
  });

  it('OG の説明がサイト共通の定型文なら、フィードの本文を説明に使う', () => {
    const feedBody = '自治体の窓口で申請書を書かずに済む仕組みを3市で試し、待ち時間と職員の作業時間を測りました。';
    const items = [createItem({ contentSnippet: feedBody }), createItem(), createItem()];
    const ogObjectMap: OgObjectMap = new Map(items.map((item) => [item.link, og('', siteBoilerplate)] as const));

    const result = generate(items, ogObjectMap);
    expect(result.get(items[0].link)?.content_html).toBe(feedBody);
    expect(result.get(items[0].link)?._custom.distinctSummary).toBe(true);
    // 本文のない記事は定型文のままになるが、カードには出さない
    expect(result.get(items[1].link)?._custom.distinctSummary).toBe(false);
  });

  it('題をなぞっただけの説明や短すぎる説明は、カードに出さない', () => {
    const echo = createItem({
      title: '検討会（第4回）の開催情報と資料を掲載しました',
      contentSnippet:
        '検討会（第4回）の開催情報と資料を掲載しました。詳しくは以下のページをご覧ください。関連する資料も掲載しています。',
    });
    // 題の頭に接頭辞が付き、説明がその後ろをなぞる形
    const prefixed = createItem({
      title: 'Weekly Report: JPCERT/CCが「AIエージェントを用いた .NET Frameworkの脆弱性の悪用事例」を公開',
      contentSnippet: 'JPCERT/CCが「AIエージェントを用いた .NET Frameworkの脆弱性の悪用事例」を公開',
    });
    const short = createItem({ contentSnippet: 'General Science' });
    const result = generate([echo, prefixed, short], new Map());
    expect(result.get(echo.link)?._custom.distinctSummary).toBe(false);
    expect(result.get(prefixed.link)?._custom.distinctSummary).toBe(false);
    expect(result.get(short.link)?._custom.distinctSummary).toBe(false);
  });
});
