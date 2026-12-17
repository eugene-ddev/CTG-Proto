import type Phaser from 'phaser';
import type { LootEntry } from '../core/arena';
import { bagSlots, itemOf } from '../core/character';
import { itemDescription, itemRows } from '../data/labels';
import { enableSlotDrag } from './bagDrag';
import { crossButton } from './CrossButton';
import { createItemIcon } from './ItemIcon';
import { panel } from './Panel';
import { Slot } from './Slot';
import { text } from './text';
import { WOOD_COLOR } from './theme';
import type { TooltipContent } from './Tooltip';
import { withUpgrade } from './upgradeTip';

const COLUMN_GAP = 14;
const PADDING = 16;
const GRID_TOP = 62;
const CELL_GAP = 8;
const MAX_CELL = 58;

function fitGrid(w: number, h: number, items: number) {
  const firstColumns = Math.max(1, Math.floor((w + CELL_GAP) / (MAX_CELL + CELL_GAP)));
  let cell = 1;
  let columns = firstColumns;
  for (let cols = firstColumns; cols <= Math.max(firstColumns, items); cols++) {
    const rows = Math.max(1, Math.ceil(items / cols));
    const maxW = (w - (cols - 1) * CELL_GAP) / cols;
    const maxH = (h - (rows - 1) * CELL_GAP) / rows;
    const size = Math.floor(Math.min(MAX_CELL, maxW, maxH));
    if (size > cell) {
      cell = size;
      columns = cols;
    }
    if (cell === MAX_CELL) break;
  }
  return { cell, columns };
}

interface BattleLootSlotsOpts {
  loot: LootEntry[];
  bag: ReturnType<typeof bagSlots>;
  onTake: (from: number, to?: number) => void;
  onDrop?: (from: number) => void;
  onMove?: (from: number, to: number) => void;
  lesson?: { lootIndex: number; bagIndex: number; hint: string };
}

/** Нажатие берёт предмет в первую подходящую ячейку, перетаскивание указывает конкретную. */
export function battleLootSlots(scene: Phaser.Scene, body: Phaser.GameObjects.Container, w: number, y: number, h: number,
  { loot, bag, onTake, onDrop, onMove, lesson }: BattleLootSlotsOpts) {
  const layout = battleLootBags(scene, body, w, y, h, {
    loot: loot.length, capacity: bag.length, used: bag.filter(Boolean).length,
  }, lesson?.hint ?? 'Нажми или перетащи предмет в свой рюкзак.');
  const size = layout.cell;
  const iconSize = Math.round(size * .69);
  const tooltipOf = (entry: LootEntry) => {
    const it = itemOf(entry);
    return withUpgrade({ title: it.name, rows: itemRows(it).map(r => [r.label, r.value, r.color] as [string, string, string?]), note: itemDescription(it) } as TooltipContent, it);
  };
  const canTake = (i: number) => !lesson || i === lesson.lootIndex;
  const lootCells = loot.map((entry, i) => {
    const it = itemOf(entry);
    const { x, y } = layout.position('opponent', i);
    const slot = new Slot(scene, x, y, { size, alternate: true, tooltip: () => tooltipOf(entry),
      onClick: canTake(i) ? () => onTake(i) : undefined });
    slot.setContent(createItemIcon(scene, it, iconSize), entry.count).setItemGems(it);
    if (lesson) slot.setAlpha(canTake(i) ? 1 : .45).setSelected(canTake(i));
    body.add(slot);
    return slot;
  });
  const bagCells = bag.map((entry, i) => {
    const { x, y } = layout.position('player', i);
    const slot = new Slot(scene, x, y, { size, alternate: true, tooltip: () => {
      if (!entry) return null;
      const tip = tooltipOf(entry);
      return onDrop ? { ...tip, note: `${tip.note ?? ''}\n× или перетащи к луту врага — выбросить.`.trim() } : tip;
    } });
    if (entry) slot.setContent(createItemIcon(scene, itemOf(entry), iconSize), entry.count).setItemGems(itemOf(entry));
    if (lesson?.bagIndex === i) slot.setSelected(true);
    body.add(slot);
    if (entry && onDrop) body.add(crossButton(scene, x + size / 2 - 7, y - size / 2 + 7, () => onDrop(i),
      'Выбросить (ляжет к луту врага)', Math.min(8, size / 6)));
    return slot;
  });
  enableSlotDrag(scene, lootCells, loot.map((e, i) => canTake(i) ? itemOf(e) : null), iconSize, onTake, bagCells,
    lesson ? (_, to) => !bag[to] : undefined);
  if (onDrop && onMove) enableSlotDrag(scene, bagCells, bag.map(e => e && itemOf(e)), iconSize, (from, to) => {
    if (to >= bagCells.length) onDrop(from);
    else if (to !== from) onMove(from, to);
  }, [...bagCells, ...lootCells]);
  return { lootCells, bagCells };
}

/** Два рюкзака в окне победы, с одинаковыми ячейками даже при разной вместимости. */
export function battleLootBags(
  scene: Phaser.Scene, body: Phaser.GameObjects.Container, w: number, top: number, h: number,
  counts: { loot: number; capacity: number; used: number }, pickupHint: string,
) {
  const columnW = (w - COLUMN_GAP) / 2;
  const gridW = columnW - PADDING * 2;
  const right = columnW + COLUMN_GAP;
  const { cell, columns } = fitGrid(gridW, h - GRID_TOP - PADDING, Math.max(counts.loot, counts.capacity));
  const columnStep = (gridW - cell) / Math.max(1, columns - 1);
  const rowStep = cell + CELL_GAP;
  const opponentHint = text(scene, PADDING, top + 35, counts.loot ? pickupHint : 'Всё забрано.', {
    size: 12, color: WOOD_COLOR.lightQuiet, wrap: gridW,
  });
  const playerTitle = text(scene, right + PADDING, top + 13, counts.capacity ? `РЮКЗАК БОЙЦА · ${counts.used}/${counts.capacity}` : 'РЮКЗАКА НЕТ', {
    size: 14, weight: 700, color: WOOD_COLOR.light,
  });
  body.add([
    panel(scene, 0, top, columnW, h, 'leather'),
    panel(scene, right, top, columnW, h, 'leather'),
    text(scene, PADDING, top + 13, 'РЮКЗАК СОПЕРНИКА', { size: 14, weight: 700, color: WOOD_COLOR.light }),
    opponentHint, playerTitle,
  ]);
  if (!counts.capacity) body.add(text(scene, right + PADDING, top + 35, 'Лут некуда положить.', { size: 12, color: WOOD_COLOR.lightQuiet }));
  return {
    cell, opponentHint, playerTitle,
    position(side: 'opponent' | 'player', i: number) {
      return {
        x: (side === 'opponent' ? 0 : right) + PADDING + cell / 2 + (i % columns) * columnStep,
        y: top + GRID_TOP + cell / 2 + Math.floor(i / columns) * rowStep,
      };
    },
  };
}
