import type Phaser from 'phaser';
import type { Blueprint, Item } from '../data/types';
import { blueprintTooltip } from './BlueprintTile';
import { Button } from './Button';
import { ARTIFACT_SLOT_SIZE } from './CharacterEquipmentSlot';
import { createItemIcon } from './ItemIcon';
import { Modal } from './Modal';
import { Pager } from './Pager';
import { dottedLine } from './Panel';
import { Slot } from './Slot';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';
import type { TooltipContent } from './Tooltip';
import { voxelIcon } from './VoxelIcon';

export interface ItemPickerEntry {
  uid?: string;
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
  emptyItemText: string;
  blueprints: readonly Blueprint[];
  craft?: (blueprint: Blueprint) => void;
  focusEntry?: { uid: string; onShow: (slot: Slot) => void };
}

const CELL = ARTIFACT_SLOT_SIZE;
const CELL_GAP = 14;
const ICON_SIZE = CELL - 20;
const COLUMNS = 7;
const HEADING_H = 36;
const EMPTY_H = 20;
const SECTION_GAP = 12;

export function openItemPicker(scene: Phaser.Scene, opts: ItemPickerOptions) {
  const { current, entries, blueprints, focusEntry } = opts;
  const bag = entries.filter((entry) => entry.source === 'rucksack');
  const inventory = entries.filter((entry) => entry.source === 'inventory');
  const currentHeight = current ? CELL + 28 : 0;
  const height = 98 + currentHeight + [bag, inventory, blueprints].reduce((sum, group) =>
    sum + HEADING_H + (group.length ? CELL : EMPTY_H) + SECTION_GAP, 0) - SECTION_GAP;
  const modal = new Modal(scene, { title: opts.title, width: 640, height, closeStyle: 'parchment' });
  const { content, innerW: w } = modal.card;
  let y = 0;
  if (current) {
    const center = CELL / 2;
    const labelX = CELL + 16;
    const slot = new Slot(scene, center, center, { size: CELL, tooltip: current.tooltip });
    slot.setContent(createItemIcon(scene, current.item, ICON_SIZE), current.count).setItemGems(current.item);
    content.add(slot);
    content.add(text(scene, labelX, center - 22, 'СЕЙЧАС', { size: 11, color: COLOR.inkQuiet, letterSpacing: 1 }));
    content.add(text(scene, labelX, center - 6, current.item.name, { kind: 'display', size: 20 }));
    content.add(new Button(scene, w - 120, center, current.clearLabel, {
      variant: 'beige', width: 240, height: 40, size: current.clearLabel.length > 14 ? 13 : 17,
      onClick: () => { modal.close(); current.clear(); },
    }));
    content.add(dottedLine(scene, 0, CELL + 14, w));
    y = currentHeight;
  }

  const section = <T>(title: string, empty: string, items: readonly T[], makeSlot: (entry: T, x: number) => Slot, page = 0) => {
    content.add(text(scene, 0, y + 7, title, { kind: 'display', size: 19 }));
    if (items.length) {
      const grid = scene.add.container(0, y + HEADING_H + CELL / 2);
      content.add(grid);
      const pages = Math.ceil(items.length / COLUMNS);
      const pager = pages > 1 ? new Pager(scene, w - 77, y + 16, (next) => draw(next)) : undefined;
      if (pager) content.add(pager);
      const draw = (page: number) => {
        grid.removeAll(true);
        pager?.set(page, pages);
        items.slice(page * COLUMNS, (page + 1) * COLUMNS).forEach((entry, i) => {
          grid.add(makeSlot(entry, CELL / 2 + i * (CELL + CELL_GAP)));
        });
      };
      draw(page);
    } else {
      content.add(text(scene, 0, y + HEADING_H, empty, { size: 15, color: COLOR.inkQuiet }));
    }
    y += HEADING_H + (items.length ? CELL : EMPTY_H) + SECTION_GAP;
  };

  const itemSlot = (entry: ItemPickerEntry, x: number) => {
    const { item } = entry;
    const blocked = opts.blocked?.(item);
    const slot = new Slot(scene, x, 0, {
      size: CELL,
      tooltip: () => opts.tooltip(entry),
      onClick: blocked ? undefined : () => { modal.close(); entry.pick(); },
    });
    slot.setContent(createItemIcon(scene, item, ICON_SIZE), entry.count).setItemGems(item);
    if (blocked) slot.setAlpha(0.4);
    if (focusEntry && focusEntry.uid === entry.uid) focusEntry.onShow(slot);
    return slot;
  };
  const focusPage = (items: ItemPickerEntry[]) => {
    const index = focusEntry ? items.findIndex((entry) => entry.uid === focusEntry.uid) : -1;
    return Math.floor(Math.max(0, index) / COLUMNS);
  };
  section('В рюкзаке', `В рюкзаке нет ${opts.emptyItemText}.`, bag, itemSlot, focusPage(bag));
  section('В инвентаре', `В инвентаре нет ${opts.emptyItemText}.`, inventory, itemSlot, focusPage(inventory));
  section('Собрать', 'Отсутствуют чертежи.', blueprints, (blueprint, x) => {
    const slot = new Slot(scene, x, 0, {
      size: CELL,
      tooltip: () => blueprintTooltip(blueprint, false),
      onClick: opts.craft ? () => { modal.close(); opts.craft?.(blueprint); } : undefined,
    });
    return slot.setContent(voxelIcon(scene, 0, 0, {
      blocks: blueprint.blocks, width: ICON_SIZE, height: ICON_SIZE, maxBlockPx: 20,
    }));
  });
  return modal;
}
