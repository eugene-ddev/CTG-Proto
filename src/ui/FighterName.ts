import type Phaser from 'phaser';
import { text } from './text';
import { WOOD, WOOD_COLOR } from './theme';

/** Подпись бойца на деревянном фоне главного экрана. */
export function fighterName(scene: Phaser.Scene, x: number, y: number, maxWidth: number, name: string) {
  const label = text(scene, x, y, name, { kind: 'display', size: 32, color: WOOD_COLOR.light })
    .setOrigin(0.5)
    .setStroke(WOOD.deep, 3);
  return label.setScale(Math.min(1, maxWidth / Math.max(1, label.width)));
}
