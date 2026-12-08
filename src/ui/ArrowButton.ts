import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { uiIconTexture } from './UiIcon';

/** Стрелка без подложки. */
export class ArrowButton extends Phaser.GameObjects.Image {
  constructor(scene: Phaser.Scene, x: number, y: number, dir: -1 | 1, onClick: () => void, size = 28) {
    super(scene, x, y, uiIconTexture(scene, dir < 0 ? 'left' : 'right', 'dark'));
    this.setDisplaySize(size, size).setInteractive({ useHandCursor: true });
    this.on('pointerover', () => this.setAlpha(0.8));
    this.on('pointerout', () => this.setAlpha(1).setDisplaySize(size, size));
    this.on('pointerdown', () => this.setDisplaySize(size * 0.9, size * 0.9));
    this.on('pointerup', () => {
      this.setDisplaySize(size, size);
      if (!isDragRelease(scene)) onClick();
    });
    scene.add.existing(this);
  }
}
