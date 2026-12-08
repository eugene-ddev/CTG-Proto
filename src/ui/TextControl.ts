import type Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { text, type TextOpts } from './text';
import { WOOD_COLOR } from './theme';

interface TextControlOpts extends TextOpts {
  onClick: () => void;
  hoverColor?: string;
  hoverBackground?: string;
}

/** Нажимаемая текстовая ссылка или вкладка. */
export function textControl(scene: Phaser.Scene, x: number, y: number, label: string, opts: TextControlOpts) {
  const control = text(scene, x, y, label, opts).setInteractive({ useHandCursor: true });
  let baseColor = control.style.color;
  let baseBackground = control.style.backgroundColor;
  control.on('pointerover', () => {
    baseColor = control.style.color;
    baseBackground = control.style.backgroundColor;
    if (opts.hoverColor) control.setColor(opts.hoverColor);
    if (opts.hoverBackground) control.setBackgroundColor(opts.hoverBackground);
  });
  control.on('pointerout', () => {
    if (opts.hoverColor) control.setColor(baseColor);
    if (opts.hoverBackground) control.setBackgroundColor(baseBackground);
  });
  control.on('pointerup', () => !isDragRelease(scene) && opts.onClick());
  return control;
}

export function textTab(scene: Phaser.Scene, x: number, y: number, title: string, size: number, onClick: () => void) {
  return textControl(scene, x, y, title, { kind: 'display', size, color: WOOD_COLOR.inkQuiet, onClick });
}

export function selectTextTab(tab: Phaser.GameObjects.Text, active: boolean) {
  tab.setColor(active ? WOOD_COLOR.ink : WOOD_COLOR.inkQuiet).setFontStyle(active ? 'bold' : '');
}
