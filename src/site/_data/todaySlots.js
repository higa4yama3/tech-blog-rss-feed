import { toSiteFeedItem } from '../../common/site-feed-item.js';
import { SHELVES } from '../../resources/interest-profile.js';

const formatWindow = (hours) => (hours % 24 === 0 ? `${hours / 24}日` : `${hours}時間`);

/**
 * 今日の枠。棚の順に並べ、新着のなかった棚は item なしで残す
 * 自由枠は棚ではないので、空なら出さない
 */
export default async () => {
  const picksModule = await import('../feeds/picks.json');
  const pickBySlot = new Map(picksModule.default.items.map((item) => [item._custom?.slot, item]));

  const slots = [];
  for (const shelf of SHELVES) {
    const shelfModule = await import(`../feeds/shelf-${shelf.id}.json`);
    const pick = pickBySlot.get(shelf.id);
    slots.push({
      id: shelf.id,
      label: shelf.label,
      item: pick ? { ...toSiteFeedItem(pick), slotLabel: shelf.label } : null,
      emptyNote: `直近${formatWindow(shelf.pickWindowHours)}に新着なし`,
      shelfCount: shelfModule.default.items.length,
    });
  }

  const freePick = pickBySlot.get('free');
  if (freePick) {
    const slotLabel = `${freePick._custom.slotLabel} · ${freePick._custom.shelfLabel}`;
    slots.push({ id: 'free', label: slotLabel, item: { ...toSiteFeedItem(freePick), slotLabel } });
  }

  return slots;
};
