import { describe, expect, it } from 'vitest';
import { freshState, migrate } from '../store';
import { CUBE_ID, STATE_VERSION, WHETSTONE_ID, cubeCount, normalizeState } from '../../core/state';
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
        { uid: 'm2', blueprintId: 'bp-waran' }, // до этапа 5 — без стат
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
    expect(s.characters[0]).toMatchObject({ name: 'Варан 1', blueprintId: 'bp-waran', brokenBlocks: [], rucksackLevel: 1, potions: { Strength: { level: 1, charges: 5 } } });
    expect(s.characters[0].blockStats).toHaveLength(22);
  });

  it('старый надетый рюкзак сохраняет уровень; старые зелья и сумки перестают быть предметами', () => {
    const old = {
      ...freshState(),
      version: 4,
      inventory: [
        { uid: 'i1', itemId: 'restoreStrengthVial', count: 5 },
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
    expect(s.characters[0].rucksackLevel).toBe(4);
    expect(s.characters[0].bag).toEqual([null, expect.objectContaining({ itemId: WHETSTONE_ID, count: 2 })]);
    expect(s.inventory.map((e) => e.itemId)).toEqual([WHETSTONE_ID]);
    expect(s.characters[0].potions.Strength).toEqual({ level: 2, charges: 5 });
    expect(s.characters[0].potions.Luck).toEqual({ level: 1, charges: 5 });
  });

  it('сейв до v2: счётчики кубов и осколков становятся кубами в инвентаре', () => {
    const { inventory, ...base } = freshState();
    const old = {
      ...base,
      version: 1,
      inventory: inventory.filter((e) => e.itemId !== CUBE_ID),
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
    expect(s.characters[0].bag).toEqual([{ uid: 'shards3', itemId: CUBE_ID, count: 2 }, null, null]);
    expect(s.loot?.entries).toEqual([{ itemId: CUBE_ID, count: 3 }, { itemId: WHETSTONE_ID, count: 2 }]);
    expect(migrate(old)).toEqual(s);
    expect(normalizeState(s)).toBe(s);
  });
});
