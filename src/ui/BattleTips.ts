import type Phaser from 'phaser';
import type { ArenaTheme } from '../game/battleGraphics';
import tips from './battleTips.json';
import { balancedWordWrap } from './balancedWordWrap';
import { isDragRelease } from './dragGuard';
import { outlinedInfoIcon } from './IconControls';
import { text } from './text';
import { WOOD_COLOR } from './theme';
import { uiIcon, uiIconTexture } from './UiIcon';

export const ARENA_TIP_WIDTH = 390;
export const BATTLE_TIP_SLOT_GAP = 8;

export function arenaTip(kind: keyof typeof tips, seed: number): string | undefined {
  const entries = tips[kind];
  return entries.length ? entries[seed % entries.length] : undefined;
}

export function arenaTipPanel(scene: Phaser.Scene, x: number, y: number, theme: ArenaTheme,
  { backdrop = true, anchor = 'top' }: { backdrop?: boolean; anchor?: 'top' | 'bottom' } = {}) {
  const width = ARENA_TIP_WIDTH;
  const shade = backdrop ? scene.add.graphics() : undefined;
  const paddingY = 9;
  const textInset = 36;
  const label = text(scene, -width / 2 + textInset, paddingY, '', { size: 14, wrap: width - 2 * textInset, align: 'left' })
    .setOrigin(0, 0).setWordWrapCallback(balancedWordWrap);
  const iconY = paddingY + label.getTextMetrics().fontSize / 2;
  const tone = theme === 'light' ? 'dark' : 'light';
  const infoIcon = outlinedInfoIcon(scene, -width / 2 + 18, iconY, tone);
  const closeX = width / 2 - 18;
  const closeIcon = uiIcon(scene, 'close', tone, 12).setPosition(closeX, iconY).setAlpha(0.75);
  const closeHit = scene.add.zone(closeX, iconY, 32, 32);
  const root = scene.add.container(x, y, [label, infoIcon.root, closeIcon, closeHit]).setVisible(false);
  if (shade) root.addAt(shade, 0);
  let dismissed = false;
  let pressed: number | undefined;

  const setVisible = (visible: boolean) => {
    if (root.visible === visible) return;
    root.setVisible(visible);
    if (visible) closeHit.setInteractive({ useHandCursor: true });
    else closeHit.disableInteractive();
  };
  closeHit.on('pointerover', () => closeIcon.setAlpha(1));
  closeHit.on('pointerout', () => {
    pressed = undefined;
    closeIcon.setAlpha(0.75);
  });
  closeHit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    if (pointer.leftButtonDown()) pressed = pointer.id;
  });
  closeHit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (pressed !== pointer.id) return;
    pressed = undefined;
    if (isDragRelease(scene)) return;
    dismissed = true;
    setVisible(false);
  });

  let light = theme === 'light';
  const drawBackdrop = () => {
    shade?.clear().fillStyle(light ? 0xe2e6ee : 0x303036, 0.65)
      .fillRoundedRect(-width / 2, 0, width, root.height, 8);
  };
  const setTheme = (next: ArenaTheme) => {
    light = next === 'light';
    label.setColor(backdrop ? (light ? '#555b64' : WOOD_COLOR.light) : WOOD_COLOR.ink);
    infoIcon.setTone(light ? 'dark' : 'light');
    closeIcon.setTexture(uiIconTexture(scene, 'close', light ? 'dark' : 'light'));
    if (root.height > 0) drawBackdrop();
  };
  setTheme(theme);
  return { root, setTheme, show(message?: string) {
    if (dismissed) return;
    if (message && label.text !== message) {
      label.setText(message);
      root.setSize(width, label.height + 2 * paddingY);
      if (anchor === 'bottom') root.setY(y - root.height);
      drawBackdrop();
    }
    setVisible(!!message);
  } };
}
