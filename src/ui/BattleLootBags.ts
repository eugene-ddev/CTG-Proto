import type Phaser from 'phaser';
import { panel } from './Panel';
import { text } from './text';
import { WOOD_COLOR } from './theme';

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
