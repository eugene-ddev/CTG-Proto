import Phaser from 'phaser';
import { Button } from './Button';
import { panel } from './Panel';
import { text, type TextOpts } from './text';
import { uiIcon } from './UiIcon';

const ARROW_WIDTH = 38;
const ARROW_GAP = 6;

/** Значение в пергаментной рамке между двумя кнопками. Центр в (x, y). */
export class Stepper extends Phaser.GameObjects.Container {
  private readonly label: Phaser.GameObjects.Text;
  private readonly labelWidth: number;
  private readonly previousButton: Button;
  private readonly nextButton: Button;

  constructor(scene: Phaser.Scene, x: number, y: number, width: number, height: number, onStep: (direction: -1 | 1) => void, labelStyle: TextOpts) {
    super(scene, x, y);
    const centerWidth = width - 2 * (ARROW_WIDTH + ARROW_GAP);
    const arrowX = (width - ARROW_WIDTH) / 2;
    const arrow = (direction: -1 | 1) => new Button(scene, direction * arrowX, 0, '', {
      variant: 'wood', width: ARROW_WIDTH, height: height - 6,
      icon: uiIcon(scene, direction < 0 ? 'left' : 'right', 'light', 17),
      onClick: () => onStep(direction),
    });

    this.label = text(scene, 0, 0, '', labelStyle).setOrigin(0.5);
    this.labelWidth = centerWidth - 22;
    this.previousButton = arrow(-1);
    this.nextButton = arrow(1);
    this.add([
      panel(scene, -centerWidth / 2, -height / 2, centerWidth, height, 'framedParchment'),
      this.label, this.previousButton, this.nextButton,
    ]);
    this.setSize(width, height);
    scene.add.existing(this);
  }

  setCaption(value: string) {
    this.label.setText(value);
    this.label.setScale(Math.min(1, this.labelWidth / Math.max(1, this.label.width)));
    return this;
  }

  setArrowsEnabled(previous: boolean, next: boolean) {
    this.previousButton.setEnabled(previous);
    this.nextButton.setEnabled(next);
    return this;
  }
}
