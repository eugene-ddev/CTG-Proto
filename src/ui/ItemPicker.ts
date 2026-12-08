import type Phaser from 'phaser';
import type { Item } from '../data/types';
import { Button } from './Button';
import { createItemIcon } from './ItemIcon';
import { Modal } from './Modal';
import { Pager } from './Pager';
import { dottedLine } from './Panel';
import { Slot } from './Slot';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';
import type { TooltipContent } from './Tooltip';

export interface ItemPickerEntry {
  item: Item;
  count: number;
  source: 'inventory' | 'rucksack';
  pick: () => void;
}

interface ItemPickerOptions {
  title: string;
  entries: readonly ItemPickerEntry[];
  current?: { item: Item; count?: number; tooltip?: () => TooltipContent; clear: () => void; clearLabel: string };
  blocked?: (item: Item) => boolean;
  tooltip: (entry: ItemPickerEntry) => TooltipContent;
  emptyText: string;
  onBlueprints?: () => void;
}

export function openItemPicker(scene: Phaser.Scene, opts: ItemPickerOptions) {
  const modal = new Modal(scene, { title: opts.title, width: 640, height: 500, closeStyle: 'parchment' });
  const { content, innerW: w, innerH: h } = modal.card;
  const { current, entries, onBlueprints } = opts;
  let y = 0;
  if (current) {
    const slot = new Slot(scene, 36, 36, { size: 72, tooltip: current.tooltip });
    slot.setContent(createItemIcon(scene, current.item, 52), current.count).setItemGems(current.item);
    content.add(slot);
    content.add(text(scene, 88, 14, 'СЕЙЧАС', { size: 11, color: COLOR.inkQuiet, letterSpacing: 1 }));
    content.add(text(scene, 88, 30, current.item.name, { kind: 'display', size: 20 }));
    content.add(new Button(scene, w - 120, 36, current.clearLabel, {
      variant: 'beige', width: 240, height: 40, size: current.clearLabel.length > 14 ? 13 : 17,
      onClick: () => { modal.close(); current.clear(); },
    }));
    content.add(dottedLine(scene, 0, 86, w));
    y = 98;
  }

  const inBag = entries.filter((entry) => entry.source === 'rucksack').length;
  const inInventory = entries.length - inBag;
  const counts = `В ИНВЕНТАРЕ · ${inInventory}     В РЮКЗАКЕ · ${inBag}`;
  content.add(text(scene, 0, y, counts, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
  content.add(new Button(scene, w - 100, h - 14, 'К чертежам', {
    variant: 'beige', width: 200, height: 40, size: 17,
    onClick: () => { modal.close(); onBlueprints?.(); },
  }).setEnabled(!!onBlueprints));
  y += 22;

  if (!entries.length) {
    content.add(text(scene, w / 2, y + 60, opts.emptyText, { size: 15, color: COLOR.inkQuiet, align: 'center', wrap: w - 40 }).setOrigin(0.5));
    return modal;
  }

  const showSource = inInventory > 0 && inBag > 0;
  const cols = 7;
  const cell = 72;
  const stepX = (w - cell) / (cols - 1);
  const stepY = cell + (showSource ? 24 : 10);
  const rows = Math.max(1, Math.floor((h - y - 40) / stepY));
  const perPage = cols * rows;
  const pages = Math.ceil(entries.length / perPage);
  const grid = scene.add.container(0, y);
  const pager = new Pager(scene, w / 2, h - 14, (page) => draw(page));
  content.add([grid, pager]);

  const draw = (page: number) => {
    grid.removeAll(true);
    pager.set(page, pages);
    entries.slice(page * perPage, (page + 1) * perPage).forEach((entry, i) => {
      const { item } = entry;
      const blocked = opts.blocked?.(item);
      const x = cell / 2 + (i % cols) * stepX;
      const y = Math.floor(i / cols) * stepY;
      const slot = new Slot(scene, x, y + cell / 2, {
        size: cell,
        tooltip: () => opts.tooltip(entry),
        onClick: blocked ? undefined : () => { modal.close(); entry.pick(); },
      });
      slot.setContent(createItemIcon(scene, item, cell - 20), entry.count).setItemGems(item);
      if (blocked) slot.setAlpha(0.4);
      grid.add(slot);
      if (showSource) {
        const label = entry.source === 'rucksack' ? 'Рюкзак' : 'Инвентарь';
        grid.add(text(scene, x, y + cell + 2, label, { size: 11, color: COLOR.inkQuiet }).setOrigin(0.5, 0));
      }
    });
  };
  draw(0);
  return modal;
}
