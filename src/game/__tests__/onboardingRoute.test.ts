import { describe, expect, it } from 'vitest';
import { applyAction } from '../../core/actions';
import { freshState } from '../store';
import { hasWonTutorial, onboardingView, practiceDestination, shouldOfferTutorial, tutorialDestination } from '../onboardingRoute';
import { SCENE } from '../../scenes/keys';

describe('маршрут боевого обучения', () => {
  const ctx = { seed: 0, now: 0 };
  const fresh = freshState();
  const started = applyAction(fresh, 'onboardingBegin', [], ctx)!;
  const fighting = applyAction(started, 'onboardingStartFight', [], ctx)!;
  const victory = applyAction(fighting, 'onboardingFinishFight', [], ctx)!;

  it('предлагает обучение новому игроку со свободной ареной', () => {
    expect(shouldOfferTutorial(fresh)).toBe(true);
    expect(shouldOfferTutorial({ ...fresh, onboarding: undefined })).toBe(false);
    expect(shouldOfferTutorial({ ...fresh, loot: { charUid: 'c1', entries: [] } })).toBe(false);
    expect(shouldOfferTutorial(started)).toBe(false);
  });

  it('определяет экран по сохранённому шагу, включая открытый лут', () => {
    const data = { charUid: started.onboarding!.session!.charUid };
    expect(tutorialDestination(started)).toEqual({ key: SCENE.opponent, data });
    expect(tutorialDestination(fighting)).toEqual({ key: SCENE.battle, data });
    expect(tutorialDestination(victory)).toEqual({ key: SCENE.battle, data });
    expect(hasWonTutorial(victory)).toBe(false);
  });

  it('показывает временного бойца в виджетах, пока реальный ростер пуст', () => {
    const projected = onboardingView(started);
    expect(projected.characters[0]).toBe(started.onboarding!.session!.fighter);
    expect(projected.arenaRun).toBe(started.onboarding!.session!.run);
    expect(started.characters).toEqual([]);
    expect(onboardingView(fresh)).toBe(fresh);
  });

  it('после потери ответа на старт открывает подтверждённый бой из conflict.state без нового чтения', () => {
    const c = started.onboarding!.session!.fighter!;
    const run = { ...fighting.onboarding!.session!.run!, charUid: c.uid, battleSeed: 456, mode: 'bots' as const, length: 1 as const, inBattle: true };
    const onboarding = { ...fresh.onboarding!,
      modules: { battle: 'completed', blueprints: 'completed', inventory: 'completed', craft: 'completed', assembly: 'completed' } as const,
      practice: { charUid: c.uid, fightSeed: 456, assemblyPrepared: true, trophies: [] },
    };
    const state = { ...fresh, characters: [c], onboarding, arenaRun: run };
    expect(tutorialDestination(state)).toEqual({ key: SCENE.battle, data: { charUid: c.uid } });
    expect(practiceDestination({ ...state, arenaRun: { ...run, inBattle: false, retriesUsed: 1 } })).toBeUndefined();
    expect(practiceDestination({ ...state, arenaRun: { ...run, battleSeed: 654 } })).toBeUndefined();
  });
});
