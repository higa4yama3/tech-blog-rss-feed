import constants from '../../common/constants.js';
import { toSiteFeedItem } from '../../common/site-feed-item.js';
import { SHELVES } from '../../resources/interest-profile.js';

/**
 * 棚。items は棚ページ用の全件、previewItems はトップ用
 * トップでは同じ記事を2回見せないよう、今日の枠に出た記事を除く
 */
export default async () => {
  const picksModule = await import('../feeds/picks.json');
  const pickedUrls = new Set(picksModule.default.items.map((item) => item.url));

  const shelves = [];
  for (const shelf of SHELVES) {
    const feedDataModule = await import(`../feeds/shelf-${shelf.id}.json`);
    const items = feedDataModule.default.items.map(toSiteFeedItem);
    shelves.push({
      id: shelf.id,
      label: shelf.label,
      note: shelf.note,
      pace: shelf.pace,
      items,
      previewItems: items.filter((item) => !pickedUrls.has(item.url)).slice(0, constants.shelfPreviewItems),
      feedUrl: `${constants.feedsBaseUrl}shelf-${shelf.id}.atom.xml`,
    });
  }

  return shelves;
};
