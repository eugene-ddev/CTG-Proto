import Phaser from 'phaser';
import { attachTooltip, type TooltipContent } from './Tooltip';
import { uiIcon } from './UiIcon';

/**
 * Значок подсказки: пояснение к значению, которое не помещается в строку
 * (почему крит 0%, почему характеристика отключена). Центр в (x, y).
 */
export function hintIcon(scene: Phaser.Scene, x: number, y: number, content: () => TooltipContent, color = 0xb5302c): Phaser.GameObjects.Container {
  const disk = scene.add.circle(0, 0, 7, color);
  const box = scene.add.container(x, y, [disk, uiIcon(scene, 'info', 'light', 13)]);
  const hit = scene.add.zone(0, 0, 20, 20).setInteractive({ useHandCursor: true });
  attachTooltip(hit, content);
  box.add(hit);
  return box;
}
