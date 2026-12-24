import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import constants from '../src/common/constants';
import type { EnrichedFeedItem } from '../src/feed/enriched-feed-item';
import { capItemsPerSourceByScore, selectPicks, selectShelfItems } from '../src/feed/feed-item-processor';

const now = dayjs('2026-12-24T12:00:00Z');

let linkCounter = 0;
const createItem = (overrides: Partial<EnrichedFeedItem> = {}): EnrichedFeedItem => ({
  title: `記事${linkCounter}`,
  link: `https://example.com/${linkCounter++}`,
  isoDate: now.subtract(1, 'hour').toISOString(),
  blogTitle: 'Example Blog',
  blogLink: 'https://example.com/',
  categories: [],
  shelf: 'security',
  sourceLabel: `Source${linkCounter}`,
  sourceWeight: 1,
  ...overrides,
});

describe('selectPicks', () => {
  it('棚ごとに1本ずつ取り、残りの最上位を自由枠に入れる', () => {
    const picks = selectPicks(
      [
        createItem({ shelf: 'security' }),
        createItem({ shelf: 'security', title: '攻撃手法の分析' }),
        createItem({ shelf: 'papers' }),
        createItem({ shelf: 'policy' }),
        createItem({ shelf: 'far' }),
      ],
      now,
    );
    expect(picks.map(({ slot }) => slot)).toEqual(['security', 'papers', 'policy', 'far', 'free']);
    expect(picks[0].item.title).toBe('攻撃手法の分析');
    expect(picks[4].item.shelf).toBe('security');
  });

  it('点数が高くても、ほかの棚の枠は奪わない', () => {
    const picks = selectPicks(
      [
        createItem({ shelf: 'security', title: '悪用を確認した脆弱性の分析', sourceWeight: 2 }),
        createItem({ shelf: 'security', title: '攻撃手法の分析', sourceWeight: 2 }),
        createItem({ shelf: 'security', title: 'ゼロデイの解析', sourceWeight: 2 }),
        createItem({ shelf: 'far', title: '銭湯の話' }),
      ],
      now,
    );
    expect(picks.map(({ slot }) => slot)).toEqual(['security', 'far', 'free']);
  });

  it('候補期間に新着のない棚は枠を空ける', () => {
    const picks = selectPicks(
      [
        // セキュリティの候補期間は36時間
        createItem({ shelf: 'security', isoDate: now.subtract(3, 'day').toISOString() }),
        // 遠い分野は7日
        createItem({ shelf: 'far', isoDate: now.subtract(3, 'day').toISOString() }),
      ],
      now,
    );
    expect(picks.map(({ slot }) => slot)).toEqual(['far']);
  });

  it('減点だけが付いた記事で枠を埋めない', () => {
    const picks = selectPicks([createItem({ shelf: 'policy', title: '人事異動（12月24日付）' })], now);
    expect(picks).toHaveLength(0);
  });

  it('同じソースからは1本だけ', () => {
    const picks = selectPicks(
      [createItem({ shelf: 'security', sourceLabel: 'A' }), createItem({ shelf: 'security', sourceLabel: 'A' })],
      now,
    );
    expect(picks).toHaveLength(1);
  });

  it('同じ URL が複数のソースにあっても1本にする', () => {
    const link = 'https://example.com/same';
    const picks = selectPicks(
      [
        createItem({ link, shelf: 'security', sourceLabel: 'A' }),
        createItem({ link, shelf: 'papers', sourceLabel: 'B' }),
      ],
      now,
    );
    expect(picks).toHaveLength(1);
  });

  it('論文の棚でも、今日の一本は新しい記事に入れ替わる', () => {
    // 棚の半減期（14日）のままだと、2日前の加点付きの記事が居座る
    const older = createItem({
      shelf: 'papers',
      title: 'A survey of evaluation methods',
      isoDate: now.subtract(60, 'hour').toISOString(),
    });
    const newer = createItem({
      shelf: 'papers',
      title: 'A new method',
      isoDate: now.subtract(2, 'hour').toISOString(),
    });
    expect(selectPicks([older, newer], now)[0].item).toBe(newer);
    expect(selectShelfItems([older, newer], 'papers', now)[0]).toBe(older);
  });
});

describe('selectShelfItems', () => {
  it('指定した棚の記事だけを、スコア順に返す', () => {
    const plain = createItem({ shelf: 'policy' });
    const report = createItem({ shelf: 'policy', title: '中間とりまとめを公表' });
    const other = createItem({ shelf: 'far' });
    expect(selectShelfItems([plain, report, other], 'policy', now)).toEqual([report, plain]);
  });

  it('1ソースあたりの件数に上限がある', () => {
    const items = Array.from({ length: constants.shelfMaxItemsPerSource + 3 }, () =>
      createItem({ shelf: 'policy', sourceLabel: 'デジタル庁' }),
    );
    expect(selectShelfItems(items, 'policy', now)).toHaveLength(constants.shelfMaxItemsPerSource);
  });
});

describe('capItemsPerSourceByScore', () => {
  it('新しい順ではなくスコア順で上限まで残す', () => {
    const relevant = createItem({
      shelf: 'policy',
      sourceLabel: '総務省',
      title: 'AI ガバナンスに関する報告書',
      isoDate: now.subtract(20, 'hour').toISOString(),
    });
    const fresh = createItem({
      shelf: 'policy',
      sourceLabel: '総務省',
      title: '報道資料',
      isoDate: now.subtract(1, 'hour').toISOString(),
    });
    const kept = capItemsPerSourceByScore([relevant, fresh], new Map([['総務省', 1]]), now);
    expect(kept).toEqual([relevant]);
  });

  it('上限のないソースはそのまま残す', () => {
    const items = [createItem({ sourceLabel: 'A' }), createItem({ sourceLabel: 'A' })];
    expect(capItemsPerSourceByScore(items, new Map(), now)).toHaveLength(2);
  });
});
