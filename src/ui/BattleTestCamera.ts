import Phaser from 'phaser';
import { Button } from './Button';
import { setDragging } from './dragGuard';
import { text } from './text';
import { GAME_W, WOOD_COLOR } from './theme';
import { Tooltip, attachTooltip } from './Tooltip';
import { uiIcon } from './UiIcon';

export interface BattleTestCameraView {
  yaw: number;
  tilt: number;
  zoom: number;
}

export const DEFAULT_BATTLE_TEST_VIEW: Readonly<BattleTestCameraView> = { yaw: 0, tilt: 0, zoom: 1 };
const angleFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

/** Жесты работают над ареной, кнопки зума доступны и с тачскрина. */
export function addBattleTestCameraControls(scene: Phaser.Scene, view: BattleTestCameraView, apply: () => void, defaultPitch?: number) {
  const centre = GAME_W / 2;
  const zone = scene.add.zone(centre, 333, GAME_W - 32, 376).setInteractive({ cursor: 'grab' });
  const y = 548;
  text(scene, centre, y - 44, 'Потяни для поворота · колёсико или щипок для зума', { size: 14, color: WOOD_COLOR.lightQuiet })
    .setOrigin(0.5, 1).setStroke('#251509', 3);
  const readout = text(scene, centre, y - 24, '', { kind: 'mono', size: 15, color: WOOD_COLOR.light })
    .setOrigin(0.5, 1).setStroke('#251509', 3);
  const refresh = () => {
    apply();
    const yaw = Phaser.Math.Wrap(Math.round(view.yaw * 10) / 10, 0, 360);
    const tilt = defaultPitch === undefined ? '' : ` · Наклон ${angleFormat.format(defaultPitch + view.tilt)}°`;
    readout.setText(`Зум ${Math.round(view.zoom * 100)}% · Поворот ${angleFormat.format(yaw)}°${tilt}`);
  };
  const pointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  const zoomBy = (factor: number) => {
    view.zoom = Phaser.Math.Clamp(view.zoom * factor, 0.7, 1.65);
    refresh();
  };
  const cursor = (value: string) => {
    if (!zone.input) return;
    zone.input.cursor = value;
    scene.input.setCursor(zone.input);
  };
  const startDrag = () => {
    if (dragging) return;
    dragging = true;
    setDragging(scene, true);
    Tooltip.for(scene).hide();
    cursor('grabbing');
  };

  zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
    if (!p.primaryDown || pointers.size >= 2) return;
    pointers.set(p.id, { x: p.x, y: p.y });
    if (pointers.size === 2) startDrag();
  });
  zone.on('wheel', (_p: Phaser.Input.Pointer, _dx: number, dy: number) => {
    zoomBy(Math.exp(-dy * 0.0015));
  });
  const move = (p: Phaser.Input.Pointer) => {
    const previous = pointers.get(p.id);
    if (!previous || !p.isDown) return;
    if (pointers.size === 2) {
      const other = [...pointers].find(([id]) => id !== p.id)![1];
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(p.x - other.x, p.y - other.y);
      if (before > 0 && after > 0) zoomBy(after / before);
    } else {
      const dx = p.x - previous.x;
      const dy = p.y - previous.y;
      if (!dragging && Math.hypot(dx, dy) < 5) return;
      startDrag();
      view.yaw = Phaser.Math.Wrap(view.yaw - dx * 0.35, 0, 360);
      if (defaultPitch !== undefined) view.tilt = Phaser.Math.Clamp(view.tilt + dy * 0.25, -20, 40);
      refresh();
    }
    pointers.set(p.id, { x: p.x, y: p.y });
  };
  const clear = () => {
    pointers.clear();
    dragging = false;
    if (zone.input) zone.input.cursor = 'grab';
    scene.input.resetCursor();
    setDragging(scene, false);
  };
  const release = (p: Phaser.Input.Pointer) => {
    if (!pointers.delete(p.id) || pointers.size || !dragging) return;
    dragging = false;
    const world = scene.cameras.main.getWorldPoint(p.x, p.y);
    if (zone.getBounds().contains(world.x, world.y)) cursor('grab');
    else if (zone.input) zone.input.cursor = 'grab';
    // Кнопка под отпущенным пальцем ещё видит флаг жеста.
    scene.time.delayedCall(0, () => { if (!dragging) setDragging(scene, false); });
  };
  scene.input.on('pointermove', move).on('pointerup', release).on('pointerupoutside', release);
  scene.game.events.on(Phaser.Core.Events.BLUR, clear);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.input.off('pointermove', move).off('pointerup', release).off('pointerupoutside', release);
    scene.game.events.off(Phaser.Core.Events.BLUR, clear);
    clear();
  });

  for (const [x, name, factor, title] of [[centre - 87, 'minus', 1 / 1.18, 'Отдалить'], [centre + 87, 'plus', 1.18, 'Приблизить']] as const) {
    const icon = uiIcon(scene, name, 'dark', 16);
    const button = new Button(scene, x, y, '', { width: 42, height: 36, variant: 'beige', icon, onClick: () => zoomBy(factor) });
    attachTooltip(button.hit, () => ({ title }));
  }
  new Button(scene, centre, y, 'Сброс вида', {
    width: 124, height: 36, variant: 'wood', onClick: () => {
      Object.assign(view, DEFAULT_BATTLE_TEST_VIEW);
      refresh();
    },
  });
  refresh();
}
