import type Phaser from 'phaser';
import { panel } from './Panel';

/** Пергамент с разметкой на деревянном верстаке. */
export function workbench(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
  const sheet = scene.add.container(x, y);
  const grid = scene.add.graphics().lineStyle(1, 0x8f7154, 0.24);
  for (let gx = 30; gx <= w - 30; gx += 20) grid.lineBetween(gx, 30, gx, h - 30);
  for (let gy = 30; gy <= h - 30; gy += 20) grid.lineBetween(30, gy, w - 30, gy);
  sheet.add([panel(scene, 0, 0, w, h, 'brown'), panel(scene, 14, 14, w - 28, h - 28, 'light'), grid]);
  return sheet;
}
