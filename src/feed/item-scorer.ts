import dayjs from 'dayjs';
import {
  DULL_PATTERNS,
  SHELF_BY_ID,
  SIGNAL_MAX_POINTS,
  SIGNAL_PATTERNS,
  SILENT_SIGNAL_LABELS,
  type SignalPattern,
} from '../resources/interest-profile';
import type { EnrichedFeedItem } from './enriched-feed-item';

export interface ItemScore {
  score: number;
  /** 加点の根拠。カードや RSS の「選んだ理由」に出す */
  signals: string[];
  /** 減点の根拠。表示はしないがチューニング用に出力に残す */
  penalties: string[];
}

export interface ScoreOptions {
  now?: dayjs.Dayjs;
  /** 省くと棚の半減期。今日の一本を選ぶときは上限を掛けて渡す */
  halfLifeHours?: number;
}

const matchPatterns = (patterns: SignalPattern[], item: EnrichedFeedItem) => {
  const title = item.title ?? '';
  return patterns.filter(
    ({ pattern, shelves }) => (shelves === undefined || shelves.includes(item.shelf)) && pattern.test(title),
  );
};

/**
 * 棚の中で並べるための点数。棚をまたいで比べるのは今日の自由枠だけ
 * はてブ・HN の反応は入れない（理由は interest-profile.ts の冒頭）
 */
export const scoreItem = (item: EnrichedFeedItem, options: ScoreOptions = {}): ItemScore => {
  const now = options.now ?? dayjs();
  const halfLifeHours = options.halfLifeHours ?? SHELF_BY_ID.get(item.shelf)?.halfLifeHours ?? 24;

  const matchedSignals = matchPatterns(SIGNAL_PATTERNS, item);
  const matchedDulls = matchPatterns(DULL_PATTERNS, item);
  const signalPoints = matchedSignals.reduce((sum, { points }) => sum + points, 0);
  const dullPoints = matchedDulls.reduce((sum, { points }) => sum + points, 0);

  const base = Math.max(0.2, 1 + Math.min(SIGNAL_MAX_POINTS, signalPoints) + dullPoints);
  const ageHours = Math.max(0, now.diff(dayjs(item.isoDate), 'hour', true));
  // 半減期が Infinity の棚は 0.5 ** 0 = 1 で、古くならない
  const freshness = 0.5 ** (ageHours / halfLifeHours);
  const score = base * item.sourceWeight * freshness;

  return {
    score: Math.round(score * 1000) / 1000,
    signals: matchedSignals.map(({ label }) => label),
    penalties: matchedDulls.map(({ label }) => label),
  };
};

/** 選んだ理由の短い文字列。読む人に意味のある手がかりだけを並べる。なければ空 */
export const formatPickReason = (itemScore: ItemScore): string =>
  itemScore.signals
    .filter((label) => !SILENT_SIGNAL_LABELS.has(label))
    .slice(0, 3)
    .join(' · ');
