import { cubeStacks, splitLegacyCubes } from '../../data/cubes';
import { describe, expect, it } from 'vitest';
import { freshState, migrate } from '../store';
import { STATE_VERSION, WHETSTONE_ID, cubeCount, itemCount, normalizeState } from '../../core/state';
import { hasBlueprint, hasItem } from '../../data/catalog';

const legacyShardId = 'cubeShard';

describe('миграция сейва', () => {
  it('архивирует полученные магические щиты и убирает их из экипировки, пресетов и лута', () => {
    const base = migrate({ ...freshState(), models: [{ uid: 'm1', blueprintId: 'bp-waran' }] });
    const [character] = base.characters;
    const itemId = 'magicShieldArtifact', blueprintId = 'bp-magic-shield';
    const owned = { uid: 'shield0', itemId, level: 2, count: 1 };
    const equipped = { uid: 'shield1', itemId, level: 3 };
    const carried = { uid: 'shield2', itemId, count: 1 };
    const preset = { equipment: [null, null, itemId], bag: [carried] };
    const old = {
      ...base, version: 8,
      inventory: [...base.inventory, owned],
      unlockedBlueprints: [...base.unlockedBlueprints, blueprintId], manuallyCrafted: [blueprintId],
      characters: [{ ...character, equipment: [null, null, equipped], bag: [carried], presets: [preset] }],
      loot: { charUid: character.uid, entries: [{ itemId, count: 1 }] },
    };
    const next = normalizeState(old);
    expect(hasItem(itemId)).toBe(false);
    expect(hasBlueprint(blueprintId)).toBe(false);
    expect(next.retiredMagicShield).toEqual({ items: [owned, { ...equipped, count: 1 }, carried], unlocked: true, crafted: true });
    expect(next.inventory).toEqual(base.inventory);
    expect(next.unlockedBlueprints).not.toContain(blueprintId);
    expect(next.manuallyCrafted).toEqual([]);
    expect(next.characters[0]).toMatchObject({ equipment: [null, null, null], bag: [null], presets: [{ equipment: [null, null, null], bag: [null] }] });
    expect(next.loot?.entries).toEqual([]);
    expect(normalizeState(next)).toBe(next);
  });

  it('сейв v6: ранее выбранный закрытый скин сбрасывается', () => {
    const base = migrate({ ...freshState(), models: [{ uid: 'm1', blueprintId: 'bp-waran' }] });
    const old = { ...base, version: 6, characters: [{ ...base.characters[0], skinId: 'waran-rock' }] };
    expect(normalizeState(old)).toEqual(base);
    expect(migrate(old).characters[0]).toEqual(base.characters[0]);
  });
  it('старый сейв: открыты только стартовые чертежи, удалённые предметы и чертежи убраны', () => {
    const old = {
      ...freshState(),
      version: 2,
      unlockedBlueprints: ['bp-sword', 'bp-gem-lightning'],
      manuallyCrafted: ['bp-gem-lightning', 'bp-sword'],
      inventory: [
        { uid: 'i1', itemId: 'rustySword', count: 1 },
        { uid: 'i2', itemId: 'lightningGem', count: 1 },
      ],
      models: [
        { uid: 'm1', blueprintId: 'bp-gem-old', blockStats: [] },
        { uid: 'm2', blueprintId: 'bp-waran' }, // до этапа 5 — без характеристик
      ],
    };
    const s = migrate(old);
    // до версии 4 были открыты все чертежи — теперь стартовый набор, остальное открывается пергаментом
    expect(s.unlockedBlueprints).toEqual(['bp-waran', 'bp-sword']);
    expect(s.unlockedBlueprints).not.toContain('bp-gem');
    expect(s.manuallyCrafted).toEqual(['bp-sword']);
    expect(s.inventory.map((e) => e.itemId)).toEqual(['rustySword']);
    expect('models' in s).toBe(false);
    expect(s.characters).toHaveLength(1); // модель варана стала персонажем, модель удалённого чертежа — нет
    expect(s.characters[0]).toMatchObject({ name: 'Варан 1', blueprintId: 'bp-waran', brokenBlocks: [], rucksack: { itemId: 'pouch' }, consumables: Array(6).fill(null) });
    expect(s.characters[0].blockStats).toHaveLength(22);
  });

  it('старый рюкзак сохраняет уровень, банки из инвентаря и рюкзака сохраняются', () => {
    const old = {
      ...freshState(),
      version: 4,
      inventory: [
        { uid: 'i1', itemId: 'restoreStrengthVial', count: 8 },
        { uid: 'i2', itemId: 'rucksack', count: 1 },
        { uid: 'i3', itemId: WHETSTONE_ID, count: 2 },
      ],
      characters: [{
        uid: 'c1', name: 'Старый', blueprintId: 'bp-waran', blockStats: Array(22).fill('Strength'), brokenBlocks: [],
        equipment: [null, null, null, null, null], rucksack: { uid: 'bag1', itemId: 'rucksackHuge' },
        potions: { Strength: { level: 2, charges: 10 } },
        bag: [{ uid: 'i1', itemId: 'restoreStrengthVial', count: 5 }, { uid: 'i3', itemId: WHETSTONE_ID, count: 2 }],
      }],
      models: [],
    } as unknown as Parameters<typeof migrate>[0];
    const s = migrate(old);
    expect(s.characters[0].rucksack).toEqual({ uid: 'bag1', itemId: 'rucksackHuge' });
    expect(s.characters[0].bag).toEqual([null, expect.objectContaining({ itemId: WHETSTONE_ID, count: 2 })]);
    expect(s.inventory.filter(e => e.itemId === 'restoreStrengthVial').map(e => e.count)).toEqual([5, 5, 3]);
    expect(s.inventory.some(e => e.itemId === 'rucksack')).toBe(true);
    expect(s.characters[0].consumables.filter(Boolean)).toEqual([expect.objectContaining({ itemId: 'restoreStrengthFlask', count: 5 })]);
  });

  it('v10: переносит уровень надетого рюкзака и сохраняет снова доступные наборы', () => {
    const base = migrate({ ...freshState(), models: [{ uid: 'm1', blueprintId: 'bp-waran' }] });
    const c = base.characters[0];
    const kit = { itemId: 'leatherworkerKit', count: 2, uid: 'kit1' };
    const alchemy = { itemId: 'alchemistKit', count: 1, uid: 'kit2' };
    const kept = { itemId: WHETSTONE_ID, count: 1, uid: 'stone' };
    const old = { ...base, version: 10, inventory: [...base.inventory, kit, alchemy], characters: [{
      ...c, rucksack: undefined, rucksackLevel: 3, bag: [kit, kept], preset: { equipment: [], bag: [alchemy, kept] },
    }], loot: { charUid: c.uid, entries: [alchemy] } } as unknown as Parameters<typeof normalizeState>[0];
    const next = normalizeState(old);
    expect(next.characters[0].rucksack?.itemId).toBe('rucksackLarge');
    expect(next.characters[0].bag).toEqual([kit, kept]);
    expect(next.characters[0].preset?.bag).toEqual([alchemy, kept]);
    expect(next.inventory).toEqual([...base.inventory, kit, alchemy]);
    expect(next.loot?.entries).toEqual([alchemy]);
    expect(normalizeState(next)).toBe(next);
  });

  it('v11 сохраняет цветные запасы и возвращает лишние камни ровно один раз', () => {
    const base = migrate({ ...freshState(), models: [{ uid: 'm1', blueprintId: 'bp-waran' }] });
    const [character] = base.characters;
    const worn = { uid: 'old-weapon', itemId: 'rustySword', level: 2, cells: 3, gems: ['fireGem', 'iceGem', 'poisonGem'] };
    const artifact = { uid: 'old-artifact', itemId: 'lifestealArtifact', level: 3, count: 1 };
    const old = {
      ...base, version: 11,
      inventory: [...base.inventory, { uid: 'cubes', itemId: 'cube', count: 1000 }, artifact],
      characters: [{ ...character, brokenBlocks: [0], equipment: [worn], bag: [{ uid: 'carried-cubes', itemId: 'cube', count: 500 }] }],
    };
    const next = normalizeState(old);
    expect(next.characters[0].brokenBlocks).toEqual([]);
    expect(next.characters[0].equipment[0]).toMatchObject({ level: 2, cells: 1, gems: ['fireGem'] });
    expect(next.inventory.find((e) => e.uid === artifact.uid)?.level).toBe(1);
    expect(itemCount(next, 'iceGem')).toBe(1);
    expect(itemCount(next, 'poisonGem')).toBe(1);
    const packed = next.characters[0].bag.reduce((sum, e) => sum + (e?.count ?? 0), 0);
    expect(cubeCount(next) + packed).toBe(cubeCount(base) + 1500);
    expect(normalizeState(next)).toBe(next);
  });

  it('сейв до v2: счётчики кубов и осколков становятся кубами в инвентаре', () => {
    const { inventory, ...base } = freshState();
    const old = {
      ...base,
      version: 1,
      inventory: inventory.filter((e) => !e.itemId.startsWith('cube-')),
      cubes: 250,
      shards: 10,
      arenaRun: null,
    } as unknown as Parameters<typeof migrate>[0];
    const s = migrate(old);
    expect(cubeCount(s)).toBe(251);
    expect('cubes' in s).toBe(false);
    expect('shards' in s).toBe(false);
    expect(s.version).toBe(STATE_VERSION);
  });

  it('сейв v7: осколки заменяются кубами, лут остаётся в окне победы', () => {
    const base = migrate({ ...freshState(), models: [{ uid: 'm1', blueprintId: 'bp-waran' }] });
    const character = base.characters[0];
    const old = {
      ...base,
      version: 7,
      inventory: [
        ...base.inventory,
        { uid: 'shards1', itemId: legacyShardId, count: 9 },
        { uid: 'shards2', itemId: legacyShardId, count: 4 },
      ],
      characters: [{
        ...character,
        bag: [{ uid: 'shards3', itemId: legacyShardId, count: 13 }, null, { uid: 'shards4', itemId: legacyShardId, count: 5 }],
      }],
      loot: { charUid: character.uid, entries: [{ itemId: legacyShardId, count: 19 }, { itemId: WHETSTONE_ID, count: 2 }] },
    };
    const s = normalizeState(old);
    expect(cubeCount(s)).toBe(cubeCount(base) + 2);
    expect(s.inventory.some((e) => e.itemId === legacyShardId)).toBe(false);
    expect(s.characters[0].bag.filter(Boolean)).toMatchObject(cubeStacks(splitLegacyCubes(2)));
    expect(s.loot?.entries).toEqual([...cubeStacks(splitLegacyCubes(3)), { itemId: WHETSTONE_ID, count: 2 }]);
    expect(migrate(old)).toEqual(s);
    expect(normalizeState(s)).toBe(s);
  });
});
