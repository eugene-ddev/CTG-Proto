import Phaser from 'phaser';
import type { Stat } from '../data/types';
import { shade } from '../render/iso';
import { STAT_COLOR, WOOD_STAT_COLOR, usesWoodTheme } from './theme';

/** Цвет статы в виде миниатюрного куба. */
export function statCube(scene: Phaser.Scene, x: number, y: number, size: number, stat: Stat) {
  const color = (usesWoodTheme(scene) ? WOOD_STAT_COLOR : STAT_COLOR)[stat];
  const g = scene.add.graphics({ x, y });
  const face = (tone: number, coords: Array<[number, number]>) => {
    const points = coords.map(([px, py]) => new Phaser.Math.Vector2(px * size, py * size));
    g.fillStyle(shade(color, tone)).fillPoints(points, true);
    g.lineStyle(1, 0x29170d, 0.67).strokePoints(points, true);
  };
  face(0.91, [[-0.48, -0.25], [0, 0], [0, 0.52], [-0.48, 0.25]]);
  face(0.65, [[0.48, -0.25], [0, 0], [0, 0.52], [0.48, 0.25]]);
  face(1.25, [[-0.48, -0.25], [0, -0.52], [0.48, -0.25], [0, 0]]);
  return g;
}
