import Phaser from 'phaser';
import { fullscreenHelp, isFullscreen, toggleFullscreen } from '../mobile';
import type { Item } from '../data/types';
import { Button } from './Button';
import { isDragRelease } from './dragGuard';
import { chestIcon, createItemIcon } from './ItemIcon';
import { panel } from './Panel';
import { text } from './text';
import { DEPTH, GAME_W, WOOD_COLOR } from './theme';
import { attachTooltip } from './Tooltip';
import { uiIcon, uiIconTexture, type UiIconTone } from './UiIcon';

export const ARENA_ICON_BUTTON = { width: 88, height: 80 } as const;
export const INFO_ICON_BUTTON_SIZE = 24;
const INFO_FRAME_SIZE = 18;

/** Компактная кнопка для строк: тонкая рамка и зона нажатия 24 × 24. */
export function outlinedInfoIconButton(scene: Phaser.Scene, x: number, y: number, tone: UiIconTone, onClick: () => void) {
  const light = tone === 'light';
  const color = Phaser.Display.Color.HexStringToColor(light ? WOOD_COLOR.lightQuiet : WOOD_COLOR.inkQuiet).color;
  const half = INFO_FRAME_SIZE / 2;
  const frame = scene.add.graphics();
  const icon = uiIcon(scene, 'info', tone, 14);
  const hit = scene.add.zone(0, 0, INFO_ICON_BUTTON_SIZE, INFO_ICON_BUTTON_SIZE).setInteractive({ useHandCursor: true });
  const draw = (hovered: boolean) => {
    frame.clear();
    if (hovered) frame.fillStyle(color, 0.14).fillRoundedRect(-half, -half, INFO_FRAME_SIZE, INFO_FRAME_SIZE, 3);
    frame.lineStyle(1, color, hovered ? 0.95 : 0.55)
      .strokeRoundedRect(0.5 - half, 0.5 - half, INFO_FRAME_SIZE - 1, INFO_FRAME_SIZE - 1, 3);
    icon.setAlpha(hovered ? 1 : 0.76);
  };

  let pressed: number | undefined;
  hit.on('pointerover', () => draw(true));
  hit.on('pointerout', () => { pressed = undefined; draw(false); });
  hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    if (pointer.leftButtonDown()) pressed = pointer.id;
  });
  hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (pressed !== pointer.id) return;
    pressed = undefined;
    if (isDragRelease(scene)) return;
    draw(false);
    onClick();
  });
  draw(false);

  return Object.assign(scene.add.container(x, y, [frame, icon, hit]), { hit });
}

export function addFighterButton(scene: Phaser.Scene, x: number, y: number, width: number, onClick: () => void) {
  const icon = uiIcon(scene, 'plus', 'dark', 20);
  const button = new Button(scene, x, y, '', { variant: 'beige', width, height: 43, icon, onClick });
  attachTooltip(button.hit, () => ({ title: 'Создать персонажа' }));
  return button;
}

export function battleMenuButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const icon = uiIcon(scene, 'list', 'dark', 24);
  return new Button(scene, x, y, '', { variant: 'beige', width: 56, height: 50, icon, onClick });
}

export function backIconButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const icon = uiIcon(scene, 'left', 'dark', 34);
  return new Button(scene, x, y, '', { variant: 'beige', ...ARENA_ICON_BUTTON, icon, onClick });
}

export function rewardsButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  return new Button(scene, x, y, '', { variant: 'beige', ...ARENA_ICON_BUTTON, icon: chestIcon(scene), onClick });
}

export function rucksackShortcutButton(
  scene: Phaser.Scene, x: number, y: number,
  item: Item, used: number, capacity: number, onClick: () => void,
  note = 'Посмотреть содержимое и сменить снаряжение.',
) {
  const button = new Button(scene, x, y, '', { variant: 'beige', ...ARENA_ICON_BUTTON, onClick });
  const icon = scene.add.container(capacity ? -5 : 0, capacity ? -4 : 0, [createItemIcon(scene, item, 38)]);
  button.addAt(icon, button.getIndex(button.hit));
  const count = text(scene, 26, 22, '', {
    kind: 'mono', size: 10, weight: 700, color: WOOD_COLOR.ink,
  }).setOrigin(1, 1);
  button.addAt(count, button.getIndex(button.hit));
  const setUsage = (used: number, capacity: number) => count.setText(`${used}/${capacity}`).setVisible(capacity > 0);
  setUsage(used, capacity);
  attachTooltip(button.hit, () => ({ title: 'Рюкзак', note }));
  return Object.assign(button, { setUsage });
}

export function fullscreenButton(scene: Phaser.Scene, x: number, y: number) {
  let help: Phaser.GameObjects.Container | undefined;
  const icon = uiIcon(scene, isFullscreen() ? 'collapse' : 'expand', 'light', 27);
  const button = new Button(scene, x, y, '', {
    variant: 'wood', width: 58, height: 52, icon, onClick: () => {
      help?.destroy();
      void toggleFullscreen().then((ok) => {
        if (ok || !button.active || !scene.sys.isActive()) return;
        help?.destroy();
        const w = 492;
        const note = text(scene, 20, 17, fullscreenHelp(), { size: 18, wrap: w - 40 });
        const notice = scene.add.container(GAME_W - w - 14, 78, [
          panel(scene, 0, 0, w, note.height + 34, 'light'), note,
        ]).setDepth(DEPTH.tooltip);
        help = notice;
        scene.time.delayedCall(7000, () => notice.destroy());
      });
    },
  }).setDepth(2);
  const refreshIcon = () => icon.setTexture(uiIconTexture(scene, isFullscreen() ? 'collapse' : 'expand', 'light'));
  document.addEventListener('fullscreenchange', refreshIcon);
  document.addEventListener('webkitfullscreenchange', refreshIcon);
  icon.once(Phaser.GameObjects.Events.DESTROY, () => {
    document.removeEventListener('fullscreenchange', refreshIcon);
    document.removeEventListener('webkitfullscreenchange', refreshIcon);
  });
  attachTooltip(button.hit, () => ({ title: isFullscreen() ? 'Выйти из полноэкранного режима' : 'На весь экран' }));
  return button;
}
