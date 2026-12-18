import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, START, getBlueprint, getItem } from '../../data/catalog';
import { completeCraft, craftCost, craftFailure, craftRecipe, disassembleItem, disassembleMany, disassemblyRefund, disassemblyRefundOf, unlockBlueprint } from '../craft';
import { addItem } from '../state';
import { createInitialState } from '../state';
import type { Stat } from '../../data/types';
import { PARCHMENT_ID, addCubes as addCubesH, cubeCount, itemCount, type PlayerState as PS } from '../state';
/** Состояние с ровно n кубов в инвентаре. */
const withCubes = (st: PS, n: number): PS => addCubesH({ ...st, inventory: st.inventory.filter((e) => !e.itemId.startsWith('cube-')) }, n);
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
  it('меч вручную: −8 кубов, меч в инвентаре, чертёж записан в историю сборки', () => {
    const r = completeCraft(fresh(), getBlueprint('bp-sword'), { manual: true, maxStack })!;
    expect(cubeCount(r.state)).toBe(START.cubes - 8);
    expect(r.state.inventory.some((e) => e.itemId === 'rustySword')).toBe(true);
    expect(r.state.manuallyCrafted).toContain('bp-sword');
  });
  it('золотые детали чертежа II уровня списываются и дают оружие II уровня', () => {
    const bp = getBlueprint('bp-sword-2');
    expect(craftRecipe(bp)).toEqual({ steel: 5, wood: 1, gold: 4 });
    const s = fresh();
    expect(completeCraft(s, bp, { manual: true, maxStack })).toBeNull();
    const stocked = addItem(s, 'cube-gold', 4, 500);
    const out = completeCraft(stocked, bp, { manual: true, maxStack })!;
    expect(out.result).toMatchObject({ kind: 'item', itemId: 'rustySword', level: 2 });
    expect(out.state.inventory.find((e) => e.itemId === 'rustySword')).toMatchObject({ level: 2 });
    expect(itemCount(out.state, 'cube-gold')).toBe(0);
    expect(itemCount(out.state, 'cube-steel')).toBe(itemCount(s, 'cube-steel') - 5);
    expect(out.state.manuallyCrafted).not.toContain('bp-sword');
  });

  it('старый запрос автосборки отклоняется и после ручной сборки чертежа', () => {
    const bp = getBlueprint('bp-sword');
    const built = completeCraft(fresh(), bp, { manual: true, maxStack })!.state;
    expect(completeCraft(built, bp, { manual: false, maxStack })).toBeNull();
  });
  it.each([
    ['bp-lobster', 'Лобстер', 38],
    ['bp-gorilla', 'Горилла', 42],
  ] as const)('%s: ручная сборка выдаёт бойца с именем по умолчанию', (id, name, size) => {
    const bp = getBlueprint(id);
    expect(completeCraft(fresh(), bp, { manual: true, maxStack })).toBeNull();
    const opts = { manual: true, maxStack, blockStats: allStr(size) };
    const r = completeCraft(fresh(), bp, opts)!;
    expect(cubeCount(r.state)).toBe(START.cubes - size);
    const c = r.state.characters[0];
    expect(c).toMatchObject({ uid: expect.any(String), name: `${name} 1`, blueprintId: id, blockStats: allStr(size), brokenBlocks: [], equipment: [null, null, null, null, null], rucksack: { itemId: 'pouch' }, bag: [] });
    expect(r.result).toEqual({ kind: 'character', blueprintId: id, charUid: c.uid });
    const r2 = completeCraft(r.state, bp, opts)!;
    expect(r2.state.characters.map((x) => x.name)).toEqual([`${name} 1`, `${name} 2`]);
  });
  it.each([
    ['fireGem', 'burn', 'fire'],
    ['iceGem', 'freeze', 'ice'],
    ['poisonGem', 'poison', 'poison'],
  ] as const)('%s разбирается на 4 куба своей сущности, сборка недоступна с полным запасом', (itemId, variantKey, essence) => {
    const bp = getBlueprint('bp-gem');
    const materialId = `cube-${essence}`;
    const stocked = addItem(fresh(), materialId, bp.blocks.length, 500);
    const options = { manual: true, maxStack, variantKey };
    expect(completeCraft(stocked, bp, options)).toBeNull();
    expect(craftFailure(stocked, bp, options)).toMatch(/недоступен/);
    expect(craftRecipe(bp, variantKey)).toEqual({ [essence]: bp.blocks.length });

    const dropped = addItem(stocked, itemId, 1, 1);
    const stone = dropped.inventory.find((entry) => entry.itemId === itemId)!;
    const after = disassembleItem(dropped, stone.uid, blueprintOf)!;
    const refund = 4;
    expect(itemCount(after, itemId)).toBe(0);
    expect(itemCount(after, materialId)).toBe(bp.blocks.length + refund);
    expect(cubeCount(after)).toBe(cubeCount(stocked) + refund);
  });
  it.each(['Vial', 'Flask', 'Bottle'])('каждая сборка зелья %s выдаёт отдельный полный стак', (tier) => {
    const itemId = `restoreLuck${tier}`;
    const bp = getBlueprint(`bp-potion-${tier.toLowerCase()}`);
    const initial = addItem(fresh(), itemId, 2, maxStack(itemId));
    const manual = completeCraft(initial, bp, { manual: true, variantKey: 'Luck', maxStack })!.state;
    const after = completeCraft(manual, bp, { manual: true, variantKey: 'Luck', maxStack })!.state;
    expect(after.inventory.filter(entry => entry.itemId === itemId).map(entry => entry.count)).toEqual([2, 5, 5]);
    expect(cubeCount(after)).toBe(cubeCount(initial) - 2 * craftCost(bp));
  });
  it('не хватает кубов — ничего не меняется', () => {
    const s = fresh();
    const poor = { ...s, inventory: s.inventory.filter((entry) => entry.itemId !== 'cube-steel') };
    expect(cubeCount(poor)).toBeGreaterThan(8);
    expect(completeCraft(poor, getBlueprint('bp-sword'), { manual: true, maxStack })).toBeNull();
  });
});

describe('причина отказа', () => {
  it('совпадает с completeCraft', () => {
    const sword = getBlueprint('bp-sword');
    expect(craftFailure(fresh(), sword, { manual: true, maxStack })).toBeNull();
    expect(craftFailure(withCubes(fresh(), 3), sword, { manual: true, maxStack })).toMatch(/Не хватает: .*Куб стали/);
    expect(completeCraft(withCubes(fresh(), 3), sword, { manual: true, maxStack })).toBeNull();
    expect(craftFailure(fresh(), sword, { manual: false, maxStack })).toMatch(/вручную/);
    const holes = allStr(38);
    delete (holes as Array<Stat | undefined>)[5];
    expect(craftFailure(fresh(), getBlueprint('bp-lobster'), { manual: true, maxStack, blockStats: holes })).toMatch(/характеристика/);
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
  it('зелийный стак разбирается целиком, возврат зависит от остатка', () => {
    const s = addItem(fresh(), 'restoreStrengthFlask', 3, 5);
    const stack = s.inventory.find((e) => e.itemId.startsWith('restore'))!;
    const after = disassembleItem(s, stack.uid, blueprintOf)!;
    expect(after.inventory.some((e) => e.uid === stack.uid)).toBe(false);
    expect(cubeCount(after)).toBe(cubeCount(s) + 3);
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
      disassemblyRefund(craftCost(bpOf('rustySword')!)) + disassemblyRefund(craftCost(bpOf('rustyAxe')!)) + disassemblyRefund(craftCost(bpOf(vials.itemId)!));
    expect(disassemblyRefundOf(s, [sword, axe, vials.uid], bpOf)).toBe(expected);
    const out = disassembleMany(s, [sword, axe, vials.uid], bpOf)!;
    expect(cubeCount(out)).toBe(cubeCount(s) + expected);
    expect(out.inventory.some((e) => [sword, axe, vials.uid].includes(e.uid))).toBe(false);
    expect(out.inventory.filter((e) => !e.itemId.startsWith('cube-')).length).toBe(s.inventory.filter((e) => !e.itemId.startsWith('cube-')).length - 3);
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

  it.each([
    ['bp-axe', 'bp-axe-2'],
    ['bp-pouch', 'bp-rucksack'],
    ['bp-potion-vial', 'bp-potion-flask'],
    ['bp-waran', 'bp-lobster'],
    ['bp-lobster', 'bp-gorilla'],
  ])('для %s → %s сначала требуется предыдущий чертёж', (previous, next) => {
    const before = start();
    before.unlockedBlueprints = before.unlockedBlueprints.filter((id) => id !== previous);
    expect(unlockBlueprint(before, next)).toBeNull();
    expect(itemCount(before, PARCHMENT_ID)).toBe(2);
    const after = unlockBlueprint(unlockBlueprint(before, previous)!, next)!;
    expect(after.unlockedBlueprints).toContain(next);
    expect(itemCount(after, PARCHMENT_ID)).toBe(0);
  });

  it('в старом сохранении открытое звено сохраняется и даёт доступ к следующему', () => {
    const before = { ...start(), unlockedBlueprints: ['bp-axe-2'] };
    const stocked = addItem(before, 'cube-gold', 9, 500);
    expect(completeCraft(stocked, getBlueprint('bp-axe-2'), { manual: true, maxStack })).not.toBeNull();
    expect(unlockBlueprint(before, 'bp-axe-3')?.unlockedBlueprints).toContain('bp-axe-3');
  });
});
