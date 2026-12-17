import type Phaser from 'phaser';
import type { BattleForecast } from '../game/watchBattleForecast';
import { Button } from './Button';
import { ARENA_ICON_BUTTON } from './IconControls';

function forecastText(forecast: Exclude<BattleForecast, null>): string {
  if (forecast === 'pending') return 'Оценка…';
  if (forecast === 'unavailable') return 'Оценка недоступна';
  if (forecast < 5) return '<5%';
  if (forecast > 95) return '>95%';
  return `≈${5 * Math.round(forecast / 5)}%`;
}

export function fightButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const caption = 'В бой';
  const button = new Button(scene, x, y, caption, { width: 280, height: ARENA_ICON_BUTTON.height, size: 32, onClick });
  return {
    button,
    showForecast: (forecast: BattleForecast) => button.setCaption(forecast === null ? caption : `${caption} · ${forecastText(forecast)}`),
  };
}
