import type Phaser from 'phaser';
import { ARENA } from '../data/catalog';
import { SERIES_LENGTHS, type SeriesLength } from '../data/types';
import { Button } from './Button';
import { text } from './text';
import { WOOD_COLOR } from './theme';

const LABELS = { 1: '1 бой', 3: '3 боя', 5: '5 боёв' };

export function arenaSeriesPicker(scene: Phaser.Scene, x: number, y: number, initial: SeriesLength, onSelect: (length: SeriesLength) => void) {
  const root = scene.add.container(x, y);
  const title = text(scene, 0, 0, 'Длина серии', { size: 14, color: WOOD_COLOR.lightQuiet }).setOrigin(0.5, 0);
  const reward = text(scene, 0, 62, '', { size: 13, color: WOOD_COLOR.lightQuiet }).setOrigin(0.5, 0);
  const select = (length: SeriesLength) => {
    buttons.forEach((button, i) => button.setVariant(SERIES_LENGTHS[i] === length ? 'brown' : 'wood'));
    const { cubes, dropRolls } = ARENA.reward.byLength[length];
    reward.setText(`За серию · ${cubes} кубов · ${dropRolls} ${dropRolls === 1 ? 'бросок' : 'броска'} добычи`);
  };
  const buttons = SERIES_LENGTHS.map((length, i) => new Button(scene, (i - 1) * 110, 38, LABELS[length], {
    width: 102, height: 42, size: 14,
    onClick: () => {
      select(length);
      onSelect(length);
    },
  }));
  root.add([title, ...buttons, reward]);
  select(initial);
  return { root, title, reward };
}
