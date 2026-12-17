import type { LootEntry } from '../core/arena';
import type { OnboardingSession } from '../core/onboarding';
import type { InventoryEntry } from '../core/state';
import type { Stat } from '../data/types';

export type PreparationTask = 'fight' | 'enemyArtifact' | 'drink' | 'focus' | 'bag'
  | 'gift' | 'equip' | 'worn' | 'configure' | 'stat' | 'threshold' | 'save';

export function preparationTask(step: OnboardingSession['step'], attempt: number): PreparationTask | undefined {
  switch (step) {
    case 'ready': return attempt === 3 ? 'enemyArtifact' : 'fight';
    case 'healArmor':
    case 'healIntelligence':
    case 'healDexterity': return 'drink';
    case 'setFocus': return 'focus';
    case 'equipSword':
    case 'equipArtifact': return 'bag';
    case 'setTrigger': return 'worn';
  }
}

export function giftCell(cells: readonly (InventoryEntry | null)[], gift: LootEntry) {
  return cells.findIndex(entry => entry?.itemId === gift.itemId && (gift.gems ?? []).every(id => entry.gems?.includes(id)));
}

export function focusAtFront(order: readonly Stat[], present: readonly Stat[], desired: Stat) {
  return order.find(stat => present.includes(stat)) === desired;
}
