// Слой 3D-боя в сцене Phaser: three.js рисует в свой canvas, кадр копируется в текстуру Phaser.
// Так 3D лежит под интерфейсом (полоски, слоты, числа урона) без наложения DOM-элементов.
import Phaser from 'phaser';
import type { BattleGraphics } from '../game/battleGraphics';
import { Arena3D } from './Arena3D';
import { viewportLeft, watchViewport } from '../ui/viewport';

let counter = 0;

export class Battle3DLayer {
  readonly arena: Arena3D;
  readonly image: Phaser.GameObjects.Image;
  private readonly key = `battle3d-${++counter}`;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly glCanvas = document.createElement('canvas');

  constructor(
    private readonly scene: Phaser.Scene, width: number, height: number, graphics: Readonly<BattleGraphics>,
    private readonly allowIdleSway: () => boolean,
  ) {
    this.arena = new Arena3D(this.glCanvas, width, height, graphics);
    this.texture = scene.textures.createCanvas(this.key, this.glCanvas.width, this.glCanvas.height)!;
    this.image = scene.add.image(0, 0, this.key).setOrigin(0).setDisplaySize(width, height);
    let displayedWidth = width;
    watchViewport(scene, () => {
      const currentWidth = scene.scale.width;
      if (currentWidth === displayedWidth) return;
      displayedWidth = currentWidth;
      this.arena.setViewportWidth(currentWidth);
      this.texture.setSize(this.glCanvas.width, this.glCanvas.height);
      this.image.setX(viewportLeft(scene)).setSizeToFrame().setDisplaySize(currentWidth, height);
    }, this.image);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
  }

  private update(_time: number, delta: number) {
    this.arena.update(delta, this.allowIdleSway());
    this.texture.context.drawImage(this.glCanvas, 0, 0);
    this.texture.refresh();
  }

  private destroy() {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
    this.arena.dispose();
    this.scene.textures.remove(this.key);
  }
}

/** Three.js требует WebGL 2. Без него бой рисуется 2D-изометрией. */
export function webglAvailable(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}
