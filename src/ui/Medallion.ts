import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { text } from './text';
import { WOOD_COLOR } from './theme';
import { WOOD_TEX } from './woodTextures';

export type MedallionIcon = 'character' | 'inventory' | 'blueprint' | 'rating' | 'journal' | 'shield';

/** Медальон навигации с отдельной зоной нажатия для эмблемы и подписи. */
export class Medallion extends Phaser.GameObjects.Container {
  private readonly ring: Phaser.GameObjects.Arc;
  private selected = false;

  constructor(scene: Phaser.Scene, x: number, y: number, label: string, icon: MedallionIcon, onClick: () => void, labelColor: string = WOOD_COLOR.light) {
    super(scene, x, y);
    const face = scene.add.image(0, 0, WOOD_TEX.medallion).setDisplaySize(88, 89);
    this.ring = scene.add.circle(0, -2, 40).setStrokeStyle(3, WOOD_COLOR.highlight).setVisible(false);
    const mark = scene.add.graphics().lineStyle(2.7, 0x362013);
    const line = (...points: number[]) => {
      mark.beginPath();
      mark.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) mark.lineTo(points[i], points[i + 1]);
      mark.strokePath();
    };
    switch (icon) {
      case 'character':
        line(-15, -3, -13, -11, 0, -18, 13, -11, 15, -3, 11, 13, 0, 17, -11, 13, -15, -3);
        line(-14, -3, 14, -3);
        line(0, -3, 0, 12);
        break;
      case 'inventory':
        mark.strokeRoundedRect(-16, -12, 32, 25, 5);
        line(-16, -2, 16, -2);
        mark.strokeRect(-3, -5, 6, 8);
        break;
      case 'blueprint':
        mark.strokeRoundedRect(-13, -17, 26, 32, 3);
        line(-7, -9, 7, -9, 7, 5, -7, 5, -7, -9);
        line(-6, 10, 6, 10);
        break;
      case 'rating':
        line(-10, -15, 10, -15, 8, -4, 0, 3, -8, -4, -10, -15);
        line(-11, -12, -17, -12, -15, -4, -7, 0);
        line(11, -12, 17, -12, 15, -4, 7, 0);
        line(0, 3, 0, 13);
        line(-8, 14, 8, 14);
        break;
      case 'journal':
        mark.strokeRoundedRect(-14, -16, 28, 31, 3);
        line(-8, -16, -8, 15);
        line(-3, -8, 8, -8);
        line(-3, 0, 8, 0);
        line(-3, 8, 6, 8);
        break;
      case 'shield':
        line(-13, -12, 0, -17, 13, -12, 13, 2, 8, 10, 0, 17, -8, 10, -13, 2, -13, -12);
        line(0, -12, 0, 11);
        line(-8, -2, 8, -2);
        break;
    }
    const caption = text(scene, 0, 55, label, { size: 13, weight: 700, color: labelColor }).setOrigin(0.5);
    const hit = scene.add.zone(0, 12, 104, 112).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => this.ring.setVisible(true));
    hit.on('pointerout', () => this.ring.setVisible(this.selected));
    hit.on('pointerup', () => { if (!isDragRelease(scene)) onClick(); });
    this.add([face, this.ring, mark, caption, hit]);
    scene.add.existing(this);
  }

  setSelected(selected: boolean) {
    this.selected = selected;
    this.ring.setVisible(selected);
    return this;
  }
}

/** Боковая навигация в лобби. */
export function lobbyMedallions(scene: Phaser.Scene, open: Record<Exclude<MedallionIcon, 'shield'>, () => void>) {
  const links = [
    [174, 268, 'Персонажи', 'character'],
    [174, 407, 'Чертежи', 'blueprint'],
    [174, 546, 'Рейтинг', 'rating'],
    [1106, 337, 'Инвентарь', 'inventory'],
    [1106, 476, 'Журнал', 'journal'],
  ] as const;
  return links.map(([x, y, label, icon]) => new Medallion(scene, x, y, label, icon, open[icon]).setScale(1.16));
}
