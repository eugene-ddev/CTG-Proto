import type Phaser from 'phaser';
import { text } from './text';
import { WOOD_COLOR } from './theme';
import { WOOD_TEX } from './woodTextures';

/** Заголовок итога и короткая сводка под лицевой частью ленты. */
export function battleResultBanner(
  scene: Phaser.Scene, parent: Phaser.GameObjects.Container, w: number, h: number, won: boolean, summary: string,
) {
  const mid = w / 2;
  const ribbonW = Math.min(w - 32, h * 425 / 122);
  const ribbon = scene.add.image(mid, h * 50 / 122, WOOD_TEX.victory).setDisplaySize(ribbonW, h * 93 / 122);
  if (!won) ribbon.setTint(0xba6049);
  const headline = text(scene, mid, h * 38 / 122, won ? 'Победа' : 'Поражение', {
    kind: 'display', size: 32, color: WOOD_COLOR.light,
  }).setOrigin(0.5).setStroke('#32190d', 2);
  headline.setScale(Math.min(1, ribbonW * 220 / (425 * headline.width), h * 30 / (122 * headline.height)));
  parent.add([
    ribbon, headline,
    text(scene, mid, h * 0.9, summary, { size: 14, color: WOOD_COLOR.ink, wrap: w - 32, align: 'center' }).setOrigin(0.5),
  ]);
}
