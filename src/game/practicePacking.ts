import { bagSlots } from '../core/character';
import type { CharacterState, InventoryEntry, PlayerState } from '../core/state';
import { practiceModuleActive, practiceTrophyId } from '../core/onboardingPractice';
import { getBlueprint } from '../data/catalog';
import type { CharacterBlueprint } from '../data/types';

/** После входа продолжаем доступный трофей. Кнопка сравнения из конструктора открывает выбранное занятие. */
export function characterPracticeModule(s: PlayerState, requested?: 'assembly') {
  const inventory = practiceModuleActive(s, 'inventory');
  const assembly = practiceModuleActive(s, 'assembly') && s.onboarding?.modules.craft === 'completed';
  if (assembly && (requested === 'assembly' || !inventory || !practiceTrophyId(s))) return 'assembly';
  if (inventory) return 'inventory';
}

type PackingStep =
  | { kind: 'missing' }
  | { kind: 'equip'; uid: string; hand: number }
  | { kind: 'pack'; uid: string; cell: number }
  | { kind: 'unequip'; hand: number }
  | { kind: 'ready'; hand: number; cell: number };

/** Учитывает точные экземпляры после ручных перестановок и выбирает штатное действие лобби. */
export function practicePacking(c: CharacterState, inventory: readonly InventoryEntry[],
  weapons: { swordUid?: string; craftedUid?: string }): PackingStep {
  const { swordUid, craftedUid } = weapons;
  const bag = bagSlots(c);
  const owned = [...c.equipment, ...bag, ...inventory];
  if (!swordUid || !craftedUid || swordUid === craftedUid ||
      ![swordUid, craftedUid].every(uid => owned.some(e => e?.uid === uid))) return { kind: 'missing' };
  const hand = c.equipment.findIndex(e => e?.uid === swordUid || e?.uid === craftedUid);
  if (hand < 0) {
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const freeHand = bp.slots.findIndex((slot, i) => slot.type === 'Hand' && !c.equipment[i]);
    return { kind: 'equip', uid: swordUid, hand: freeHand < 0 ? bp.slots.findIndex(s => s.type === 'Hand') : freeHand };
  }
  const reserve = c.equipment[hand]!.uid === swordUid ? craftedUid : swordUid;
  const packed = bag.findIndex(e => e?.uid === reserve);
  if (packed >= 0) return { kind: 'ready', hand, cell: packed };
  const secondHand = c.equipment.findIndex(e => e?.uid === reserve);
  if (secondHand >= 0) return { kind: 'unequip', hand: secondHand };
  const free = bag.findIndex(e => !e);
  // putInBag возвращает содержимое занятой ячейки в инвентарь. Два нестакающихся
  // экземпляра одной модели предварительно освобождаем через кнопку «Вынуть».
  return { kind: 'pack', uid: reserve, cell: free >= 0 ? free : 0 };
}
