import { DEFAULT_TARGET, type FighterInput, type Side } from '../core/battle';
import { itemOf, slotAccepts } from '../core/character';
import { layeredStats } from '../core/layout';
import { defaultCounts, totalCount, type StatCounts } from '../core/stats';
import { MAX_WEAPON_LEVEL } from '../core/upgrade';
import { RETIRED_SHIELD_ID } from '../core/state';
import { MAX_ARTIFACT_LEVEL } from '../data/artifacts';
import { COMBAT, getBlueprint, getItem, hasItem } from '../data/catalog';
import { ARTIFACT_TRIGGERS, STATS, type ArtifactSettings, type CharacterBlueprint, type EquipmentItem, type Stat } from '../data/types';

interface Gear {
  itemId: string;
  level?: number;
  gems?: string[];
}

export interface BattleTestFighter {
  name: string;
  counts: StatCounts;
  gear: Array<Gear | null>;
  target: Stat[];
  artifactSettings: Partial<Record<number, ArtifactSettings>>;
}

const waran = getBlueprint('bp-waran') as CharacterBlueprint;
const FIGHTERS_KEY = 'ctg.battleTest.fighters';

export function defaultBattleTestFighters(): Record<Side, BattleTestFighter> {
  const build = (name: string, armed: boolean): BattleTestFighter => ({
    name,
    counts: defaultCounts({ ...waran, baseStats: { Armor: 4, Strength: 4, Dexterity: 3, Intelligence: 5, Stamina: 4, Luck: 2 } }),
    gear: waran.slots.map((slot) => armed && slot.type === 'Hand' ? { itemId: 'rustyHammer' } : null),
    target: [...DEFAULT_TARGET],
    artifactSettings: {},
  });
  return { player: build('Варан 1', false), enemy: build('Варан 2', true) };
}

function validBattleTestFighter(value: BattleTestFighter | undefined): value is BattleTestFighter {
  if (!value || typeof value.name !== 'string') return false;
  const { counts, gear, target, artifactSettings } = value;
  if (!counts || !STATS.every((stat) => Number.isInteger(counts[stat]) && counts[stat] >= 0) || totalCount(counts) !== waran.blocks.length) return false;
  if (!Array.isArray(target) || target.length !== STATS.length || !STATS.every((stat) => target.includes(stat))) return false;
  if (!artifactSettings || typeof artifactSettings !== 'object' || Array.isArray(artifactSettings)) return false;
  if (!Object.values(artifactSettings).every((settings) => settings && ARTIFACT_TRIGGERS.includes(settings.trigger)
    && STATS.includes(settings.stat))) return false;
  return Array.isArray(gear) && gear.length === waran.slots.length && gear.every((entry, slot) => {
    if (entry === null) return true;
    if (typeof entry?.itemId !== 'string' || !hasItem(entry.itemId)) return false;
    const item = getItem(entry.itemId);
    const maxLevel = item.kind === 'weapon' ? MAX_WEAPON_LEVEL : MAX_ARTIFACT_LEVEL;
    return slotAccepts(waran, slot, item)
      && (entry.level === undefined || (Number.isInteger(entry.level) && entry.level >= 1 && entry.level <= maxLevel))
      && (entry.gems === undefined || (Array.isArray(entry.gems) && entry.gems.every((id) => hasItem(id) && getItem(id).kind === 'gem')));
  });
}

export function loadBattleTestFighters(): Record<Side, BattleTestFighter> {
  const defaults = defaultBattleTestFighters();
  try {
    const raw = localStorage.getItem(FIGHTERS_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<Record<Side, BattleTestFighter>> | null;
    const restored = (side: Side) => {
      const fighter = saved?.[side];
      if (!Array.isArray(fighter?.gear)) return defaults[side];
      const gear = fighter.gear.map((entry) => entry?.itemId === RETIRED_SHIELD_ID ? null : entry);
      const clean = { ...fighter, gear };
      return validBattleTestFighter(clean) ? clean : defaults[side];
    };
    return {
      player: restored('player'),
      enemy: restored('enemy'),
    };
  } catch {
    return defaults;
  }
}

export function saveBattleTestFighters(fighters: Record<Side, BattleTestFighter>): void {
  try {
    localStorage.setItem(FIGHTERS_KEY, JSON.stringify(fighters));
  } catch {
    // Без доступного хранилища настройки сохраняются до выхода со сцены.
  }
}

export function battleTestInput(setup: BattleTestFighter): FighterInput {
  const layout = layeredStats(waran.blocks, setup.counts, COMBAT.layout.autoBuild);
  return {
    name: setup.name,
    blueprintId: waran.id,
    blockStats: waran.blocks.map((_, i) => layout.get(i)!),
    equipment: setup.gear.map((gear) => (gear ? itemOf({ ...gear, cells: gear.gems?.length }) as EquipmentItem : null)),
    target: setup.target,
    artifactSettings: setup.artifactSettings,
  };
}
