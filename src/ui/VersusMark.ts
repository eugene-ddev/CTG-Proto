import type Phaser from 'phaser';
import { WOOD_TEX } from './woodTextures';

const WIDTH = 116;

export function versusMark(scene: Phaser.Scene, x: number, y: number) {
  const image = scene.add.image(x, y, WOOD_TEX.versus);
  return image.setScale(WIDTH / image.width);
}
