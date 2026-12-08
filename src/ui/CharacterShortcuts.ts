import type Phaser from 'phaser';
import type { Item } from '../data/types';
import { createItemIcon, createRucksackShortcutIcon, type PotionCharges } from './ItemIcon';
import { RoundIconButton } from './RoundIconButton';
import { attachTooltip, type TooltipContent } from './Tooltip';
import { uiIcon } from './UiIcon';

export const CHARACTER_SHORTCUT_SIZE = 58;

export function characterRucksackButton(scene: Phaser.Scene, x: number, y: number, itemId: string, selected: boolean, onClick: () => void, onHold: () => void) {
  const button = new RoundIconButton(scene, x, y, {
    size: CHARACTER_SHORTCUT_SIZE, style: 'castBrass', icon: createRucksackShortcutIcon(scene, itemId), selected, onClick, onHold,
  });
  attachTooltip(button.hit, () => ({ title: 'Рюкзак', note: 'Клик — сведения. Удержание — открыть.' }));
  return button;
}

export function characterSettingsButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const button = new RoundIconButton(scene, x, y, {
    size: CHARACTER_SHORTCUT_SIZE, style: 'rivetedWood', icon: uiIcon(scene, 'settings', 'light', 34), onClick,
  });
  attachTooltip(button.hit, () => ({ title: 'Настройки персонажа' }));
  return button;
}

export function characterPotionButton(
  scene: Phaser.Scene, x: number, y: number, item: Item, selected: boolean, onClick: () => void,
  opts: { size?: number; charges?: PotionCharges; tooltip?: TooltipContent } = {},
) {
  const size = opts.size ?? CHARACTER_SHORTCUT_SIZE;
  const button = new RoundIconButton(scene, x, y, {
    size, style: 'castBrass', icon: createItemIcon(scene, item, Math.round(size * 35 / CHARACTER_SHORTCUT_SIZE), opts.charges), selected, onClick,
  });
  attachTooltip(button.hit, () => opts.tooltip ?? { title: item.name, note: 'Клик — сведения и улучшение.' });
  return button;
}
