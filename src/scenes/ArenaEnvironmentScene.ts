import Phaser from 'phaser';
import { battleGraphics, type ArenaTheme } from '../game/battleGraphics';
import { arenaBackgroundTexture } from '../ui/Background';
import { SCENE } from './keys';
import { watchViewport } from '../ui/viewport';

/** Общий фон под игровыми экранами и 2D-боем. */
export class ArenaEnvironmentScene extends Phaser.Scene {
  private background!: Phaser.GameObjects.Image;
  private theme: ArenaTheme = 'dark';

  constructor() {
    super(SCENE.environment);
  }

  create() {
    this.theme = battleGraphics().arenaTheme;
    this.background = this.add.image(0, 0, arenaBackgroundTexture(this, this.theme, this.scale.width)).setOrigin(0);
    watchViewport(this, () => this.updateBackground(), this.background);
    this.scene.sendToBack();
  }

  setTheme(theme: ArenaTheme) {
    this.theme = theme;
    this.updateBackground();
  }

  private updateBackground() {
    this.background.setTexture(arenaBackgroundTexture(this, this.theme, this.scale.width));
  }
}
