import type Phaser from 'phaser';
import { tutorialGuide, type TutorialTarget } from './TutorialGuide';

const STEPS = [
  { area: 'panels', message: 'По бокам показаны оружие, его урон и характеристики бойцов. Базовое значение включает очки чертежа и все кубы этого цвета.' },
  { area: 'fighters', message: 'В центре можно оценить снаряжение противника и посмотреть, как он собран. Поворачивай модель и открывай предметы в ячейках под ней.' },
  { area: 'focus', message: 'Фокус атаки задаёт приоритет цветов слева направо. Передвигай плашки или нажимай стрелки. Боец ищет кратчайший путь к кубу первого доступного цвета.' },
] as const;

export type PreparationArea = typeof STEPS[number]['area'];

export function preparationOverview(scene: Phaser.Scene, bounds: (area: PreparationArea) => TutorialTarget[], onDone: () => void) {
  function show(index: number) {
    const { message, area } = STEPS[index];
    const last = index === STEPS.length - 1;
    const guide = tutorialGuide(scene, {
      message, targets: () => bounds(area).map(rect => ({ ...rect, interactive: false })),
      nextLabel: last ? 'Понятно' : 'Далее',
      onNext: () => {
        guide.destroy();
        if (last) onDone();
        else show(index + 1);
      },
    });
  }
  show(0);
}
