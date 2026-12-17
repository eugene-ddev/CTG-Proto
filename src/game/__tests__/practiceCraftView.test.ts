import { describe, expect, it } from 'vitest';
import { createOnboardingBattleV1 } from '../../core/onboardingBattle';
import { addItem, type PlayerState } from '../../core/state';
import { getBlueprint } from '../../data/catalog';
import { comparisonFighter, practiceWeaponTerms } from '../practiceCraftView';
import { freshState } from '../store';

const fighter = createOnboardingBattleV1().player;
const axe = getBlueprint('bp-axe');
const sword = getBlueprint('bp-sword');

function mastered(bp = axe): PlayerState {
  const state = freshState();
  return {
    ...state, characters: [fighter],
    unlockedBlueprints: [...state.unlockedBlueprints, bp.id], manuallyCrafted: [bp.id],
    onboarding: { ...state.onboarding!, modules: { ...state.onboarding!.modules, battle: 'completed', craft: 'completed' },
      practice: { charUid: fighter.uid, swordUid: fighter.equipment[0]!.uid, trophies: [], blueprintId: bp.id } },
  };
}

describe('условия учебной сборки и переход к снаряжению', () => {
  it('перед тратой показывает цену выбранной модели, недостающие кубы и характеристику именно этого бойца', () => {
    const terms = practiceWeaponTerms(axe, fighter, { ...freshState(), inventory: [
      { uid: 'wood', itemId: 'cube-wood', count: 3 }, { uid: 'steel', itemId: 'cube-steel', count: 1 },
    ] });
    expect(terms).toContain('Куб стали ×6');
    expect(terms).toContain('Не хватает: Куб стали ×5.');
    expect(terms).toContain('5 силы');
    expect(terms).toContain(`У бойца «${fighter.name}» — 8.`);
    expect(practiceWeaponTerms(sword, fighter, freshState())).toContain('Куб стали ×4');
    expect(practiceWeaponTerms(sword, fighter, freshState())).not.toContain('Не хватает');
  });

  it('ведёт к готовому оружию в инвентаре, рюкзаке или руке, после разборки оставляет доступной сборку', () => {
    if (axe.kind !== 'weapon') throw new Error('В каталоге нужен чертёж оружия');
    const state = mastered();
    expect(comparisonFighter(state, axe)).toBeUndefined();
    const entry = { uid: 'crafted', itemId: axe.itemId, count: 1 };
    expect(comparisonFighter(addItem(state, entry.itemId, 1), axe)).toBe(fighter);
    const bag = { ...fighter, bag: [entry] };
    expect(comparisonFighter({ ...state, characters: [bag] }, axe)).toBe(bag);
    const equipped = { ...fighter, equipment: [fighter.equipment[0]!, entry] };
    expect(comparisonFighter({ ...state, characters: [equipped] }, axe)).toBe(equipped);
  });

  it('для открытого чертежа меча требует второй экземпляр и сохраняет старый маршрут после пропуска', () => {
    const state = mastered(sword);
    expect(comparisonFighter(state, sword)).toBeUndefined();
    const withCopy = addItem(state, 'rustySword', 1);
    expect(comparisonFighter(withCopy, sword)).toBe(fighter);
    expect(comparisonFighter({ ...withCopy, onboarding: undefined }, sword)).toBeUndefined();
    expect(comparisonFighter({ ...withCopy, onboarding: { ...withCopy.onboarding!,
      modules: { ...withCopy.onboarding!.modules, assembly: 'skipped' } } }, sword)).toBeUndefined();
  });
});
