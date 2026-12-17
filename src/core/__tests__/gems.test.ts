import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, START, getItem, maxStackOf } from '../../data/catalog';
import { EFFECTS } from '../../data/catalog';
import type { EquipmentItem, Stat } from '../../data/types';
import { applyEffect, createBattle, damageBlock, step, type FighterInput } from '../battle';
import { itemOf } from '../character';
import { disassembleItem } from '../craft';
import { enemyLoot } from '../arena';
import { generateOpponent } from '../opponent';
import { addItem, createInitialState, itemCount, type PlayerState } from '../state';
import { gemInfo, insertGem, removeGem } from '../upgrade';

function withSword(cells: number): { s: PlayerState; uid: string } {
  let s = createInitialState({ ...START, unlockAllBlueprints: true }, BLUEPRINTS.map((b) => b.id), maxStackOf);
  s = addItem(s, 'rustySword', 1, 1);
  for (const id of ['fireGem', 'iceGem', 'poisonGem']) s = addItem(s, id, 2, maxStackOf(id));
  const uid = s.inventory.find((e) => e.itemId === 'rustySword')!.uid;
  s = { ...s, inventory: s.inventory.map((e) => (e.uid === uid ? { ...e, cells } : e)) };
  return { s, uid };
}

describe('камни в ячейках оружия', () => {
  it('вставка: камень уходит из инвентаря, эффект добавляется к удару', () => {
    const { s, uid } = withSword(2);
    const next = insertGem(s, { kind: 'inv', uid }, 'fireGem')!;
    expect(itemCount(next, 'fireGem')).toBe(1);
    const entry = next.inventory.find((e) => e.uid === uid)!;
    expect(entry.gems).toEqual(['fireGem']);
    expect((itemOf(entry) as EquipmentItem).ability.effects).toEqual(['burn']);
    expect((getItem('rustySword') as EquipmentItem).ability.effects).toEqual([]);
  });
  it('нет свободной ячейки или такой камень уже стоит — нельзя', () => {
    const { s, uid } = withSword(1);
    expect(insertGem(withSword(0).s, { kind: 'inv', uid: withSword(0).uid }, 'fireGem')).toBeNull();
    const one = insertGem(s, { kind: 'inv', uid }, 'fireGem')!;
    expect(insertGem(one, { kind: 'inv', uid }, 'iceGem')).toBeNull();
    const two = insertGem(withSword(2).s, { kind: 'inv', uid: withSword(2).uid }, 'fireGem');
    expect(two).not.toBeNull();
    const { s: s2, uid: uid2 } = withSword(2);
    const first = insertGem(s2, { kind: 'inv', uid: uid2 }, 'fireGem')!;
    expect(insertGem(first, { kind: 'inv', uid: uid2 }, 'fireGem')).toBeNull();
    expect(gemInfo(first, { kind: 'inv', uid: uid2 })!.available.map((g) => g.itemId)).not.toContain('fireGem');
  });
  it('снятие и разборка возвращают камень в инвентарь', () => {
    const { s, uid } = withSword(2);
    const set = insertGem(insertGem(s, { kind: 'inv', uid }, 'fireGem')!, { kind: 'inv', uid }, 'poisonGem')!;
    const removed = removeGem(set, { kind: 'inv', uid }, 0)!;
    expect(removed.inventory.find((e) => e.uid === uid)!.gems).toEqual(['poisonGem']);
    expect(itemCount(removed, 'fireGem')).toBe(2);
    const gone = disassembleItem(set, uid, (id) => BLUEPRINTS.find((b) => 'itemId' in b && b.itemId === id))!;
    expect(itemCount(gone, 'fireGem')).toBe(2);
    expect(itemCount(gone, 'poisonGem')).toBe(2);
  });
});

describe('эффекты камней: характеристика куба', () => {
  const stats: Stat[] = [...Array(13).fill('Strength'), ...Array(13).fill('Dexterity'), ...Array(12).fill('Stamina')];
  const me: FighterInput = { name: 'Я', blueprintId: 'bp-lobster', blockStats: stats, equipment: [null, null, null, null, null] };
  it('яд снижает вклад куба в характеристику на 70% на три хода', () => {
    const b = createBattle(1, me, generateOpponent(1));
    const p = b.player;
    const str = p.stats.Strength;
    const k = p.blocks.findIndex((x) => x.stat === 'Strength');
    applyEffect(b, p, 'poison', k);
    expect(p.stats.Strength).toBeCloseTo(str - 0.7);
    expect(p.effects.find((e) => e.id === 'poison')?.remaining).toBe(3);
    p.blocks[k].hp = p.blocks[k].maxHp = 3 * EFFECTS.poison.damagePerTick! + 1;
    for (let turn = 0; turn < 3; turn++) {
      b.next = 'player';
      step(b, { side: 'player', slot: null });
    }
    expect(p.effects.some((e) => e.id === 'poison')).toBe(false);
    expect(p.stats.Strength).toBeCloseTo(str);
  });
  it('лёд сохраняет характеристику куба; разбитый замёрзший куб теряет одно очко', () => {
    const b = createBattle(1, me, generateOpponent(1));
    const p = b.player;
    const dex = p.stats.Dexterity;
    const k = p.blocks.findIndex((x) => x.stat === 'Dexterity');
    applyEffect(b, p, 'freeze', k);
    expect(p.stats.Dexterity).toBeCloseTo(dex);
    expect(p.blocks[k]).toMatchObject({ hp: 1, maxHp: 1 });
    damageBlock(b, p, k, 1, 'attack');
    const events = step(b);
    expect(p.blocks[k].alive).toBe(false);
    expect(p.stats.Dexterity).toBeCloseTo(dex - 1);
    expect(events.some((e) => e.t === 'damage' && e.source === 'freeze')).toBe(false);
  });
  it.each([[60, 30], [20, 0]])('куб с %i прочности после оттаивания получает 30 урона', (before, after) => {
    const b = createBattle(1, me, generateOpponent(1));
    const p = b.player;
    const cube = p.blocks[0];
    const { maxHp } = cube;
    cube.hp = before;
    applyEffect(b, p, 'freeze', cube.index);
    applyEffect(b, p, 'freeze', cube.index);
    for (let remaining = 3; remaining > 0; remaining--) {
      expect(p.effects.find((e) => e.id === 'freeze')?.remaining).toBe(remaining);
      expect(cube).toMatchObject({ hp: 1, maxHp: 1 });
      const events = step(b, { side: 'player', slot: null });
      const damage = events.find((e) => e.t === 'damage' && e.source === 'freeze');
      if (remaining === 1) expect(damage).toMatchObject({ block: cube.index, damage: 30 });
      else expect(damage).toBeUndefined();
    }
    expect(cube).toMatchObject({ hp: after, maxHp, alive: after > 0 });
  });
  it('горение длится три хода и сохраняет лёд при наложении на замёрзший куб', () => {
    const b = createBattle(1, me, generateOpponent(1));
    const p = b.player;
    const cube = p.blocks[0];
    applyEffect(b, p, 'freeze', cube.index);
    applyEffect(b, p, 'burn', cube.index);
    expect(p.effects).toMatchObject([
      { id: 'freeze', block: cube.index, remaining: 3 },
      { id: 'burn', block: cube.index, remaining: 3 },
    ]);
    expect(cube).toMatchObject({ hp: 1, maxHp: 1 });
    expect(step(b, { side: 'player', slot: null })).toContainEqual(
      expect.objectContaining({ t: 'damage', source: 'burn', block: cube.index }),
    );
    expect(cube.alive).toBe(false);
  });
  it('удар разбил куб-цель — эффект переходит на соседний живой куб, а не пропадает', () => {
    const sword = { ...(getItem('rustySword') as EquipmentItem) };
    sword.ability = { ...sword.ability, effects: ['burn'] };
    const b = createBattle(1, { ...me, equipment: [sword, null, null, null, null] }, generateOpponent(1));
    b.player.disabled.push('Luck');
    b.enemy.disabled.push('Dexterity');
    step(b);
    expect(b.log.some((e) => e.t === 'break' && e.side === 'enemy')).toBe(true);
    const burn = b.log.find((e) => e.t === 'effect' && e.side === 'enemy' && e.effect === 'burn');
    expect(burn).toBeDefined();
    expect(burn && burn.t === 'effect' && burn.block !== null && b.enemy.blocks[burn.block].alive).toBe(true);
  });
});

describe('камни в луте', () => {
  it('оружие побеждённого достаётся вместе с камнями', () => {
    const sword = { ...(getItem('rustySword') as EquipmentItem), itemLevel: 2, gemSlots: 1, gems: ['fireGem'] };
    const loot = enemyLoot([sword, null], [], []);
    expect(loot[0]).toMatchObject({ itemId: 'rustySword', level: 2, cells: 1, gems: ['fireGem'] });
    expect((itemOf(loot[0]) as EquipmentItem).ability.effects).toEqual(['burn']);
  });
});

describe('название оружия по уровню', () => {
  it('ур. 1 — «Меч», ур. 2 — «Улучшенный меч», ур. 3 — «Сияющий меч»; род — по слову', () => {
    expect(itemOf({ itemId: 'rustySword' }).name).toBe('Меч');
    expect(itemOf({ itemId: 'rustySword', level: 2 }).name).toBe('Улучшенный меч');
    expect(itemOf({ itemId: 'rustySword', level: 3 }).name).toBe('Сияющий меч');
    expect(itemOf({ itemId: 'rustyClub', level: 2 }).name).toBe('Улучшенная булава');
    expect(itemOf({ itemId: 'rustySpear', level: 3 }).name).toBe('Сияющее копье');
  });
});
