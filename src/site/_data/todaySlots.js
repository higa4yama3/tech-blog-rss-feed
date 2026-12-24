import { toSiteFeedItem } from '../../common/site-feed-item.js';
import { SHELVES } from '../../resources/interest-profile.js';

const formatWindow = (hours) => (hours % 24 === 0 ? `${hours / 24}日` : `${hours}時間`);

/**
 * 今日の枠。棚の順に並べ、新着のなかった棚は isEmptySlot の印を付けて残す
 * 自由枠は棚ではないので、空なら出さない
 *
 * 要素はそのままカードの feedItem として使う。空き枠かどうかの分岐は feed-item.njk の中にある
 */
export default async () => {
  const picksModule = await import('../feeds/picks.json');
  const pickBySlot = new Map(picksModule.default.items.map((item) => [item._custom?.slot, item]));

  const slots = [];
  for (const shelf of SHELVES) {
    const pick = pickBySlot.get(shelf.id);
    if (pick) {
      slots.push({ ...toSiteFeedItem(pick), slotLabel: shelf.label });
      continue;
    }
    const shelfModule = await import(`../feeds/shelf-${shelf.id}.json`);
    slots.push({
      isEmptySlot: true,
      slotId: shelf.id,
      slotLabel: shelf.label,
      emptyNote: `直近${formatWindow(shelf.pickWindowHours)}に新着なし`,
      shelfCount: shelfModule.default.items.length,
    });
  }

  const freePick = pickBySlot.get('free');
  if (freePick) {
    slots.push({
      ...toSiteFeedItem(freePick),
      slotLabel: `${freePick._custom.slotLabel} · ${freePick._custom.shelfLabel}`,
    });
  }

  return slots;
};
