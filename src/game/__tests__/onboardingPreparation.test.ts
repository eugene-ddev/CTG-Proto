import { describe, expect, it } from 'vitest';
import { preparationTask, focusAtFront, giftCell } from '../onboardingPreparation';
import { createOnboardingBattleV1 } from '../../core/onboardingBattle';

describe('учебная подготовка на экране соперника', () => {
  it('восстанавливает первый локальный шаг из подтверждённого этапа', () => {
    expect(preparationTask('ready', 0)).toBe('fight');
    expect(preparationTask('ready', 3)).toBe('enemyArtifact');
    expect(preparationTask('equipArtifact', 5)).toBe('bag');
    expect(preparationTask('setTrigger', 5)).toBe('worn');
  });

  it('различает старый меч и выданный меч с камнем', () => {
    const scenario = createOnboardingBattleV1();
    const plain = { ...scenario.swordGrant, gems: [], uid: 'old' };
    const granted = { ...scenario.swordGrant, uid: 'new' };
    expect(giftCell([plain, null, granted], scenario.swordGrant)).toBe(2);
  });

  it('не засчитывает промежуточный сдвиг и пропускает отсутствующие характеристики', () => {
    const present = ['Strength', 'Armor'] as const;
    expect(focusAtFront(['Luck', 'Armor', 'Strength'], present, 'Strength')).toBe(false);
    expect(focusAtFront(['Luck', 'Strength', 'Armor'], present, 'Strength')).toBe(true);
  });
});
