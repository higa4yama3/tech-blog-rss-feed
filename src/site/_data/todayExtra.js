import { toSiteFeedItem } from '../../common/site-feed-item.js';

/**
 * 今日の枠のうち、棚を問わない「もう1本」。なければ空の配列
 * 棚の4枚の下に、横長の1枚として添える。配列で返すのは、テンプレートで if を使わずループで出すため
 */
export default async () => {
  const picksModule = await import('../feeds/picks.json');
  return picksModule.default.items
    .filter((item) => item._custom?.slot === 'free')
    .map((item) => ({
      ...toSiteFeedItem(item),
      slotLabel: `${item._custom.slotLabel} · ${item._custom.shelfLabel}`,
      isExtra: true,
    }));
};
