import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { chestIcon } from './ItemIcon';
import { text } from './text';
import { GAME_W, WOOD_COLOR } from './theme';
import { uiIcon } from './UiIcon';
import { WOOD_TEX } from './woodTextures';

type MedallionIcon = 'character' | 'inventory' | 'blueprint' | 'rating' | 'journal' | 'settings';

/** Медальон навигации с отдельной зоной нажатия для эмблемы и подписи. */
export class Medallion extends Phaser.GameObjects.Container {
  private readonly ring: Phaser.GameObjects.Arc;
  private selected = false;

  constructor(scene: Phaser.Scene, x: number, y: number, label: string, icon: MedallionIcon, onClick: () => void, labelColor: string = WOOD_COLOR.light) {
    super(scene, x, y);
    const face = scene.add.image(0, 0, WOOD_TEX.medallion).setDisplaySize(88, 89);
    this.ring = scene.add.circle(0, -2, 40).setStrokeStyle(3, WOOD_COLOR.highlight).setVisible(false);
    const mark = icon === 'inventory' ? chestIcon(scene, 42) : uiIcon(scene, icon, 'dark', 37);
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
export function lobbyMedallions(scene: Phaser.Scene, open: Record<MedallionIcon, () => void>) {
  const rows = [
    [['Персонаж', 'character'], ['Настройки', 'settings']],
    [['Чертежи', 'blueprint'], ['Инвентарь', 'inventory']],
    [['Рейтинг', 'rating'], ['Журнал', 'journal']],
  ] as const;
  const columns = [174, GAME_W - 174];
  const firstY = 230;
  const rowGap = 139;
  return rows.flatMap((links, row) => links.map(([label, icon], column) =>
    new Medallion(scene, columns[column], firstY + row * rowGap, label, icon, open[icon]).setScale(1.16),
  ));
}
