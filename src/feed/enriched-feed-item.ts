import type { ShelfId } from '../resources/interest-profile';
import type { CustomRssParserItem } from './feed-crawler';

export type EnrichedFeedItem = CustomRssParserItem & {
  shelf: ShelfId;
  sourceLabel: string;
  sourceWeight: number;
};

export const enrichFeedItem = (
  item: CustomRssParserItem,
  shelf: ShelfId,
  sourceLabel: string,
  sourceWeight = 1,
): EnrichedFeedItem => ({
  ...item,
  shelf,
  sourceLabel,
  sourceWeight,
});
