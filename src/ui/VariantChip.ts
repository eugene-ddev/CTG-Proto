import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { text } from './text';

export class VariantChip extends Phaser.GameObjects.Container {
  private readonly frame: Phaser.GameObjects.Rectangle;

  constructor(scene: Phaser.Scene, x: number, y: number, width: number, label: string, tint: number, onClick: () => void) {
    super(scene, x, y);
    this.frame = scene.add.rectangle(0, 0, width, 32, 0, 0).setOrigin(0);
    const swatch = scene.add.rectangle(5, 8, 16, 16, tint).setOrigin(0).setStrokeStyle(1, 0x000000, 0.4);
    const caption = text(scene, 28, 16, label, { size: label.length > 9 ? 11 : 13 }).setOrigin(0, 0.5);
    const hit = scene.add.zone(0, 0, width, 32).setOrigin(0).setInteractive({ useHandCursor: true })
      .on('pointerup', () => !isDragRelease(scene) && onClick());
    this.add([this.frame, swatch, caption, hit]);
    this.setSelected(false);
    scene.add.existing(this);
  }

  setSelected(selected: boolean) {
    this.frame.setStrokeStyle(2, 0x4a2a12, selected ? 1 : 0).setFillStyle(0xffffff, selected ? 0.35 : 0);
  }
}
