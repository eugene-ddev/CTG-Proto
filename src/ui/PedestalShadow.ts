import type Phaser from 'phaser';
import type { pedestalExtent } from './VoxelView';

const SHADOW_TEXTURE = 'pedestal-shadow';

/** Тень совпадает с основанием подставки и масштабируется вместе с моделью. */
export function attachPedestalShadow(view: Phaser.GameObjects.Container, disk: ReturnType<typeof pedestalExtent>) {
  const { scene } = view;
  const shadow = scene.add.image(0, disk.baseY + disk.halfWidth * 0.02, shadowTexture(scene))
    .setDisplaySize(disk.halfWidth * 2.30, disk.halfDepth * 2.36);
  view.addAt(shadow, 0);
}

function shadowTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(SHADOW_TEXTURE)) return SHADOW_TEXTURE;
  const radius = 96;
  const texture = scene.textures.createCanvas(SHADOW_TEXTURE, radius * 2, radius * 2)!;
  const ctx = texture.context;
  const shadow = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
  shadow.addColorStop(0.65, 'rgba(0,0,0,0.86)');
  shadow.addColorStop(0.83, 'rgba(0,0,0,0.83)');
  shadow.addColorStop(0.94, 'rgba(0,0,0,0.26)');
  shadow.addColorStop(1, 'transparent');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, texture.width, texture.height);
  texture.refresh();
  return SHADOW_TEXTURE;
}
