import { expect, it } from 'vitest';
import { BLUEPRINTS, START, maxStackOf } from '../../data/catalog';
import { applyAction } from '../actions';
import { retireTutorial, starterFighter } from '../firstEntry';
import { createInitialState, normalizeState } from '../state';

const fresh = () => createInitialState(START, BLUEPRINTS.map(bp => bp.id), maxStackOf);
const ctx = { now: 1_800_000_000_000, seed: 1 };

it('показывает первое приветствие и разрешает ровно один выбор, включая повторную загрузку', () => {
  const first = retireTutorial(fresh());
  expect(first.firstEntry).toBe('welcome');
  expect(applyAction(first, 'onboardingBegin', [], ctx)).toBeNull();
  expect(applyAction(first, 'chooseStarter', [true], ctx)).toBeNull();
  const welcomed = applyAction(first, 'acknowledgeWelcome', [], ctx)!;
  const loaded = normalizeState(JSON.parse(JSON.stringify(welcomed)));
  expect(loaded.firstEntry).toBe('starter');
  const taken = applyAction(loaded, 'chooseStarter', [true], ctx)!;
  expect(taken.lastArenaCharacterId).toBe(taken.characters[0].uid);
  expect(taken.characters[0].blockStats).toEqual(starterFighter().blockStats);
  expect(taken.characters[0].equipment[0]?.itemId).toBe('rustySword');
  expect(taken.characters[0].equipment[1]?.itemId).toBe('rustyDagger');
  expect(taken.inventory).toEqual(first.inventory);
  expect(applyAction(taken, 'chooseStarter', [true], ctx)).toBeNull();
  const own = applyAction(loaded, 'chooseStarter', [false], ctx)!;
  expect(own.firstEntry).toBeUndefined();
  expect(own.characters).toEqual([]);
  expect(own.unlockedBlueprints).toContain('bp-waran');
});

it('переносит открытые трофеи завершённой учебной серии в профиль один раз', () => {
  const state = fresh();
  const fighter = starterFighter('c-legacy', ['i-legacy-sword', 'i-legacy-dagger']);
  const migrated = retireTutorial({
    ...state, characters: [fighter],
    onboarding: { ...state.onboarding!, session: {
      attempt: 5, step: 'loot', charUid: fighter.uid, run: null,
      loot: { charUid: fighter.uid, entries: [{ itemId: 'doubleDamageArtifact', count: 1, level: 1 }] },
    } },
  });
  expect(migrated.onboarding).toBeUndefined();
  expect(migrated.characters[0].bag[0]?.itemId).toBe('doubleDamageArtifact');
  expect(retireTutorial(migrated)).toBe(migrated);
});
