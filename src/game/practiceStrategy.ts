import type { BattleEvent } from '../core/battle';
import { STAT_LABEL, STAT_LABEL_GEN } from '../data/labels';
import type { Item, Stat } from '../data/types';

export function weaponHint(equipment: readonly (Item | null)[]) {
  const weapons = equipment.flatMap(item => item?.kind === 'weapon' ? [item] : []);
  const tips = [...new Set(weapons.map(w => `«${w.name}» зависит от ${STAT_LABEL_GEN[w.scalingStat]}.`))];
  return tips.join(' ') || 'Соперник атакует кулаком. Посмотри, какие у него есть кубы.';
}

export function focusResult(initial: { target: readonly Stat[]; enemyStats: readonly Stat[] }, log: readonly BattleEvent[]) {
  const goal = initial.target.find(stat => initial.enemyStats.includes(stat));
  if (!goal) return '';
  let turn = 0;
  for (const event of log) {
    if (event.t === 'turn') turn = event.turn;
    if (event.t === 'disable' && event.side === 'enemy' && event.stat === goal) {
      return `Фокус атаки — ${STAT_LABEL[goal]}. Характеристика соперника отключилась на ходу ${turn}.`;
    }
  }
  return `Фокус атаки — ${STAT_LABEL[goal]}. Характеристика соперника оставалась активной до конца боя.`;
}
