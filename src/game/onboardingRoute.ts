import type { PlayerState } from '../core/state';
import { practiceBlueprintId, practiceFighter, practiceInventoryEntry, practiceModuleActive, practiceTrophyId } from '../core/onboardingPractice';
import { SCENE } from '../scenes/keys';

/** У виджетов и боевого рендера обычная форма состояния. Запись всегда идёт в настоящий store. */
export function onboardingView(state: PlayerState): PlayerState {
  const session = state.onboarding?.session;
  if (!session) return state;
  const fighter = session.fighter ?? state.characters.find(c => c.uid === session.charUid);
  return { ...state, characters: fighter ? [fighter] : [], arenaRun: session.run, loot: session.loot };
}

export function tutorialDestination(state: PlayerState, charUid?: string) {
  const session = state.onboarding?.session;
  if (session) {
    const showBattle = session.step === 'fighting' || session.step === 'result' || session.step === 'loot';
    return { key: showBattle ? SCENE.battle : SCENE.opponent, data: { charUid: session.charUid } };
  }
  const practice = practiceDestination(state);
  if (practice) return practice;
  if (charUid && state.characters.some(c => c.uid === charUid)) return { key: SCENE.characters, data: { charUid } };
  return { key: SCENE.menu };
}

export function practiceDestination(state: PlayerState) {
  const p = state.onboarding;
  if (!p || p.modules.battle !== 'completed' || p.session || state.loot) return;
  const fighter = practiceFighter(state);
  if (!fighter) return;
  const data = { charUid: fighter.uid };
  const activeRun = state.arenaRun;
  if (activeRun?.inBattle && activeRun.charUid === fighter.uid && activeRun.mode === 'bots' && activeRun.length === 1 &&
    !activeRun.retriesUsed && p.practice?.fightSeed !== undefined && p.practice.fightSeed === activeRun.battleSeed)
    return { key: SCENE.battle, data };
  if (!p.hintsEnabled) return;
  if (state.arenaRun) {
    const run = state.arenaRun;
    if (p.practice?.assemblyPrepared && run.charUid === fighter.uid && run.mode === 'bots' && run.length === 1 &&
      !run.retriesUsed && practiceModuleActive(state, 'assembly')) return { key: run.inBattle ? SCENE.battle : SCENE.opponent, data };
    return;
  }
  if (practiceModuleActive(state, 'inventory') && practiceTrophyId(state)) {
    return practiceInventoryEntry(state) ? { key: SCENE.inventory } : { key: SCENE.characters, data };
  }
  if (practiceModuleActive(state, 'blueprints')) return { key: SCENE.blueprints };
  if (practiceModuleActive(state, 'craft')) return { key: SCENE.craft, data: { blueprintId: practiceBlueprintId(state) } };
  if (practiceModuleActive(state, 'assembly')) return { key: SCENE.characters, data };
}

export function shouldOfferTutorial(state: PlayerState) {
  return state.onboarding?.modules.battle === 'pending' && !state.arenaRun && !state.loot;
}

export function hasWonTutorial(state: PlayerState) {
  const profile = state.onboarding;
  return profile?.modules.battle === 'completed' ||
    (profile?.session?.attempt === 5 && profile.session.result?.winner === 'player');
}
