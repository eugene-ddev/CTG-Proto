import { expect, it } from 'vitest';
import { createOnboardingBattleV1 } from '../../core/onboardingBattle';
import { createInitialState } from '../../core/state';
import { BLUEPRINTS, START, maxStackOf } from '../../data/catalog';
import { characterPracticeModule, practicePacking } from '../practicePacking';

const sword = { uid: 'sword', itemId: 'rustySword', count: 1, cells: 1, gems: ['fireGem'] };
const axe = { uid: 'axe', itemId: 'rustyAxe', count: 1 };
const spare = { uid: 'spare', itemId: 'rustySword', count: 1 };
const weapons = { swordUid: sword.uid, craftedUid: axe.uid };

it('ведёт к сборке рюкзака с текущим оружием, даже если в нём уже есть другой меч', () => {
  const fighter = createOnboardingBattleV1().player;
  fighter.equipment[0] = sword;
  fighter.bag = [spare];
  expect(practicePacking(fighter, [axe], weapons)).toMatchObject({ kind: 'pack', uid: axe.uid, cell: 1 });
  fighter.bag = [spare, axe];
  expect(practicePacking(fighter, [], weapons)).toMatchObject({ kind: 'ready', hand: 0, cell: 1 });
  fighter.equipment[0] = axe;
  fighter.bag = [spare, sword];
  expect(practicePacking(fighter, [], weapons)).toMatchObject({ kind: 'ready', hand: 0, cell: 1 });
});

it('при заполненном рюкзаке предлагает заместить предмет штатным переносом', () => {
  const fighter = createOnboardingBattleV1().player;
  fighter.equipment[0] = sword;
  fighter.bag = Array.from({ length: 10 }, (_, n) => ({ uid: String(n), itemId: 'whetstone', count: 1 }));
  expect(practicePacking(fighter, [axe], weapons)).toMatchObject({ kind: 'pack', cell: 0, uid: axe.uid });
});

it('восстанавливает маршрут, если обе вещи в рюкзаке или недоступны на этом бойце', () => {
  const fighter = createOnboardingBattleV1().player;
  fighter.equipment[0] = null;
  fighter.bag = [sword, axe];
  expect(practicePacking(fighter, [], weapons)).toMatchObject({ kind: 'equip', uid: sword.uid, hand: 0 });
  fighter.bag = [spare, axe];
  expect(practicePacking(fighter, [], weapons)).toMatchObject({ kind: 'missing' });
});

it('после ранней сборки по умолчанию продолжает трофей, а после его утраты переходит к экипировке', () => {
  const fighter = createOnboardingBattleV1().player;
  const trophy = { uid: 'rune', itemId: 'doubleDamageArtifact', count: 1 };
  const state = createInitialState(START, BLUEPRINTS.map(b => b.id), maxStackOf);
  state.characters = [fighter];
  state.onboarding!.modules.battle = 'completed';
  state.onboarding!.modules.craft = 'completed';
  state.onboarding!.practice = { charUid: fighter.uid, trophies: [trophy] };
  fighter.bag = [trophy];
  expect(characterPracticeModule(state)).toBe('inventory');
  expect(characterPracticeModule(state, 'assembly')).toBe('assembly');
  fighter.bag = [];
  state.inventory.push(trophy);
  expect(characterPracticeModule(state)).toBe('inventory');
  state.inventory.pop();
  expect(characterPracticeModule(state)).toBe('assembly');
});
