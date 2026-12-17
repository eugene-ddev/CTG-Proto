import { applyAction } from '../core/actions';
import { startRun } from '../core/arena';
import { bagSlots } from '../core/character';
import { savePreset } from '../core/preset';
import { WHETSTONE_ID, addItem, type EquippedItem, type PlayerState } from '../core/state';
import { upgradeCost } from '../core/upgrade';
import { maxStackOf } from '../data/catalog';
import { STATS, type SeriesLength, type Stat } from '../data/types';
import { freshState } from './store';

/** Боец для проверки экрана персонажей в UI-ките. */
export function characterPreviewState(): PlayerState {
  const initial = freshState();
  const counts: Record<Stat, number> = {
    Armor: 6, Strength: 1, Dexterity: 9, Intelligence: 0, Stamina: 4, Luck: 2,
  };
  const blockStats = STATS.flatMap((stat) => Array<Stat>(counts[stat]).fill(stat));
  const built = applyAction(initial, 'craft', [{ blueprintId: 'bp-waran', manual: true, blockStats }], { now: 0, seed: 1 });
  const base = built?.characters[0];
  if (!built || !base) return initial;

  const equipment = [...base.equipment];
  equipment[0] = { uid: 'preview-sword', itemId: 'rustySword', level: 3, cells: 1, gems: ['iceGem'] };
  equipment[1] = { uid: 'preview-club', itemId: 'rustyClub', level: 2, cells: 0 };
  const rucksack = { uid: 'preview-rucksack', itemId: 'rucksack' };
  const bag = bagSlots({ ...base, rucksack });
  bag[0] = { uid: 'preview-reflectionArtifact', itemId: 'reflectionArtifact', count: 1 };
  bag[bag.length - 1] = { uid: 'preview-axe', itemId: 'rustyAxe', level: 2, cells: 1, gems: ['fireGem'], count: 1 };
  const ready = {
    ...built,
    characters: [{ ...base, name: 'Черная Моська', equipment, rucksack, bag, consumables: base.consumables.map((_, cell) => {
      const sample = [
        { itemId: 'restoreArmorVial', count: 5 },
        { itemId: 'restoreStrengthFlask', count: 3 },
        { itemId: 'restoreLuckBottle', count: 2 },
      ][cell];
      return sample ? { ...sample, uid: `preview-potion-${cell}` } : null;
    }) }],
  };
  const stocked = addItem(ready, WHETSTONE_ID, upgradeCost(2), maxStackOf(WHETSTONE_ID));
  const withPotions = addItem(stocked, 'restoreDexterityBottle', 5, maxStackOf('restoreDexterityBottle'));
  const withBag = addItem(withPotions, 'rucksackLarge');
  const withSword = addItem(withBag, 'rustySword', 1, maxStackOf('rustySword'));
  return savePreset(withSword, base.uid) ?? withSword;
}

/** Демонстрационная серия с двумя рядами рюкзака и зельем, которое можно выпить. */
export function opponentPreviewState(length: SeriesLength = 3): PlayerState {
  const state = characterPreviewState();
  const base = state.characters[0];
  if (!base) return state;
  const demoItem = (itemId: string, level: number): EquippedItem => ({ uid: `preview-${itemId}`, itemId, level });
  const equipment = [...base.equipment];
  equipment[0] = { ...demoItem('rustySword', 2), cells: 1, gems: ['iceGem'] };
  equipment[1] = demoItem('rustyDagger', 1);
  const fighter = { ...base, equipment, brokenBlocks: [0], rucksack: demoItem('rucksackHuge', 1) };
  const bag = bagSlots(fighter);
  bag[bag.length - 1] = { ...demoItem('rustySpear', 1), count: 1 };
  const ready = { ...state, characters: [{ ...fighter, bag }] };
  return startRun(ready, fighter.uid, 17, length) ?? ready;
}
