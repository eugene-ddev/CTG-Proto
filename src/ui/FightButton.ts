import type Phaser from 'phaser';
import { FORECAST_BOT_WINS } from '../game/battleForecast';
import type { BattleForecast } from '../game/watchBattleForecast';
import { Button } from './Button';
import { ARENA_ICON_BUTTON } from './IconControls';
import { text } from './text';
import { surfacePalette, type ContentSurface } from './theme';

function forecastText(forecast: Exclude<BattleForecast, null>): string {
  if (forecast === 'pending') return 'Оценка…';
  if (forecast === 'unavailable') return 'Оценка недоступна';
  if (forecast < 5) return '<5%';
  if (forecast > 95) return '>95%';
  return `≈${5 * Math.round(forecast / 5)}%`;
}

export function fightButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void, surface: ContentSurface = 'arena') {
  const caption = 'В бой';
  const button = new Button(scene, x, y, caption, { width: 280, height: ARENA_ICON_BUTTON.height, size: 32, onClick });
  const forecastNote = text(scene, x, y + ARENA_ICON_BUTTON.height / 2 + 5,
    `Прогноз доступен до ${FORECAST_BOT_WINS}-й победы над ботами`, {
      size: 14, color: surfacePalette(scene, surface).inkQuiet,
    }).setOrigin(0.5, 0).setVisible(false);
  return {
    button,
    forecastNote,
    showForecast: (forecast: BattleForecast) => {
      button.setCaption(forecast === null ? caption : `${caption} · ${forecastText(forecast)}`);
      forecastNote.setVisible(forecast !== null);
    },
  };
}
