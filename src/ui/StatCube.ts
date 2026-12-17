import type Phaser from 'phaser';
import type { Stat } from '../data/types';
import { STAT_COLOR, WOOD_STAT_COLOR, surfacePalette, usesWoodTheme, type ContentSurface } from './theme';
import { voxelIcon } from './VoxelIcon';
import { lighten } from './VoxelView';

/** Цвет характеристики в виде миниатюрного куба. */
export function statCube(scene: Phaser.Scene, x: number, y: number, size: number, stat: Stat, surface?: ContentSurface) {
  const color = (usesWoodTheme(scene) ? WOOD_STAT_COLOR : STAT_COLOR)[stat];
  const tint = stat === 'Armor' && surfacePalette(scene, surface).dark ? lighten(color, 0.26) : color;
  return voxelIcon(scene, x, y, {
    blocks: [{ shape: 'cube', pos: [0, 0, 0], rot: [0, 0, 0] }],
    width: size, height: size, maxBlockPx: size, colorOf: () => tint,
  });
}
