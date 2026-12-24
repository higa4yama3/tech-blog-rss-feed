import dayjs from 'dayjs';
import constants from '../common/constants';
import { PICK_HALF_LIFE_HOURS, SHELVES, type ShelfDefinition, type ShelfId } from '../resources/interest-profile';
import type { EnrichedFeedItem } from './enriched-feed-item';
import { type ItemScore, scoreItem } from './item-scorer';

/** 今日の枠。棚ごとに1つと、棚を問わない自由枠 */
export type PickSlotId = ShelfId | 'free';

export interface PickSlot {
  slot: PickSlotId;
  item: EnrichedFeedItem;
}

type ScoredItem = { item: EnrichedFeedItem; itemScore: ItemScore };

const normalizeTitleKey = (title: string): string => title.replace(/\s+/g, '').slice(0, 30);

const sortByScore = (entries: ScoredItem[]): ScoredItem[] =>
  entries.sort((a, b) => b.itemScore.score - a.itemScore.score || b.item.isoDate.localeCompare(a.item.isoDate));

const scoreItems = (items: EnrichedFeedItem[], now: dayjs.Dayjs, halfLifeHours?: number): ScoredItem[] =>
  sortByScore(items.map((item) => ({ item, itemScore: scoreItem(item, { now, halfLifeHours }) })));

/**
 * 量の多いソースを、新しい順ではなくスコア順で上限まで残す
 */
export const capItemsPerSourceByScore = (
  items: EnrichedFeedItem[],
  maxItemsBySource: Map<string, number>,
  now: dayjs.Dayjs = dayjs(),
): EnrichedFeedItem[] => {
  const countBySource = new Map<string, number>();
  const kept: EnrichedFeedItem[] = [];

  for (const { item } of scoreItems(items, now)) {
    const maxItems = maxItemsBySource.get(item.sourceLabel);
    const count = countBySource.get(item.sourceLabel) ?? 0;
    if (maxItems !== undefined && count >= maxItems) {
      continue;
    }
    countBySource.set(item.sourceLabel, count + 1);
    kept.push(item);
  }

  return kept.sort((a, b) => b.isoDate.localeCompare(a.isoDate));
};

/**
 * 棚の中身。棚の半減期で採点し、スコア順に並べる。1ソースあたりの件数に上限がある
 */
export const selectShelfItems = (
  items: EnrichedFeedItem[],
  shelfId: ShelfId,
  now: dayjs.Dayjs = dayjs(),
): EnrichedFeedItem[] => {
  const usedLinks = new Set<string>();
  const countBySource = new Map<string, number>();
  const selected: EnrichedFeedItem[] = [];

  for (const { item } of scoreItems(
    items.filter((item) => item.shelf === shelfId),
    now,
  )) {
    const sourceCount = countBySource.get(item.sourceLabel) ?? 0;
    // 重みの高いソースや更新の多いソースだけで棚が埋まらないようにする
    if (usedLinks.has(item.link) || sourceCount >= constants.shelfMaxItemsPerSource) {
      continue;
    }
    usedLinks.add(item.link);
    countBySource.set(item.sourceLabel, sourceCount + 1);
    selected.push(item);
    if (selected.length >= constants.shelfMaxItems) {
      break;
    }
  }

  return selected;
};

/** 今日の一本の候補。棚の候補期間に出た記事を、居座らないよう短い半減期で採点する */
const scorePickCandidates = (items: EnrichedFeedItem[], shelf: ShelfDefinition, now: dayjs.Dayjs): ScoredItem[] => {
  const windowStart = now.subtract(shelf.pickWindowHours, 'hour');
  const halfLifeHours = Math.min(shelf.halfLifeHours, PICK_HALF_LIFE_HOURS);
  const candidates = scoreItems(
    items.filter((item) => item.shelf === shelf.id && dayjs(item.isoDate).isAfter(windowStart)),
    now,
    halfLifeHours,
  );
  // 減点だけが付いた記事で枠を埋めない。空いた枠はそのまま見せる
  return candidates.filter(({ itemScore }) => itemScore.penalties.length === 0 || itemScore.signals.length > 0);
};

/**
 * 今日の枠。点数の上位5本ではなく、棚ごとに1本ずつ取る
 * 候補期間に新着のない棚は枠を空ける。最後の自由枠は、残りの中で一番点の高い記事
 * 1ソース1本、同じ記事の重複は除く
 */
export const selectPicks = (items: EnrichedFeedItem[], now: dayjs.Dayjs = dayjs()): PickSlot[] => {
  const picks: PickSlot[] = [];
  const usedSources = new Set<string>();
  const usedLinks = new Set<string>();
  const usedTitleKeys = new Set<string>();

  const takeFirstUnused = (slot: PickSlotId, candidates: ScoredItem[]) => {
    const entry = candidates.find(
      ({ item }) =>
        !usedSources.has(item.sourceLabel) &&
        !usedLinks.has(item.link) &&
        !usedTitleKeys.has(normalizeTitleKey(item.title ?? '')),
    );
    if (!entry) {
      return;
    }
    usedSources.add(entry.item.sourceLabel);
    usedLinks.add(entry.item.link);
    usedTitleKeys.add(normalizeTitleKey(entry.item.title ?? ''));
    picks.push({ slot, item: entry.item });
  };

  const candidatesByShelf = SHELVES.map((shelf) => ({ shelf, candidates: scorePickCandidates(items, shelf, now) }));

  for (const { shelf, candidates } of candidatesByShelf) {
    takeFirstUnused(shelf.id, candidates);
  }
  takeFirstUnused('free', sortByScore(candidatesByShelf.flatMap(({ candidates }) => candidates)));

  return picks;
};
