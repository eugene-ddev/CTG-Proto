import type Phaser from 'phaser';
import type { Item } from '../data/types';
import { characterEquipmentSlot } from './CharacterEquipmentSlot';
import { RoundIconButton } from './RoundIconButton';
import { attachTooltip } from './Tooltip';
import { uiIcon } from './UiIcon';

export const CHARACTER_HEADER_BUTTON_SIZE = 58 * 1.2;

export function characterRucksackSlot(scene: Phaser.Scene, x: number, y: number, item: Item | null, open: boolean, onClick?: () => void) {
  return characterEquipmentSlot(scene, x, y, {
    item, artifact: false, compact: false, selected: open, onClick,
    tooltip: () => ({ title: item?.name ?? 'Ячейка рюкзака', note: item ? open ? 'Закрыть рюкзак.' : 'Открыть рюкзак.' : 'Сюда можно надеть рюкзак или подсумок.' }),
  });
}

export function characterSettingsButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const button = new RoundIconButton(scene, x, y, {
    size: CHARACTER_HEADER_BUTTON_SIZE, style: 'rivetedWood', icon: uiIcon(scene, 'settings', 'light', 34 * 1.2), onClick,
  });
  attachTooltip(button.hit, () => ({ title: 'Настройки персонажа' }));
  return button;
}
