import { expect, it } from 'vitest';
import { START, BLUEPRINTS, maxStackOf } from '../../data/catalog';
import { applyAction } from '../../core/actions';
import { createInitialState, type PlayerState } from '../../core/state';
import { onboardingView } from '../onboardingRoute';
import { battleCue, onboardingLootTask, replaySavedBattle, resultLesson } from '../onboardingBattleView';

it('восстанавливает все шесть записанных боёв и их подсказки после загрузки', () => {
  let state = createInitialState(START, BLUEPRINTS.map(b => b.id), maxStackOf);
  const act = (name: string, ...args: unknown[]) => {
    const changed = applyAction(state, name, args, { now: 1_800_000_000_000, seed: 33 });
    expect(changed, name).toBeTruthy();
    state = JSON.parse(JSON.stringify(changed)) as PlayerState;
  };
  act('onboardingBegin');
  for (let attempt = 0; attempt < 6; attempt++) {
    act('onboardingStartFight');
    act('onboardingFinishFight');
    const s = state.onboarding!.session!;
    const battle = replaySavedBattle(onboardingView(state), s)!;
    expect([battle.seed, battle.turn, battle.player.aliveBlocks, battle.enemy.aliveBlocks]).toEqual([
      [17, 73, 16, 0], [18869, 62, 0, 2], [18869, 69, 3, 0],
      [2897, 34, 0, 11], [2897, 34, 0, 2], [2897, 33, 1, 0],
    ][attempt]);
    let turn = 0;
    const cues = new Map<number, number>();
    for (const e of battle.log) {
      if (e.t === 'turn') turn = e.turn;
      const cue = battleCue(attempt, turn, e, battle);
      if (cue) cues.set(cue.index, turn);
    }
    expect([...cues.values()]).toEqual([[1], [30], [29], [1, 2], [1, 1], [2, 2]][attempt]);
    const lesson = resultLesson(s, battle);
    if (attempt === 1) expect(lesson).toMatch(/Ход 30.*243,90.*Сил/);
    if (attempt === 2) {
      expect(lesson).toMatch(/Ход 29.*Сил/);
      expect(lesson).toMatch(/30.*131,71/);
    }
    if (attempt === 3) expect(lesson).toMatch(/Ход 1.*Рун.*Ход 2.*4 раза/);
    if (attempt === 4) expect(lesson).toMatch(/Ход 1.*поджёг.*2.*11/);
    if (attempt === 5) expect(lesson).toMatch(/Ход 2.*4 из 7.*Фиал яда.*3 маны.*[Яя]д/);
    if (attempt === 0 || attempt === 5) {
      const bagCell = attempt === 0 ? 1 : 2;
      const task = onboardingLootTask(s, onboardingView(state).characters[0]);
      expect(s.loot!.entries[task.lootIndex].itemId).toBe(attempt === 0 ? 'jewelerKit' : 'doubleDamageArtifact');
      expect(task.canClose).toBe(attempt === 5);
      act('onboardingLootTake', task.lootIndex, bagCell);
      expect(onboardingLootTask(state.onboarding!.session!, onboardingView(state).characters[0]))
        .toMatchObject({ lootIndex: -1, bagIndex: bagCell, canClose: true });
    }
    if (s.result!.winner === 'player') act('onboardingLootClose');
    else act('onboardingContinue');
    switch (attempt) {
      case 0: act('onboardingDrinkPotion', 'Armor'); break;
      case 1: act('onboardingSetFocus', ['Strength', 'Armor', 'Dexterity', 'Stamina', 'Intelligence', 'Luck']); break;
      case 2: act('onboardingDrinkPotion', 'Intelligence'); act('onboardingDrinkPotion', 'Dexterity'); break;
      case 3: act('onboardingEquip', 0, 0); break;
      case 4: act('onboardingEquip', 2, 2); act('onboardingSetTrigger', 2, { stat: 'Dexterity', trigger: 'half' }); break;
    }
  }
  expect(state.onboarding!.modules.battle).toBe('completed');
});
