import type Phaser from 'phaser';
import { text } from './text';
import { WOOD_COLOR } from './theme';
import { woodCard } from './woodTextures';

/** Имя и состояние бойца на табличке под платформой. */
export function fighterPlaque(scene: Phaser.Scene, x: number, y: number, w: number, name: string) {
  const plate = scene.add.container(x - w / 2, y);
  const innerW = w - 72;
  const title = text(scene, w / 2, 35, name, { kind: 'display', size: 26 }).setOrigin(0.5);
  title.setScale(Math.min(1, innerW / Math.max(1, title.width)));
  const info = text(scene, 0, 60, '', { size: 14, weight: 600 }).setOrigin(0, 0.5);
  const warning = text(scene, 0, 60, '', { size: 14, color: WOOD_COLOR.lose }).setOrigin(0, 0.5);
  plate.add([woodCard(scene, w, 94, 0.34), title, info, warning]);
  return {
    plate,
    setDetails(details: string, note = '') {
      info.setText(details);
      warning.setText(note);
      const naturalW = info.width + warning.width;
      const scale = Math.min(1, innerW / Math.max(1, naturalW));
      const left = (w - naturalW * scale) / 2;
      info.setScale(scale).setX(left);
      warning.setScale(scale).setX(left + info.width * scale);
    },
  };
}
