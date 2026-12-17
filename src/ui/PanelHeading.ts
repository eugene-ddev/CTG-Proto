import type Phaser from 'phaser';
import { Button } from './Button';
import { INFO_ICON_BUTTON_SIZE, outlinedInfoIconButton } from './IconControls';
import { Modal } from './Modal';
import { ScrollArea } from './ScrollArea';
import { text } from './text';
import { COLOR, WOOD_COLOR, surfacePalette, usesWoodTheme, type ContentSurface } from './theme';

const INFO_GAP = 8;

interface PanelHeadingOpts {
  align?: 'left' | 'center';
  surface?: ContentSurface | 'dark';
  compact?: boolean;
  width?: number;
  info?: string;
  infoHeight?: number;
}

function showInformation(scene: Phaser.Scene, title: string, note: string, height = 270) {
  const modal = new Modal(scene, { title, width: 540, height });
  const { content, innerW, innerH } = modal.card;
  const copy = new ScrollArea(scene, 0, 0, innerW - 16, innerH - 52);
  content.add([copy, new Button(scene, innerW / 2, innerH - 20, 'Закрыть', {
    variant: 'beige', width: 164, height: 40, onClick: () => modal.close(),
  })]);
  copy.layout(copy.addLines(0, 0, note, { size: 16, wrap: copy.w, lineGap: 4 }));
}

/** Заголовок с привязкой к середине строки по вертикали. */
export function panelHeading(scene: Phaser.Scene, x: number, y: number, title: string, opts: PanelHeadingOpts = {}) {
  const wood = usesWoodTheme(scene);
  const palette = wood ? WOOD_COLOR : COLOR;
  const dark = opts.surface === 'dark';
  const content = surfacePalette(scene, opts.surface === 'arena' ? 'arena' : 'parchment');
  const label = text(scene, 0, 0, title.toUpperCase(), {
    kind: wood ? 'body' : 'display',
    size: opts.compact ? 17 : wood ? 21 : 24,
    weight: wood ? 700 : undefined,
    color: dark ? palette.title : content.ink,
  }).setOrigin(0, 0.5);
  const extra = opts.info ? INFO_ICON_BUTTON_SIZE + INFO_GAP : 0;
  if (opts.width !== undefined && label.width + extra > opts.width) {
    label.setScale(Math.max(1, opts.width - extra) / label.width);
  }
  const start = opts.align === 'center' ? -(label.displayWidth + extra) / 2 : 0;
  const group = scene.add.container(x, y, [label.setX(start)]);
  const note = opts.info;
  if (note) {
    group.add(outlinedInfoIconButton(scene, start + label.displayWidth + INFO_GAP + INFO_ICON_BUTTON_SIZE / 2, 0,
      dark ? 'light' : content.iconTone, () => showInformation(scene, title, note, opts.infoHeight)));
  }
  return group;
}
