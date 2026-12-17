import { describe, expect, it } from 'vitest';
import { START, BLUEPRINTS, getBlueprint, getItem } from '../../data/catalog';
import type { CharacterBlueprint, Stat } from '../../data/types';
import {
  endRun, equipFromBag, finishFight, forfeitIfInBattle,
  markInBattle, startRun, stowToBag, SERIES_RETRIES, retriesLeft, surrenderRun, drinkPotion, enemyLoot, takeLoot,
  rankedArenaUnlocked, seriesRetries, setSeriesRetries,
} from '../arena';
import { discardFromBag, equip, moveInBag, putInBag } from '../character';
import { completeCraft } from '../craft';
import { WHETSTONE_ID, addItem, createInitialState, type PlayerState } from '../state';

const maxStack = (id: string) => { const it = getItem(id); return 'maxStack' in it ? it.maxStack : 1; };
const lobster = getBlueprint('bp-lobster') as CharacterBlueprint;
const stats38 = (): Stat[] => [...Array(13).fill('Strength'), ...Array(13).fill('Dexterity'), ...Array(12).fill('Stamina')];

/** Лобстер с мечом, щитом, улучшенным рюкзаком и точильными камнями в ячейке. */
function ready(): { s: PlayerState; uid: string } {
  let s = createInitialState({ ...START, unlockAllBlueprints: true }, BLUEPRINTS.map((b) => b.id), maxStack);
  s = completeCraft(s, lobster, { manual: true, maxStack, blockStats: stats38() })!.state;
  for (const id of ['rustySword', 'rustyAxe', 'reflectionArtifact']) s = addItem(s, id, 1, 1);
  s = addItem(s, WHETSTONE_ID, 2, maxStack(WHETSTONE_ID));
  const uid = s.characters[0].uid;
  const c = s.characters[0];
  const consumables = [...c.consumables];
  consumables[0] = { uid: 'flask', itemId: 'restoreStrengthFlask', count: 5 };
  s = { ...s, characters: [{ ...c, rucksack: { uid: 'bag-equipped', itemId: 'rucksack' }, consumables }] };
  const inv = (id: string) => s.inventory.find((e) => e.itemId === id)!.uid;
  s = equip(s, uid, 0, inv('rustySword'))!;
  s = equip(s, uid, 2, inv('reflectionArtifact'))!;
  s = putInBag(s, uid, 0, inv(WHETSTONE_ID))!;
  s = putInBag(s, uid, 1, inv('rustyAxe'))!;
  return { s, uid };
}

const win = (broken: number[], _items: string[] = []) => ({ win: true, brokenBlocks: broken, enemyBroken: 22, seed: 7 });

describe('серия арены', () => {
  it('открывает рейтинговую арену на 20-й отдельной победе над ботом, включая победы внутри серии', () => {
    const { s, uid } = ready();
    const run = startRun({ ...s, botVictories: 18 }, uid, 7, 3)!;
    const first = finishFight(markInBattle(run)!, win([]))!.state;
    expect(first.botVictories).toBe(19);
    expect(rankedArenaUnlocked(first)).toBe(false);
    const retry = finishFight(markInBattle(first)!, { ...win([]), win: false })!.state;
    expect(retry.botVictories).toBe(19);
    const second = finishFight(markInBattle(retry)!, win([]))!.state;
    expect(second.botVictories).toBe(20);
    expect(second.arenaRun?.fight).toBe(3);
    expect(rankedArenaUnlocked(endRun(second))).toBe(true);
    const ended = finishFight(markInBattle(second)!, win([]))!.state;
    expect(ended.botVictories).toBe(21);
    expect(ended.arenaRun).toBeNull();
  });
  it('победа: свой боец сохраняет поломки, разбитые кубы противника можно забрать в рюкзак', () => {
    const { s, uid } = ready();
    let st = startRun(s, uid, undefined, 3)!;
    st = markInBattle(st)!;
    const out = finishFight(st, win([0, 1, 2]))!;
    const c = out.state.characters[0];
    expect(c.brokenBlocks).toEqual([0, 1, 2]);
    expect(c.bag.filter(Boolean)).toHaveLength(2);
    expect(out.state.arenaRun).toMatchObject({ fight: 2, wins: 1, inBattle: false });
    const loot = enemyLoot([{ id: 'rustyDagger', itemLevel: 7 }, null], [{ itemId: 'restoreStrengthFlask', count: 2 }], [...Array<Stat>(22).fill('Armor'), 'Strength']);
    expect(loot).toEqual([
      { itemId: 'rustyDagger', count: 1, level: 7 },
      { itemId: 'cube-Armor', count: 22 },
      { itemId: 'cube-Strength', count: 1 },
    ]);
    // кинжал — в ячейку 4, с уровнем экземпляра; зелья в лут не попадают
    let r = takeLoot(out.state, uid, loot[0], 3)!;
    expect(r.left).toBe(0);
    expect(r.state.characters[0].bag[3]).toMatchObject({ itemId: 'rustyDagger', level: 7 });
    // Кубы без указания ячейки докладываются в существующую стопку.
    r = takeLoot(r.state, uid, { itemId: 'cube-Armor', count: 2 }, 4)!;
    r = takeLoot(r.state, uid, loot[1])!;
    expect(r.state.characters[0].bag[4]).toMatchObject({ itemId: 'cube-Armor', count: 24 });
    // в занятую чужим предметом ячейку — нельзя
    expect(takeLoot(r.state, uid, loot[1], 3)).toBeNull();
    const done = endRun(r.state);
    expect(done.arenaRun).toBeNull();
    expect(done.characters[0].bag[4]).toMatchObject({ itemId: 'cube-Armor', count: 24 });
  });

  it('поражение с ботами сохраняет бойца, снаряжение и содержимое рюкзака', () => {
    const { s, uid } = ready();
    let st = startRun(s, uid, undefined, 3)!;
    st = finishFight(st, win([]))!.state;
    st = { ...st, arenaRun: { ...st.arenaRun!, retriesUsed: SERIES_RETRIES } }; // повторы кончились
    const out = finishFight(markInBattle(st)!, { win: false, brokenBlocks: [5], enemyBroken: 3, seed: 1 })!;
    const c = out.state.characters[0];
    expect(c.equipment).toEqual(s.characters[0].equipment);
    expect(c.rucksack).toEqual(s.characters[0].rucksack);
    expect(c.bag).toEqual(s.characters[0].bag);
    expect(out.lostCharacter).toBeUndefined();
    expect(out.state.arenaRun).toBeNull();
    expect(c.brokenBlocks).toEqual([]);
  });

  it('перезагрузка посреди боя — проигранный бой: тратит повтор, без повторов — поражение', () => {
    const { s, uid } = ready();
    const st = forfeitIfInBattle(markInBattle(startRun(s, uid)!)!);
    expect(st.arenaRun).toMatchObject({ fight: 1, inBattle: false, retriesUsed: 1 });
    expect(st.characters[0].rucksack?.itemId).toBe('rucksack');
    const none = { ...st, arenaRun: { ...st.arenaRun!, retriesUsed: SERIES_RETRIES } };
    const lost = forfeitIfInBattle(markInBattle(none)!);
    expect(lost.arenaRun).toBeNull();
    expect(lost.characters[0].rucksack?.itemId).toBe('rucksack');
  });

  it(`повторы: ${SERIES_RETRIES} на всю серию — тот же противник, боец как до боя, ничего не пропадает; сдаться — поражение`, () => {
    const { s, uid } = ready();
    let st = startRun(s, uid, 42, 3)!;
    st = finishFight(markInBattle(st)!, win([1]))!.state; // бой 1 выигран, разбит куб 1
    const opp = st.arenaRun!.opp;
    for (let k = 1; k <= SERIES_RETRIES; k++) {
      const out = finishFight(markInBattle(st)!, { win: false, brokenBlocks: [1, 2, 3], enemyBroken: 0, seed: k })!;
      expect(out.retry).toBe(true);
      expect(out.lostCharacter).toBeUndefined();
      expect(out.state.arenaRun).toMatchObject({ fight: 2, wins: 1, inBattle: false, retriesUsed: k, opp });
      expect(out.state.characters[0].brokenBlocks).toEqual([1]);
      expect(retriesLeft(out.state.arenaRun)).toBe(SERIES_RETRIES - k);
      st = out.state;
    }
    const last = finishFight(markInBattle(st)!, { win: false, brokenBlocks: [1, 2], enemyBroken: 0, seed: 9 })!;
    expect(last.retry).toBeUndefined();
    expect(last.state.arenaRun).toBeNull();
    expect(last.state.characters[0].brokenBlocks).toEqual([]);
    // сдаться можно и с оставшимися повторами
    const fresh = finishFight(markInBattle(startRun(ready().s, uid)!)!, { win: false, brokenBlocks: [], enemyBroken: 0, seed: 1 })!;
    const sur = surrenderRun(fresh.state)!;
    expect(sur.state.arenaRun).toBeNull();
    expect(sur.lostCharacter).toBeUndefined();
    expect(sur.state.characters[0].bag).toEqual(s.characters[0].bag);
    expect(sur.state.characters[0].equipment).toEqual(s.characters[0].equipment);
  });

  it('до первого боя бойца можно переодеть, но не сменить; противник зафиксирован', () => {
    const { s, uid } = ready();
    const st = startRun(s, uid, 42)!;
    expect(st.arenaRun!.opp).toMatchObject({ seed: 42, level: 1 });
    expect(st.arenaRun!.opp!.draws!.length).toBeGreaterThan(0); // бот выбран из мешков, броски записаны
    expect(startRun(st, uid, 99)!.arenaRun!.opp!.seed).toBe(42); // повторный вход — тот же противник
    const other = completeCraft(st, lobster, { manual: true, maxStack, blockStats: stats38() })!.state;
    expect(startRun(other, other.characters[1].uid)).toBeNull(); // другой боец — нельзя
    expect(equip(addItem(st, 'rustyClub', 1, 1), uid, 1, addItem(st, 'rustyClub', 1, 1).inventory.find((e) => e.itemId === 'rustyClub')!.uid)).not.toBeNull();
  });

  it('в серии снаряжение из инвентаря не меняется, только из рюкзака', () => {
    const { s, uid } = ready();
    let st = finishFight(startRun(s, uid, undefined, 3)!, win([], []))!.state; // после первой победы — замок
    st = addItem(st, 'rustyClub', 1, 1);
    expect(equip(st, uid, 1, st.inventory.find((e) => e.itemId === 'rustyClub')!.uid)).toBeNull();
    // топор из ячейки 1 в правую руку, затем меч из левой — в рюкзак
    st = equipFromBag(st, uid, 1, 1)!;
    expect(st.characters[0].equipment[1]?.itemId).toBe('rustyAxe');
    expect(st.characters[0].bag[1]).toBeNull();
    st = stowToBag(st, uid, 0)!;
    expect(st.characters[0].equipment[0]).toBeNull();
    expect(st.characters[0].bag.some((e) => e?.itemId === 'rustySword')).toBe(true);
    // артефакт в руку не встаёт
    expect(equipFromBag(st, uid, st.characters[0].bag.findIndex((e) => e?.itemId === 'rustySword'), 2)).toBeNull();
  });

  it('флакон чинит 5 кубов своей характеристики и расходует одно зелье', () => {
    const { s, uid } = ready();
    let st = finishFight(startRun(s, uid, undefined, 3)!, win([0, 1, 2, 3, 4, 30]))!.state; // 0–4 — сила, 30 — выносливость
    expect(drinkPotion(startRun(s, uid)!, uid, 'Strength')).toBeNull(); // целый боец — нечего чинить
    st = drinkPotion(st, uid, 'Strength')!;
    expect(st.characters[0].brokenBlocks).toEqual([30]);
    expect(st.characters[0].consumables[0]).toMatchObject({ itemId: 'restoreStrengthFlask', count: 4 });
    expect(st.characters[0].bag[0]?.count).toBe(2); // содержимое рюкзака не тратится
  });

  it('малое зелье чинит до 3 кубов с выбранного; после серии банки остаются израсходованными', () => {
    const { s, uid } = ready();
    const c = s.characters[0];
    const consumables = [...c.consumables];
    consumables[0] = { uid: 'vial', itemId: 'restoreStrengthVial', count: 2 };
    const st = { ...s, characters: [{ ...c, brokenBlocks: [0, 1, 2, 3], consumables }] };
    expect(drinkPotion(st, uid, 'Strength', 3)).toBeNull();
    const between = finishFight(startRun(st, uid, undefined, 3)!, win([0, 1, 2, 3]))!.state;
    expect(drinkPotion(markInBattle(between)!, uid, 'Strength', 3)).toBeNull();
    const after = drinkPotion(between, uid, 'Strength', 3)!;
    expect(after.characters[0].brokenBlocks).toEqual([2]);
    expect(after.characters[0].consumables[0]?.count).toBe(1);
    const inSeries = finishFight(markInBattle(after)!, win([0, 1]))!.state;
    expect(inSeries.characters[0].consumables[0]?.count).toBe(1);
    const empty = drinkPotion(inSeries, uid, 'Strength')!;
    expect(empty.characters[0].consumables[0]).toBeNull();
    expect(drinkPotion(empty, uid, 'Strength')).toBeNull();
    expect(endRun(empty).characters[0].consumables[0]).toBeNull();
  });

  it('досрочный выход восстанавливает бойца и сохраняет остаток зелий', () => {
    const { s, uid } = ready();
    const between = finishFight(startRun(s, uid, undefined, 3)!, win([0, 1, 2, 13]))!.state;
    const after = drinkPotion(between, uid, 'Strength')!;
    expect(after.characters[0].brokenBlocks).toEqual([13]);
    expect(endRun(after).characters[0]).toMatchObject({
      brokenBlocks: [], consumables: after.characters[0].consumables,
    });
  });
});

describe('после победы', () => {

  it('сразу выбирается новый противник', () => {
    const { s, uid } = ready();
    const st = markInBattle(startRun(s, uid, 1, 3)!)!;
    const out = finishFight(st, { win: true, brokenBlocks: [], enemyBroken: 0, seed: 3 })!;
    expect(out.state.arenaRun!.opp!.seed).not.toBe(1);
  });
});

describe('рюкзак: перетаскивание между ячейками', () => {
  it('в пустую — переезд, на другое — обмен, на тот же ресурс — докладывается; в серии тоже можно', () => {
    const { s, uid } = ready(); // 0 — 2 точильных камня, 1 — топор
    let st = moveInBag(s, uid, 1, 4)!;
    expect(st.characters[0].bag[1]).toBeNull();
    expect(st.characters[0].bag[4]?.itemId).toBe('rustyAxe');
    st = moveInBag(st, uid, 0, 4)!;
    expect(st.characters[0].bag[0]?.itemId).toBe('rustyAxe');
    expect(st.characters[0].bag[4]).toMatchObject({ itemId: WHETSTONE_ID, count: 2 });
    st = addItem(st, WHETSTONE_ID, 99, maxStack(WHETSTONE_ID));
    st = putInBag(st, uid, 2, st.inventory.find((e) => e.itemId === WHETSTONE_ID)!.uid)!;
    st = moveInBag(st, uid, 2, 4)!; // 99 + 2, стопка до 100: в 4 — 100, в 2 — 1
    expect(st.characters[0].bag[4]?.count).toBe(100);
    expect(st.characters[0].bag[2]?.count).toBe(1);
    expect(moveInBag(st, uid, 3, 0)).toBeNull(); // из пустой — нечего
    const inSeries = finishFight(markInBattle(startRun(st, uid, undefined, 3)!)!, win([], []))!.state;
    expect(moveInBag(inSeries, uid, 0, 3)).not.toBeNull();
  });
});

describe('выбросить из рюкзака', () => {
  it('ячейка освобождается, выброшенное возвращается; можно и в серии', () => {
    const { s, uid } = ready();
    const inSeries = finishFight(markInBattle(startRun(s, uid, undefined, 3)!)!, win([], []))!.state;
    const r = discardFromBag(inSeries, uid, 1)!;
    expect(r.entry.itemId).toBe('rustyAxe');
    expect(r.state.characters[0].bag[1]).toBeNull();
    expect(discardFromBag(r.state, uid, 1)).toBeNull();
  });
});

describe('отладка', () => {
  it('лимит повторов переопределяется и возвращается к конфигу', () => {
    const run = { retriesUsed: 2 };
    setSeriesRetries(5);
    expect(seriesRetries()).toBe(5);
    expect(retriesLeft(run)).toBe(3);
    setSeriesRetries(0);
    expect(retriesLeft(run)).toBe(0);
    setSeriesRetries(null);
    expect(seriesRetries()).toBe(SERIES_RETRIES);
  });

});
