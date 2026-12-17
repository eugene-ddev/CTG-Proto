import Phaser from 'phaser';
import { GAME_W } from './theme';

export const WIDE_UI_MARGIN = 123;

/** Мировая координата левого края. Центр раскладки остаётся в GAME_W / 2. */
export function viewportLeft(scene: Phaser.Scene) {
  return (GAME_W - scene.scale.width) / 2;
}

/** На широком экране панели расходятся до линии медальонов, сохраняя базовую раскладку в 16:9. */
export function contentEdgeOffset(scene: Phaser.Scene, baseMargin: number) {
  return Math.min(0, viewportLeft(scene) + Math.max(0, WIDE_UI_MARGIN - baseMargin));
}

export function watchViewport(scene: Phaser.Scene, update: () => void, owner?: Phaser.GameObjects.GameObject) {
  scene.scale.on(Phaser.Scale.Events.RESIZE, update);
  const stop = () => scene.scale.off(Phaser.Scale.Events.RESIZE, update);
  if (owner) owner.once(Phaser.GameObjects.Events.DESTROY, stop);
  else scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
  update();
}

export function centerViewport(scene: Phaser.Scene) {
  watchViewport(scene, () => {
    scene.cameras.main.setSize(scene.scale.width, scene.scale.height).centerOnX(GAME_W / 2);
  });
}

export function anchorToEdge<T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform>(
  object: T, edge: 'left' | 'right', baseMargin = WIDE_UI_MARGIN,
): T {
  const { scene, x } = object;
  watchViewport(scene, () => object.setX(x + (edge === 'left' ? 1 : -1) * contentEdgeOffset(scene, baseMargin)), object);
  return object;
}
