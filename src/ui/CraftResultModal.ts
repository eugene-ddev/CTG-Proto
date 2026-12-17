import type Phaser from 'phaser';
import type { Item } from '../data/types';
import { Button } from './Button';
import { createItemIcon } from './ItemIcon';
import { Modal } from './Modal';
import { text } from './text';

interface CraftResultOptions {
  item: Item;
  pieces: number;
  onClose?: () => void;
  action: { label: string; run: () => void };
  note?: string;
}

export function craftResultModal(scene: Phaser.Scene, opts: CraftResultOptions) {
  const modal = new Modal(scene, {
    title: 'Получено', width: 440, height: opts.note ? 370 : 322, showCloseIcon: false, onClose: opts.onClose,
  });
  const { content, innerW: w } = modal.card;
  const icon = createItemIcon(scene, opts.item, 120).setPosition(w / 2, 70);
  const name = opts.pieces > 1 ? `${opts.item.name} ×${opts.pieces}` : opts.item.name;
  content.add([icon, text(scene, w / 2, 148, name, {
    kind: 'display', size: 24, align: 'center', wrap: w,
  }).setOrigin(0.5, 0)]);
  if (opts.note) content.add(text(scene, w / 2, 185, opts.note, {
    size: 14, align: 'center', wrap: w,
  }).setOrigin(0.5, 0));
  const y = opts.note ? 249 : 201;
  const primary = new Button(scene, w / 2 + 95, y, opts.action.label, {
    width: 180, height: 48, size: 20, onClick: opts.action.run,
  });
  content.add([
    new Button(scene, w / 2 - 95, y, 'Закрыть', {
      variant: 'beige', width: 180, height: 48, size: 20, onClick: () => modal.close(),
    }),
    primary,
  ]);
  return { modal, primary };
}
