import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, START, getBlueprint, getItem } from '../../data/catalog';
import { canAutoCraft, completeCraft, craftCost, craftFailure, disassembleItem, disassembleMany, disassemblyRefund, disassemblyRefundOf, unlockBlueprint } from '../craft';
import { addItem } from '../state';
import { createInitialState } from '../state';
import type { Stat } from '../../data/types';
import { CUBE_ID, PARCHMENT_ID, addCubes as addCubesH, cubeCount, itemCount, type PlayerState as PS } from '../state';
/** Состояние с ровно n кубов в инвентаре. */
const withCubes = (st: PS, n: number): PS => addCubesH({ ...st, inventory: st.inventory.filter((e) => e.itemId !== CUBE_ID) }, n);
const allStr = (n: number): Stat[] => Array.from({ length: n }, () => 'Strength');

const maxStack = (id: string) => {
  const i = getItem(id);
  return i.kind === 'potion' ? i.maxStack : 1;
};
const fresh = () => createInitialState({ ...START, unlockAllBlueprints: true }, BLUEPRINTS.map((b) => b.id), maxStack);
const blueprintOf = (itemId: string) => {
  const id = getItem(itemId).blueprintId;
  return id ? getBlueprint(id) : undefined;
};

describe('крафт', () => {
  it('меч вручную: −8 кубов, меч в инвентаре, открыта автосборка', () => {
    const r = completeCraft(fresh(), getBlueprint('bp-sword'), { manual: true, maxStack })!;
    expect(cubeCount(r.state)).toBe(START.cubes - 8);
    expect(r.state.inventory.some((e) => e.itemId === 'rustySword')).toBe(true);
    expect(canAutoCraft(r.state, 'bp-sword')).toBe(true);
  });
  it('автосборка недоступна до первой ручной', () => {
    expect(completeCraft(fresh(), getBlueprint('bp-sword'), { manual: false, maxStack })).toBeNull();
  });
  it('лобстер: −38 кубов, сразу персонаж — имя по умолчанию, без снаряжения', () => {
    expect(completeCraft(fresh(), getBlueprint('bp-lobster'), { manual: true, maxStack })).toBeNull(); // без стат нельзя
    const r = completeCraft(fresh(), getBlueprint('bp-lobster'), { manual: true, maxStack, blockStats: allStr(38) })!;
    expect(cubeCount(r.state)).toBe(START.cubes - 38);
    const c = r.state.characters[0];
    expect(c).toMatchObject({ uid: expect.any(String), name: 'Лобстер 1', blueprintId: 'bp-lobster', blockStats: allStr(38), brokenBlocks: [], equipment: [null, null, null, null, null], rucksackLevel: 1, bag: [] });
    expect(r.result).toEqual({ kind: 'character', blueprintId: 'bp-lobster', charUid: c.uid });
    const r2 = completeCraft(r.state, getBlueprint('bp-lobster'), { manual: true, maxStack, blockStats: allStr(38) })!;
    expect(r2.state.characters.map((x) => x.name)).toEqual(['Лобстер 1', 'Лобстер 2']);
  });
  it('зелья, рюкзаки и наградные камни нельзя собрать по скрытым чертежам', () => {
    for (const id of ['bp-potion-vial', 'bp-potion-flask', 'bp-pouch', 'bp-rucksack', 'bp-rucksack-large', 'bp-rucksack-huge', 'bp-gem']) {
      expect(completeCraft(fresh(), getBlueprint(id), { manual: true, maxStack, variantKey: 'Luck' }), id).toBeNull();
      expect(craftFailure(fresh(), getBlueprint(id), { manual: true, maxStack, variantKey: 'Luck' }), id).toMatch(/недоступен/);
    }
  });
  it('не хватает кубов — ничего не меняется', () => {
    const poor = withCubes(fresh(), 7);
    expect(completeCraft(poor, getBlueprint('bp-sword'), { manual: true, maxStack })).toBeNull();
  });
});

describe('причина отказа', () => {
  it('совпадает с completeCraft', () => {
    const sword = getBlueprint('bp-sword');
    expect(craftFailure(fresh(), sword, { manual: true, maxStack })).toBeNull();
    expect(craftFailure(withCubes(fresh(), 3), sword, { manual: true, maxStack })).toBe('Не хватает 5 куб.');
    expect(completeCraft(withCubes(fresh(), 3), sword, { manual: true, maxStack })).toBeNull();
    expect(craftFailure(fresh(), sword, { manual: false, maxStack })).toMatch(/Автосборка/);
    const holes = allStr(38);
    delete (holes as Array<Stat | undefined>)[5];
    expect(craftFailure(fresh(), getBlueprint('bp-lobster'), { manual: true, maxStack, blockStats: holes })).toMatch(/стата/);
    expect(completeCraft(fresh(), getBlueprint('bp-lobster'), { manual: true, maxStack, blockStats: holes })).toBeNull();
  });
});

describe('разборка', () => {
  it('половина кубов вниз: меч 8 → 4, лобстер 38 → 19, нож 19 → 9', () => {
    expect(disassemblyRefund(8)).toBe(4);
    expect(disassemblyRefund(38)).toBe(19);
    expect(disassemblyRefund(19)).toBe(9);
  });
  it('предмет из инвентаря: −1 штука, +половина кубов', () => {
    const s = completeCraft(fresh(), getBlueprint('bp-sword'), { manual: true, maxStack })!.state;
    const sword = s.inventory.find((e) => e.itemId === 'rustySword')!;
    const after = disassembleItem(s, sword.uid, blueprintOf)!;
    expect(cubeCount(after)).toBe(cubeCount(s) + 4);
    expect(after.inventory.some((e) => e.uid === sword.uid)).toBe(false);
  });
  it('из стопки зелий разбирается одна штука', () => {
    const s = addItem(fresh(), 'restoreStrengthVial', 5, 10);
    const stack = s.inventory.find((e) => e.itemId.startsWith('restore'))!;
    const after = disassembleItem(s, stack.uid, blueprintOf)!;
    expect(after.inventory.find((e) => e.uid === stack.uid)?.count).toBe(stack.count - 1);
    expect(cubeCount(after)).toBe(cubeCount(s) + 1); // малый флакон: 3 → 1
  });
});

describe('разборка нескольких', () => {
  const bpOf = (id: string) => {
    const b = getItem(id).blueprintId;
    return b ? getBlueprint(b) : undefined;
  };
  it('разбирает выбранные записи целиком, стопки — все штуки, кубы — сумма половин', () => {
    let s = addItem(addItem(addItem(fresh(), 'rustySword', 1, 1), 'rustyAxe', 1, 1), 'restoreStrengthVial', 5, 10);
    const sword = s.inventory.find((e) => e.itemId === 'rustySword')!.uid;
    const axe = s.inventory.find((e) => e.itemId === 'rustyAxe')!.uid;
    const vials = s.inventory.find((e) => e.itemId === 'restoreStrengthVial')!;
    const expected =
      disassemblyRefund(craftCost(bpOf('rustySword')!)) + disassemblyRefund(craftCost(bpOf('rustyAxe')!)) + disassemblyRefund(craftCost(bpOf(vials.itemId)!)) * vials.count;
    expect(disassemblyRefundOf(s, [sword, axe, vials.uid], bpOf)).toBe(expected);
    const out = disassembleMany(s, [sword, axe, vials.uid], bpOf)!;
    expect(cubeCount(out)).toBe(cubeCount(s) + expected);
    expect(out.inventory.some((e) => [sword, axe, vials.uid].includes(e.uid))).toBe(false);
    expect(out.inventory.filter((e) => e.itemId !== CUBE_ID).length).toBe(s.inventory.filter((e) => e.itemId !== CUBE_ID).length - 3);
    expect(disassembleMany(s, ['nope'], bpOf)).toBeNull();
    s = out;
  });
});

describe('закрытые чертежи', () => {
  const start = () => createInitialState(START, BLUEPRINTS.map((b) => b.id), maxStack);
  it('с начала открыты только варан и меч', () => {
    expect(start().unlockedBlueprints).toEqual(['bp-waran', 'bp-sword']);
    expect(completeCraft(start(), getBlueprint('bp-axe'), { manual: true, maxStack })).toBeNull();
    expect(unlockBlueprint(start(), 'bp-potion-flask')).toBeNull();
  });
  it('два стартовых пергамента открывают два чертежа', () => {
    const opened = unlockBlueprint(start(), 'bp-axe')!;
    expect(opened.unlockedBlueprints).toContain('bp-axe');
    expect(itemCount(opened, PARCHMENT_ID)).toBe(1);
    expect(completeCraft(opened, getBlueprint('bp-axe'), { manual: true, maxStack })).not.toBeNull();
    const second = unlockBlueprint(opened, 'bp-dagger')!;
    expect(second.unlockedBlueprints).toContain('bp-dagger');
    expect(itemCount(second, PARCHMENT_ID)).toBe(0);
    expect(unlockBlueprint(second, 'bp-hammer')).toBeNull();
  });
});
