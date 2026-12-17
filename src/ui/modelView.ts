// Превью модели использует общий режим графики и 2D-изометрию при недоступном WebGL.
import type Phaser from 'phaser';
import type { BlockGeometry } from '../data/types';
import { battleGraphics } from '../game/battleGraphics';
import { playPlacementImpulse } from '../render/placementImpulse';
import { webglAvailable } from '../render3d/Battle3DLayer';
import { VoxelView, type VoxelViewOpts } from './VoxelView';
import { VoxelView3D } from './VoxelView3D';

export type ModelView = VoxelView | VoxelView3D;
export const PEDESTAL_SPIN_SPEED = 30;

const PRESSED_BLOCK_SCALE = 0.95;
const PRESS_IMPULSE_STRENGTH = 0.75;
const RELEASE_IMPULSE_STRENGTH = 1.15;

let gl: boolean | undefined;

export function modelView(scene: Phaser.Scene, x: number, y: number, opts: VoxelViewOpts): ModelView {
  const graphics = battleGraphics();
  if (graphics.mode === '3d' && (gl ??= webglAvailable())) return new VoxelView3D(scene, x, y, opts, graphics);
  return new VoxelView(scene, x, y, opts);
}

export function playModelPlacement(view: ModelView, effects: Phaser.GameObjects.Container, index: number,
  block: BlockGeometry, neighbours: readonly BlockGeometry[], strength = 1) {
  const world = view.blockWorldPos(index);
  const center = effects.getWorldTransformMatrix().applyInverse(world.x, world.y);
  playPlacementImpulse(effects, center, block, neighbours, view.blockPx * view.scaleX, view.currentYaw, strength);
}

export function holdModelPlacement(view: ModelView, effects: Phaser.GameObjects.Container, index: number,
  block: BlockGeometry, neighbours: readonly BlockGeometry[]) {
  view.setBlockScale(index, PRESSED_BLOCK_SCALE);
  playModelPlacement(view, effects, index, { ...block, scale: PRESSED_BLOCK_SCALE }, neighbours, PRESS_IMPULSE_STRENGTH);
  return () => {
    view.setBlockScale(index, 1);
    playModelPlacement(view, effects, index, block, neighbours, RELEASE_IMPULSE_STRENGTH);
  };
}
