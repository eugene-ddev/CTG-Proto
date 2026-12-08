import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { Stepper } from './Stepper';
import { text } from './text';
import { COLOR, usesWoodTheme } from './theme';
import { uiIcon } from './UiIcon';

/** Листалка «◄ 1 / 2 ►». Центр в (x, y). Скрывается, если страница одна. */
export class Pager extends Phaser.GameObjects.Container {
  private readonly label?: Phaser.GameObjects.Text;
  private readonly stepper?: Stepper;
  private page = 0;
  private total = 1;

  constructor(scene: Phaser.Scene, x: number, y: number, private readonly onChange: (page: number) => void) {
    super(scene, x, y);
    if (usesWoodTheme(scene)) {
      this.stepper = new Stepper(scene, 0, 0, 154, 40, (dir) => this.flip(dir), { kind: 'mono', size: 15, weight: 700 });
      this.add(this.stepper);
    } else {
      const prev = uiIcon(scene, 'left', 'dark', 24).setX(-70).setInteractive({ useHandCursor: true }).on('pointerup', () => !isDragRelease(scene) && this.flip(-1));
      const next = uiIcon(scene, 'right', 'dark', 24).setX(70).setInteractive({ useHandCursor: true }).on('pointerup', () => !isDragRelease(scene) && this.flip(1));
      this.label = text(scene, 0, 0, '', { kind: 'mono', size: 15, color: COLOR.inkQuiet }).setOrigin(0.5);
      this.add([prev, next, this.label]);
    }
    scene.add.existing(this);
  }

  set(page: number, total: number) {
    this.total = Math.max(1, total);
    this.page = Phaser.Math.Clamp(page, 0, this.total - 1);
    const value = `${this.page + 1} / ${this.total}`;
    this.label?.setText(value);
    this.stepper?.setCaption(value).setArrowsEnabled(this.page > 0, this.page < this.total - 1);
    this.setVisible(this.total > 1);
    return this;
  }

  get current() {
    return this.page;
  }

  flip(dir: number) {
    const next = Phaser.Math.Clamp(this.page + dir, 0, this.total - 1);
    if (next !== this.page) this.onChange(next);
  }
}
