import { applyAction } from '../core/actions';
import { startRun } from '../core/arena';
import { bagSlots } from '../core/character';
import { savePreset } from '../core/preset';
import { WHETSTONE_ID, addItem, type EquippedItem, type PlayerState } from '../core/state';
import { upgradeCost } from '../core/upgrade';
import { COMBAT, maxStackOf } from '../data/catalog';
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

  const sword = built.inventory.find((entry) => entry.itemId === 'rustySword');
  const club = built.inventory.find((entry) => entry.itemId === 'rustyClub');
  const axe = built.inventory.find((entry) => entry.itemId === 'rustyAxe');
  const artifact = built.inventory.find((entry) => entry.itemId === 'reflectionArtifact');
  const used = [sword?.uid, club?.uid, axe?.uid, artifact?.uid];
  const equipment = [...base.equipment];
  equipment[0] = sword ? { ...sword, level: 3, cells: 1, gems: ['iceGem'] } : null;
  equipment[1] = club ? { ...club, level: 2, cells: 1, gems: ['iceGem'] } : null;
  const rucksackLevel = 2;
  const bag = bagSlots({ ...base, rucksackLevel });
  bag[0] = artifact ?? { uid: 'preview-reflectionArtifact', itemId: 'reflectionArtifact', count: 1 };
  bag[bag.length - 1] = axe ? { ...axe, level: 2, cells: 1, gems: ['fireGem'] } : null;
  const ready = {
    ...built,
    inventory: built.inventory.filter((entry) => !used.includes(entry.uid)),
    characters: [{ ...base, name: 'Черная Моська', equipment, rucksackLevel, bag }],
  };
  const stocked = addItem(ready, WHETSTONE_ID, upgradeCost(2), maxStackOf(WHETSTONE_ID));
  return savePreset(stocked, base.uid) ?? stocked;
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
  const fighter = { ...base, equipment, brokenBlocks: [0], rucksackLevel: COMBAT.characterUpgrades.rucksackLevels.length };
  const bag = bagSlots(fighter);
  bag[bag.length - 1] = { ...demoItem('rustySpear', 1), count: 1 };
  const ready = { ...state, characters: [{ ...fighter, bag }] };
  return startRun(ready, fighter.uid, 17, length) ?? ready;
}
