import { expect, it } from 'vitest';
import { focusResult, weaponHint } from '../practiceStrategy';
import { getItem } from '../../data/catalog';

it('показывает характеристики оружия конкретного бота, включая пустые руки', () => {
  expect(weaponHint([getItem('rustyAxe'), null])).toMatch(/топор.*Сил/iu);
  expect(weaponHint([null])).toMatch(/кулак/iu);
});

it('находит ход отключения первой доступной характеристики именно у соперника', () => {
  const initial = { target: ['Luck', 'Strength'] as const, enemyStats: ['Strength'] as const };
  expect(focusResult(initial, [
    { t: 'turn', turn: 1, side: 'player' }, { t: 'disable', side: 'player', stat: 'Strength' },
    { t: 'turn', turn: 4, side: 'enemy' }, { t: 'disable', side: 'enemy', stat: 'Strength' },
  ])).toMatch(/Сила.*4/);
  expect(focusResult(initial, [])).toMatch(/Сила.*до конца боя/);
});
