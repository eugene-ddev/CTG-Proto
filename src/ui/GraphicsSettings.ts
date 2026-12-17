import type Phaser from 'phaser';
import { ARENA_THEMES, BATTLE_RESOLUTIONS, CAMERA_AMPLITUDES, type BattleGraphics } from '../game/battleGraphics';
import { Button } from './Button';
import { Modal } from './Modal';
import { text } from './text';

const ON_OFF = [true, false] as const;

export function graphicsSettings(scene: Phaser.Scene, initial: Readonly<BattleGraphics>, onChange: (settings: BattleGraphics) => void) {
  const modal = new Modal(scene, { title: 'Настройки', width: 604, height: 630 });
  const { content, innerW, innerH } = modal.card;
  let settings = { ...initial };
  const refresh: Array<() => void> = [];

  const row = <K extends keyof BattleGraphics>(
    label: string, y: number, key: K, options: readonly BattleGraphics[K][], caption: (value: BattleGraphics[K]) => string,
  ) => {
    const labelText = text(scene, 0, y, label, { size: 18 }).setOrigin(0, 0.5);
    const gap = 6;
    const groupWidth = 264;
    const width = (groupWidth - (options.length - 1) * gap) / options.length;
    const buttons = options.map((value, i) => new Button(scene, innerW - groupWidth + width / 2 + i * (width + gap), y, caption(value), {
      width, height: 46, size: 16,
      onClick: () => {
        if (settings[key] === value) return;
        settings = { ...settings, [key]: value };
        refresh.forEach((update) => update());
        onChange(settings);
      },
    }));
    content.add([labelText, ...buttons]);
    refresh.push(() => {
      const enabled = key === 'mode' || key === 'arenaTheme' || key === 'showTips' || settings.mode === '3d';
      labelText.setAlpha(enabled ? 1 : 0.55);
      buttons.forEach((button, i) => button.setVariant(settings[key] === options[i] ? 'brown' : 'beige').setEnabled(enabled));
    });
  };
  const onOffCaption = (value: boolean) => value ? 'Вкл.' : 'Выкл.';
  const percent = (value: number) => `${value}%`;
  row('Режим графики', 23, 'mode', ['3d', '2d'], (mode) => mode.toUpperCase());
  row('Тема арены', 77, 'arenaTheme', ARENA_THEMES, (theme) => theme === 'light' ? 'Светлая' : 'Тёмная');
  row('Разрешение 3D', 131, 'resolution', BATTLE_RESOLUTIONS, (resolution) => `${resolution}%`);
  row('Динамические тени', 185, 'shadows', ON_OFF, onOffCaption);
  row('Сглаживание', 239, 'antialias', ON_OFF, onOffCaption);
  row('Плавание камеры', 293, 'idleSwayAmplitude', CAMERA_AMPLITUDES, percent);
  row('Сдвиг камеры при ударе', 347, 'hitPanAmplitude', CAMERA_AMPLITUDES, percent);
  row('Подсказки', 401, 'showTips', ON_OFF, onOffCaption);
  refresh.forEach((update) => update());

  content.add(new Button(scene, innerW - 77, innerH - 23, 'Готово', { width: 154, height: 46, size: 17, onClick: () => modal.close() }));
}
