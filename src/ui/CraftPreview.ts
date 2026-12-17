import Phaser from 'phaser';
import type { Item } from '../data/types';
import { createItemIcon } from './ItemIcon';
import { panel } from './Panel';

export class CraftPreview extends Phaser.GameObjects.Container {
  private icon?: ReturnType<typeof createItemIcon>;

  constructor(scene: Phaser.Scene, y: number, width: number) {
    super(scene, 0, y);
    this.setSize(width, 124);
    this.add(panel(scene, 0, 0, width, this.height, 'insetBeige'));
    scene.add.existing(this);
  }

  setItem(item: Item) {
    this.icon?.destroy();
    this.icon = createItemIcon(this.scene, item, 106).setPosition(this.width / 2, this.height / 2);
    this.add(this.icon);
  }
}
