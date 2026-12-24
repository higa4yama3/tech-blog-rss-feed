import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import type { EnrichedFeedItem } from '../src/feed/enriched-feed-item';
import { formatPickReason, scoreItem } from '../src/feed/item-scorer';
import { SHELF_BY_ID } from '../src/resources/interest-profile';

const now = dayjs('2026-12-24T12:00:00Z');

const createItem = (overrides: Partial<EnrichedFeedItem> = {}): EnrichedFeedItem => ({
  title: '記事',
  link: `https://example.com/${Math.random()}`,
  isoDate: now.toISOString(),
  blogTitle: 'Example Blog',
  blogLink: 'https://example.com/',
  categories: [],
  shelf: 'security',
  sourceLabel: 'Example',
  sourceWeight: 1,
  ...overrides,
});

describe('scoreItem', () => {
  it('手口の分析は、同条件の素の記事より上', () => {
    const plain = scoreItem(createItem({ title: '注意喚起' }), { now });
    const analysis = scoreItem(createItem({ title: '不正アクセスによる情報流出についてまとめてみた' }), { now });
    expect(analysis.score).toBeGreaterThan(plain.score);
    expect(analysis.signals).toEqual(['手口の分析']);
  });

  it('事件を扱う記事を減点しない', () => {
    const incident = scoreItem(createItem({ title: '不正アクセスで顧客情報が漏えい' }), { now });
    expect(incident.penalties).toEqual([]);
  });

  it('棚を限った手がかりは、ほかの棚では効かない', () => {
    const title = '利用実態の調査';
    expect(scoreItem(createItem({ shelf: 'security', title }), { now }).signals).toEqual(['手口の分析']);
    expect(scoreItem(createItem({ shelf: 'far', title }), { now }).signals).toEqual([]);
  });

  it('古くならない遠い分野では「作ってみた」を加点しない', () => {
    const title = 'パイの実キーマカレーなどを作ってみた';
    expect(scoreItem(createItem({ shelf: 'far', title }), { now }).signals).toEqual([]);
    expect(scoreItem(createItem({ shelf: 'papers', title }), { now }).signals).toEqual(['作って確かめた']);
  });

  it('省庁の「開催しました」は政策の棚では減点せず、ほかの棚では減点する', () => {
    const title = 'データ戦略ワーキンググループ（第3回）を開催しました';
    const policy = scoreItem(createItem({ shelf: 'policy', title }), { now });
    expect(policy.penalties).toEqual([]);
    expect(policy.signals).toEqual(['検討の過程', 'デジタル・産業政策']);

    const papers = scoreItem(createItem({ shelf: 'papers', title }), { now });
    expect(papers.penalties).toEqual(['イベント告知・参加記']);
  });

  it('人事や定例の更新は減点され、理由が penalties に残る', () => {
    expect(scoreItem(createItem({ shelf: 'policy', title: '人事異動（12月24日付）' }), { now }).penalties).toEqual([
      '人事・式典・調達',
    ]);
    expect(
      scoreItem(createItem({ shelf: 'security', title: 'Patch Tuesday, December 2026 Edition' }), { now }).penalties,
    ).toEqual(['定例の更新']);
    expect(
      scoreItem(createItem({ shelf: 'papers', title: 'Our new model is now available in 40 countries' }), { now })
        .penalties,
    ).toEqual(['製品発表']);
  });

  it('JPCERT/CC の Weekly Report は話題ごとの記事なので減点しない', () => {
    const result = scoreItem(
      createItem({
        shelf: 'security',
        title: 'Weekly Report: JPCERT/CCが「AIエージェントを用いた脆弱性の悪用事例」を公開',
      }),
      { now },
    );
    expect(result.penalties).toEqual([]);
    expect(result.signals).toEqual(['悪用を確認', 'AI の攻撃面']);
  });

  it('略語が英単語の一部に当たらない', () => {
    const result = scoreItem(createItem({ shelf: 'security', title: 'Rails の email 送信を見直す' }), { now });
    expect(result.signals).not.toContain('AI の攻撃面');
  });

  it('ソースの重みを掛ける', () => {
    const base = scoreItem(createItem({ sourceWeight: 1 }), { now });
    const weighted = scoreItem(createItem({ sourceWeight: 1.6 }), { now });
    expect(weighted.score).toBeCloseTo(base.score * 1.6, 3);
  });

  it('棚の半減期でスコアが半分になる', () => {
    for (const shelf of ['security', 'papers', 'policy'] as const) {
      const halfLifeHours = SHELF_BY_ID.get(shelf)?.halfLifeHours ?? 0;
      const fresh = scoreItem(createItem({ shelf }), { now });
      const old = scoreItem(createItem({ shelf, isoDate: now.subtract(halfLifeHours, 'hour').toISOString() }), { now });
      expect(old.score).toBeCloseTo(fresh.score / 2, 2);
    }
  });

  it('同じ2日前でも、セキュリティは沈み、論文はほぼ沈まない', () => {
    const isoDate = now.subtract(2, 'day').toISOString();
    const security = scoreItem(createItem({ shelf: 'security', isoDate }), { now });
    const papers = scoreItem(createItem({ shelf: 'papers', isoDate }), { now });
    expect(security.score).toBeLessThan(0.1);
    expect(papers.score).toBeGreaterThan(0.9);
  });

  it('遠い分野は古くならない', () => {
    const fresh = scoreItem(createItem({ shelf: 'far' }), { now });
    const old = scoreItem(createItem({ shelf: 'far', isoDate: now.subtract(29, 'day').toISOString() }), { now });
    expect(old.score).toBe(fresh.score);
  });

  it('半減期を渡すと棚の半減期より優先する', () => {
    const item = createItem({ shelf: 'papers', isoDate: now.subtract(24, 'hour').toISOString() });
    expect(scoreItem(item, { now, halfLifeHours: 24 }).score).toBeCloseTo(0.5, 2);
  });

  it('加点は上限で頭打ち', () => {
    const result = scoreItem(
      createItem({
        shelf: 'policy',
        title: 'AI事業者ガイドライン（案）の意見募集。実証の調査結果と検討会の議事録を公開',
      }),
      { now },
    );
    expect(result.signals.length).toBeGreaterThanOrEqual(4);
    expect(result.score).toBe(4);
  });
});

describe('formatPickReason', () => {
  it('加点の根拠を3つまで並べる', () => {
    expect(formatPickReason({ score: 1, signals: ['a', 'b', 'c', 'd'], penalties: [] })).toBe('a · b · c');
  });

  it('点数にだけ使う手がかりは、選んだ理由に出さない', () => {
    const result = scoreItem(
      createItem({ shelf: 'policy', title: 'デジタル庁情報システム調達改革検討会の資料を掲載しました' }),
      { now },
    );
    expect(result.signals).toEqual(['検討の過程', 'デジタル・産業政策']);
    expect(formatPickReason(result)).toBe('検討の過程');
  });

  it('加点がなければ空', () => {
    expect(formatPickReason({ score: 1, signals: [], penalties: [] })).toBe('');
  });
});
