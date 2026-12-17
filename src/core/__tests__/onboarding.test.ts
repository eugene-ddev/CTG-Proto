import { expect, it } from 'vitest';
import { BLUEPRINTS, START, maxStackOf } from '../../data/catalog';
import { applyAction, stateHash } from '../actions';
import { forfeitIfInBattle } from '../arena';
import { createOnboardingBattleV1 } from '../onboardingBattle';
import { loadState } from '../save';
import { addItem, createInitialState, cubeCount, itemCount, normalizeState, type PlayerState } from '../state';

const fresh = () => createInitialState(START, BLUEPRINTS.map(b => b.id), maxStackOf);
const reload = (s: PlayerState): PlayerState => normalizeState(JSON.parse(JSON.stringify(s)));
const ctx = { now: 1_800_000_000_000, seed: 903 };
const call = (s: PlayerState, name: string, ...args: unknown[]) => applyAction(s, name, args, ctx);
function act(s: PlayerState, name: string, ...args: unknown[]) {
  const updated = call(s, name, ...args);
  expect(updated, name).not.toBeNull();
  return reload(updated!);
}
const skipKit = ['doubleDamageArtifact', 'poisonArtifact', 'jewelerKit'];

it('создаёт прогресс только новым, сохраняет выбор подсказок и уже просмотренные панели', () => {
  const s = fresh();
  expect(s.onboarding).toMatchObject({ scenarioVersion: 1, hintsEnabled: true, seenPanels: [],
    modules: { battle: 'pending', inventory: 'pending', craft: 'pending', blueprints: 'pending', assembly: 'pending' } });
  const { onboarding: _new, ...old } = s;
  for (const version of [8, s.version]) {
    const raw = { ...old, version };
    const stored = { getItem: () => JSON.stringify(raw), setItem() {}, removeItem() {} };
    for (const previous of [normalizeState(raw), loadState(stored, s)!]) {
      expect(previous).not.toHaveProperty('onboarding');
      expect(call(previous, 'onboardingBegin')).toBeNull();
      expect(call(previous, 'onboardingSkip')).toBeNull();
    }
  }
  const muted = act(s, 'onboardingHints', false);
  const seen = act(act(muted, 'onboardingSeenPanel', 'inventory.bag'), 'onboardingSeenPanel', 'inventory.bag');
  expect(seen.onboarding).toMatchObject({ hintsEnabled: false, seenPanels: ['inventory.bag'], modules: s.onboarding!.modules });
  expect(act(seen, 'onboardingHints', true).onboarding!.hintsEnabled).toBe(true);
});

it('ранний пропуск сохраняет обычный бой и лут, выдаёт пакет один раз', () => {
  const char = createOnboardingBattleV1().player;
  const initial = addItem({ ...fresh(), characters: [char] }, 'iceGem', 1);
  const running = act(initial, 'startRun', char.uid, 1);
  for (const busy of [running, { ...initial, loot: { charUid: char.uid, entries: [{ itemId: 'whetstone', count: 1 }] } }]) {
    expect(call(busy, 'onboardingBegin')).toBeNull();
    const skipped = act(busy, 'onboardingSkip');
    expect(skipped.arenaRun).toEqual(busy.arenaRun);
    expect(skipped.loot).toEqual(busy.loot);
    expect(skipped.characters).toEqual(busy.characters);
    expect(skipped.inventory.slice(0, busy.inventory.length)).toEqual(busy.inventory);
    for (const id of skipKit) expect(itemCount(skipped, id)).toBe(itemCount(busy, id) + 1);
    for (const id of ['iceGem', 'fireGem', 'poisonGem']) expect(itemCount(skipped, id)).toBe(itemCount(busy, id));
    expect(Object.values(skipped.onboarding!.modules)).toEqual(Array(5).fill('skipped'));
    expect(act(skipped, 'onboardingSkip')).toEqual(skipped);
    expect(call(skipped, 'onboardingBegin')).toBeNull();
  }
});

it('сохраняет каждый из шести боёв, отклоняет неверные действия, коммитит победу до закрытия лута', () => {
  const base = fresh();
  let s = act(base, 'onboardingBegin');
  const session = () => s.onboarding!.session!;
  const reject = (name: string, ...args: unknown[]) => expect(call(s, name, ...args), name).toBeNull();
  const step = (name: string, ...args: unknown[]) => { s = act(s, name, ...args); };
  const outcomes = [
    ['player', 73, 16, 0], ['enemy', 62, 0, 2], ['player', 69, 3, 0],
    ['enemy', 34, 0, 11], ['enemy', 34, 0, 2], ['player', 33, 1, 0],
  ];
  for (let i = 0; i < outcomes.length; i++) {
    expect(session().attempt).toBe(i);
    expect(session().run?.opp?.player).toBeUndefined();
    expect(s.arenaRun).toBeNull();
    expect(s.loot).toBeFalsy();
    expect(s.characters).toEqual([]);
    reject('onboardingBegin');
    step('onboardingStartFight');
    reject('onboardingStartFight');
    reject('onboardingFinishFight', { win: true, seed: 7 });
    reject('finishFight', {});
    reject('startRun', session().charUid);
    reject('lootClose');
    expect(forfeitIfInBattle(s)).toEqual(s);
    const skipped = act(s, 'onboardingSkip');
    expect(skipped.characters).toEqual([]);
    expect(skipped.onboarding!.session).toBeUndefined();
    expect(cubeCount(skipped)).toBe(1000);
    expect(itemCount(skipped, 'parchment')).toBe(2);
    for (const id of skipKit) expect(itemCount(skipped, id)).toBe(1);
    const again = applyAction(reload(s), 'onboardingFinishFight', [], { now: 0, seed: 1 })!;
    step('onboardingFinishFight');
    expect(stateHash(again)).toBe(stateHash(s));
    reject('onboardingFinishFight');
    const result = session().result!;
    expect([result.winner, result.turns, result.playerCubes, result.enemyCubes]).toEqual(outcomes[i]);
    expect(session().previousEnemyCubes).toBe([undefined, undefined, 2, undefined, 11, 2][i]);
    expect(result.seed).toBe([17, 18869, 18869, 2897, 2897, 2897][i]);
    const take = (id: string, cell: number) => step('onboardingLootTake', session().loot!.entries.findIndex(e => e.itemId === id), cell);
    if (i === 0) {
      reject('onboardingContinue');
      reject('onboardingLootClose');
      reject('onboardingLootTake', session().loot!.entries.findIndex(e => e.itemId === 'cube'), 0);
      take('jewelerKit', 0);
      reject('onboardingLootTake', 0);
      step('onboardingLootClose');
      reject('onboardingDrinkPotion', 'Luck');
      step('onboardingDrinkPotion', 'Armor');
      reject('onboardingDrinkPotion', 'Armor');
    } else if (i === 1) {
      expect(session().run!.retriesUsed).toBe(1);
      step('onboardingContinue');
      reject('onboardingSetFocus', ['Strength']);
      reject('onboardingSetFocus', session().fighter!.target);
      step('onboardingSetFocus', ['Strength', 'Armor', 'Dexterity', 'Stamina', 'Intelligence', 'Luck']);
    } else if (i === 2) {
      reject('onboardingContinue');
      step('onboardingLootClose');
      step('onboardingDrinkPotion', 'Intelligence');
      reject('onboardingStartFight');
      step('onboardingDrinkPotion', 'Dexterity');
      expect(session().fighter!.brokenBlocks).toHaveLength(13);
    } else if (i === 3) {
      expect(session().run!.retriesUsed).toBe(2);
      step('onboardingContinue');
      reject('onboardingEquip', 0, 0);
      reject('onboardingEquip', 1, 1);
      step('onboardingEquip', 1, 0);
    } else if (i === 4) {
      expect(session().run!.retriesUsed).toBe(3);
      step('onboardingContinue');
      step('onboardingEquip', 2, 2);
      reject('onboardingStartFight');
      reject('onboardingSetTrigger', 2, { stat: 'Dexterity', trigger: 'all' });
      step('onboardingSetTrigger', 2, { stat: 'Dexterity', trigger: 'half' });
    } else {
      expect(session().fighter).toBeUndefined();
      expect(s.characters).toHaveLength(1);
      expect(s.characters[0].bag.map(e => e?.itemId)).toEqual(['jewelerKit', 'rustySword', undefined]);
      expect(s.characters[0].equipment[0]?.gems).toEqual(['fireGem']);
      expect(s.characters[0].equipment[2]?.itemId).toBe('poisonArtifact');
      expect(cubeCount(s)).toBe(1030);
      expect(itemCount(s, 'parchment')).toBe(3);
      const afterWin = act(s, 'onboardingSkip');
      expect(afterWin.characters).toEqual(s.characters);
      expect(afterWin.onboarding!.modules).toMatchObject({ battle: 'completed', inventory: 'skipped' });
      expect(afterWin.inventory).toEqual(s.inventory);
      expect(call(afterWin, 'onboardingLootTake', 0)).toBeNull();
      const noRune = act(s, 'onboardingLootClose');
      const noRuneWithCopy = addItem(noRune, 'doubleDamageArtifact', 1);
      expect(call(noRuneWithCopy, 'onboardingInspectItem', noRuneWithCopy.inventory.at(-1)!.uid)).toBeNull();
      const withKit = act(noRuneWithCopy, 'takeAllFromBag', s.characters[0].uid);
      expect(act(withKit, 'onboardingInspectItem', withKit.inventory.find(e => e.itemId === 'jewelerKit')!.uid)
        .onboarding!.modules.inventory).toBe('completed');
      take('doubleDamageArtifact', 2);
      reject('onboardingLootTake', 0, 2);
      expect(s.characters[0].bag[2]?.itemId).toBe('doubleDamageArtifact');
      step('onboardingLootClose');
      reject('onboardingLootClose');
      expect(s.onboarding!.modules).toMatchObject({ battle: 'completed', inventory: 'pending' });
      expect(s.onboarding!.session).toBeUndefined();
      expect(s.onboarding!.practice?.charUid).toBe(s.characters[0].uid);
      expect(s.onboarding!.practice?.swordUid).toBe(s.characters[0].equipment[0]!.uid);
      const later = { ...s, onboarding: { ...s.onboarding!, modules: { ...s.onboarding!.modules, craft: 'completed' as const } } };
      expect(act(later, 'onboardingSkip').onboarding!.modules.craft).toBe('completed');
    }
  }
});
