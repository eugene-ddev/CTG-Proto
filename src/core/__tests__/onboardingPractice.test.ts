import { expect, it } from 'vitest';
import { BLUEPRINTS, START, maxStackOf } from '../../data/catalog';
import { applyAction } from '../actions';
import { createOnboardingBattleV1 } from '../onboardingBattle';
import { initializePractice, practiceInventoryEntry, practiceTrophyCell, practiceWeapons } from '../onboardingPractice';
import { addItem, createInitialState, cubeCount, itemCount, normalizeState, type PlayerState } from '../state';

const ctx = { now: 1_800_000_000_000, seed: 903 };
const restore = (s: PlayerState) => initializePractice(normalizeState(s));
const call = (s: PlayerState, name: string, ...args: unknown[]) => applyAction(s, name, args, ctx);
function act(s: PlayerState, name: string, ...args: unknown[]): PlayerState {
  const updated = call(s, name, ...args);
  expect(updated, name).not.toBeNull();
  return restore(JSON.parse(JSON.stringify(updated)));
}

// Сохранение после третьего этапа. В нём нет UID победителя или журналов практики.
function oldWinner(): PlayerState {
  const s = createInitialState(START, BLUEPRINTS.map(b => b.id), maxStackOf);
  const c = createOnboardingBattleV1().player;
  c.uid = 'winner';
  c.equipment[0] = { uid: 'gift', itemId: 'rustySword', cells: 1, gems: ['fireGem'] };
  c.bag = [
    { uid: 'kit', itemId: 'jewelerKit', count: 1 },
    { uid: 'old-sword', itemId: 'rustySword', count: 1 },
    { uid: 'rune', itemId: 'doubleDamageArtifact', count: 1 },
  ];
  return { ...s, characters: [c], onboarding: { ...s.onboarding!, modules: { ...s.onboarding!.modules, battle: 'completed' } } };
}

it('осмотр требует перенесённый трофей победителя, включая обмен ячейки и выгрузку всего рюкзака', () => {
  const s = restore(addItem(oldWinner(), 'doubleDamageArtifact', 1));
  const otherRune = s.inventory.find(e => e.itemId === 'doubleDamageArtifact')!;
  expect(call(s, 'onboardingInspectItem', otherRune.uid)).toBeNull();
  for (const moved of [act(s, 'takeFromBag', 'winner', 2), act(s, 'takeAllFromBag', 'winner'),
    act(s, 'putInBag', 'winner', 2, s.inventory[0].uid)]) {
    expect(moved.onboarding!.modules.inventory).toBe('inProgress');
    expect(call(moved, 'onboardingInspectItem', otherRune.uid)).toBeNull();
    const seen = act(moved, 'onboardingInspectItem', 'rune');
    expect(seen.onboarding!.modules.inventory).toBe('completed');
    expect(act(seen, 'onboardingInspectItem', 'rune')).toEqual(seen);
  }
});

it('проверяет осмотр стопки, в которую попал запасной набор при переносе', () => {
  const old = addItem(oldWinner(), 'jewelerKit', 1, 100);
  old.characters[0].bag[2] = null;
  const kit = old.inventory.find(e => e.itemId === 'jewelerKit')!;
  const s = restore(old);
  expect(call(s, 'onboardingInspectItem', kit.uid)).toBeNull();
  const moved = act(s, 'takeFromBag', 'winner', 0);
  expect(itemCount(moved, 'jewelerKit')).toBe(2);
  expect(act(moved, 'onboardingInspectItem', kit.uid).onboarding!.modules.inventory).toBe('completed');
});

it('переносит уже перемещённый трофей и освоенный чертёж из старого профиля без повторного расхода', () => {
  const old = oldWinner();
  const rune = old.characters[0].bag[2]!;
  old.characters[0].bag[2] = null;
  old.inventory.push(rune);
  old.unlockedBlueprints.push('bp-axe');
  old.manuallyCrafted.push('bp-axe');
  const s = restore(old);
  expect(s.onboarding!.modules).toMatchObject({ inventory: 'inProgress', craft: 'completed', blueprints: 'pending' });
  expect(act(s, 'onboardingInspectItem', rune.uid).onboarding!.modules.inventory).toBe('completed');
  const chosen = act(s, 'onboardingChooseBlueprint', 'bp-axe');
  expect(chosen.onboarding!.modules.blueprints).toBe('completed');
  expect(act(chosen, 'onboardingChooseBlueprint', 'bp-axe')).toEqual(chosen);
  expect(chosen.inventory).toEqual(old.inventory);
});

it('открывает топор штатной покупкой, засчитывает только успешную ручную сборку цели', () => {
  const s = restore(oldWinner());
  expect(call(s, 'onboardingChooseBlueprint', 'bp-axe')).toBeNull();
  expect(call(s, 'onboardingChooseBlueprint', 'bp-waran')).toBeNull();
  const unlocked = act(s, 'unlockBlueprint', 'bp-axe');
  expect(itemCount(unlocked, 'parchment')).toBe(itemCount(s, 'parchment') - 1);
  expect(unlocked.onboarding!.modules.blueprints).not.toBe('completed');
  expect(call(unlocked, 'unlockBlueprint', 'bp-axe')).toBeNull();
  const chosen = act(unlocked, 'onboardingChooseBlueprint', 'bp-axe');
  expect(chosen.onboarding!.practice?.blueprintId).toBe('bp-axe');
  const other = act(chosen, 'craft', { blueprintId: 'bp-sword', manual: true });
  expect(other.onboarding!.modules.craft).not.toBe('completed');
  expect(call(other, 'craft', { blueprintId: 'bp-axe', manual: false })).toBeNull();
  expect(call({ ...other, inventory: [] }, 'craft', { blueprintId: 'bp-axe', manual: true })).toBeNull();
  for (const source of [chosen, unlocked]) {
    const made = act(source, 'craft', { blueprintId: 'bp-axe', manual: true });
    expect(made.onboarding!.modules.craft).toBe('completed');
    expect(cubeCount(made)).toBe(cubeCount(source) - 9);
    expect(itemCount(made, 'rustyAxe')).toBe(1);
    expect(made.manuallyCrafted).toContain('bp-axe');
  }
});

it('без пергамента фиксирует открытый запасной чертёж даже после получения пергамента', () => {
  const old = oldWinner();
  const s = restore({ ...old, inventory: old.inventory.filter(e => e.itemId !== 'parchment') });
  const chosen = act(s, 'onboardingChooseBlueprint', 'bp-sword');
  const made = act(addItem(chosen, 'parchment'), 'craft', { blueprintId: 'bp-sword', manual: true });
  expect(made.onboarding!.modules.craft).toBe('completed');
  expect(call(made, 'onboardingPrepareAssembly', 'winner')).toBeNull();
  const empty = act(made, 'takeFromBag', 'winner', 1);
  const packed = act(empty, 'putInBag', 'winner', 1, made.inventory.find(e => e.itemId === 'rustySword')!.uid);
  expect(act(packed, 'onboardingPrepareAssembly', 'winner').onboarding!.practice?.assemblyPrepared).toBe(true);
});

it('засчитывает обе раскладки только при старте первого обычного PvE на один бой тем же бойцом', () => {
  const s = restore(oldWinner());
  const made = act(act(s, 'unlockBlueprint', 'bp-axe'), 'craft', { blueprintId: 'bp-axe', manual: true });
  expect(call(made, 'onboardingPrepareAssembly', 'winner')).toBeNull();
  const stored = act(made, 'putInBag', 'winner', 1, made.inventory.find(e => e.itemId === 'rustyAxe')!.uid);
  const prepared = act(stored, 'onboardingPrepareAssembly', 'winner');
  expect(prepared.onboarding!.modules.assembly).toBe('inProgress');
  expect(call(prepared, 'onboardingPrepareAssembly', 'other')).toBeNull();
  const other = { ...prepared.characters[0], uid: 'other' };
  const otherRun = act({ ...prepared, characters: [...prepared.characters, other] }, 'startRun', 'other', 1);
  const longRun = act(prepared, 'startRun', 'winner', 3);
  const noAlt = act(prepared, 'takeFromBag', 'winner', 1);
  const single = act(prepared, 'startRun', 'winner', 1);
  for (const wrong of [otherRun, longRun, act(noAlt, 'startRun', 'winner', 1), act(stored, 'startRun', 'winner', 1),
    { ...single, arenaRun: { ...single.arenaRun!, mode: 'players' as const } },
    { ...single, arenaRun: { ...single.arenaRun!, retriesUsed: 1 } }]) {
    const started = act(wrong, 'startFight');
    expect(started.arenaRun?.inBattle).toBe(true);
    expect(started.onboarding!.modules.assembly).not.toBe('completed');
  }
  for (const ready of [single, act(single, 'equipFromBag', 'winner', 1, 0)]) {
    const started = act(ready, 'startFight');
    expect(started.onboarding!.modules.assembly).toBe('completed');
    expect(started.onboarding!.practice?.fightSeed).toBe(903);
    expect(started.arenaRun?.battleSeed).toBe(903);
    expect(call(started, 'startFight')).toBeNull();
  }
});

it('после пропуска и при потере победителя обычные действия остаются доступны', () => {
  const s = restore(oldWinner());
  const noWinner = { ...s, characters: [{ ...s.characters[0], uid: 'another-waran' }] };
  expect(call(noWinner, 'onboardingPrepareAssembly', 'another-waran')).toBeNull();
  expect(act(act(noWinner, 'startRun', 'another-waran', 1), 'startFight').onboarding!.modules.assembly).toBe('pending');
  const skipped = act(s, 'onboardingSkip');
  const made = act(act(skipped, 'unlockBlueprint', 'bp-axe'), 'craft', { blueprintId: 'bp-axe', manual: true });
  expect(made.onboarding).toEqual(skipped.onboarding);
});

it('определяет точную ячейку взятой руны среди двух экземпляров одной модели', () => {
  const s = restore(addItem(oldWinner(), 'doubleDamageArtifact', 1));
  const otherRune = s.inventory.find(e => e.itemId === 'doubleDamageArtifact')!;
  const twoRunes = act(s, 'putInBag', 'winner', 0, otherRune.uid);
  expect(practiceTrophyCell(twoRunes)).toBe(2);
  const moved = act(twoRunes, 'takeFromBag', 'winner', 2);
  expect(practiceTrophyCell(moved)).toBe(-1);
  expect(practiceInventoryEntry(moved)?.uid).toBe('rune');
});

it('при прямом действии над старым профилем восстанавливает те же UID и перенос, что и при загрузке', () => {
  const old = oldWinner();
  const direct = call(old, 'takeAllFromBag', 'winner')!;
  const loaded = call(restore(old), 'takeAllFromBag', 'winner')!;
  expect(direct).toEqual(loaded);
  expect(practiceWeapons(loaded).swordUid).toBe('gift');
});
