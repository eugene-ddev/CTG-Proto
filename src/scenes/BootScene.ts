import Phaser from 'phaser';
import { preloadUiTextures } from '../ui/textures';
import { preloadWoodTable, preloadWoodTextures, registerWoodTextures } from '../ui/woodTextures';
import { SCENE } from './keys';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE.boot);
  }

  preload() {
    preloadUiTextures(this);
    preloadWoodTable(this);
    preloadWoodTextures(this);
  }

  create() {
    registerWoodTextures(this);
    this.scene.launch(SCENE.environment);
    this.scene.launch(SCENE.debug);
    this.scene.start(SCENE.login);
  }
}
