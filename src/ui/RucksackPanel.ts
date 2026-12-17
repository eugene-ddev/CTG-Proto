import type Phaser from 'phaser';
import { itemOf } from '../core/character';
import type { InventoryEntry } from '../core/state';
import { hasItem } from '../data/catalog';
import { itemDescription, itemRows } from '../data/labels';
import { createItemIcon } from './ItemIcon';
import type { Item } from '../data/types';
import { closeIconButton } from './CloseIconButton';
import { crossButton } from './CrossButton';
import { panel } from './Panel';
import { panelHeading } from './PanelHeading';
import { Slot } from './Slot';
import { text } from './text';
import { WOOD_COLOR as COLOR, surfacePalette, type ContentSurface } from './theme';
import { attachTooltip, Tooltip, type TooltipContent } from './Tooltip';
import { withUpgrade } from './upgradeTip';

const INSET = 23;
const HEADING_CENTER_Y = 34;
export const RUCKSACK_EQUIPMENT_SLOT_SIZE = 48;

export function rucksackPanel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, used: number, capacity: number, compact = false) {
  return [
    panel(scene, x, y, w, h, 'leather'),
    panelHeading(scene, x + INSET, y + HEADING_CENTER_Y, 'Рюкзак', { surface: 'dark', width: w - 92 }),
    text(scene, x + INSET, y + HEADING_CENTER_Y + (compact ? 18 : 22), `${used} из ${capacity} ячеек занято`, { size: 14, color: COLOR.lightQuiet }),
    scene.add.rectangle(x + INSET, y + HEADING_CENTER_Y + (compact ? 41 : 52), w - 2 * INSET, 1, 0xba956a, 0.45).setOrigin(0),
  ];
}

interface RucksackWidgetOptions {
  compact?: boolean;
  selected?: number;
  selectEmpty?: boolean;
  tooltip?: (item: Item) => TooltipContent;
  onSelect: (index: number) => void;
  onClose: () => void;
  onDiscard?: (entry: InventoryEntry, index: number) => void;
}

/** Открытый рюкзак персонажа с общей сеткой для лобби и арены. */
export function rucksackWidget(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number,
  entries: readonly (InventoryEntry | null)[], opts: RucksackWidgetOptions,
) {
  const root = scene.add.container(x, y, rucksackPanel(scene, 0, 0, w, h, entries.filter(Boolean).length, entries.length, opts.compact));
  const close = closeIconButton(scene, w - 32, HEADING_CENTER_Y, 40, 'rivetedWood', opts.onClose);
  attachTooltip(close.hit, () => ({ title: 'Закрыть рюкзак' }));
  root.add(close);

  const columns = 9;
  const gap = 8;
  const size = Math.min(55, Math.floor((w - 2 * INSET - (columns - 1) * gap) / columns));
  const step = size + gap;
  const discardButtons: Phaser.GameObjects.Container[] = [];
  const cells = entries.map((entry, index) => {
    const item = entry && hasItem(entry.itemId) ? itemOf(entry) : null;
    const cx = INSET + size / 2 + index % columns * step;
    const cy = HEADING_CENTER_Y + (opts.compact ? 75 : 99) + Math.floor(index / columns) * step;
    const button = new Slot(scene, cx, cy, {
      size, alternate: true, onClick: item || opts.selectEmpty !== false ? () => {
        Tooltip.for(scene).hide();
        opts.onSelect(index);
      } : undefined,
      tooltip: () => {
        if (!item) return { title: `Ячейка ${index + 1}` };
        if (opts.tooltip) return opts.tooltip(item);
        const rows = itemRows(item).map(({ label, value, color }) => [label, value, color] as [string, string, string?]);
        return withUpgrade({ title: item.name, rows, note: itemDescription(item) }, item);
      },
    });
    if (entry && item) {
      button.setContent(createItemIcon(scene, item, size - 12), entry.count).setItemGems(item);
      const discard = opts.onDiscard;
      if (discard) discardButtons.push(crossButton(scene, cx + size / 2 - 7, cy - size / 2 + 7, () => discard(entry, index), 'Выбросить', 8));
    }
    button.setSelected(opts.selected === index);
    root.add(button);
    return { button, item, count: entry?.count };
  });
  root.add(discardButtons);
  return { root, cells, iconSize: size - 12 };
}

export function rucksackEquipmentRow(
  scene: Phaser.Scene, x: number, y: number, w: number,
  equipment: ReadonlyArray<{ button: Slot; label: string; artifact: boolean }>, slotY = 49,
) {
  const row = scene.add.container(x, y);
  row.add(text(scene, w / 2, 0, 'Снаряжение', { size: 13, color: COLOR.lightQuiet }).setOrigin(0.5));
  const step = Math.min(112, (w - 2 * INSET) / Math.max(1, equipment.length));
  equipment.forEach(({ button, label, artifact }, i) => {
    const center = w / 2 + (i - (equipment.length - 1) / 2) * step;
    row.add([
      button.setPosition(center, slotY),
      text(scene, center, slotY + button.size / 2 + 5, label, {
        size: 12, color: artifact ? '#e5c4ff' : COLOR.lightQuiet, align: 'center', wrap: step - 10,
      }).setOrigin(0.5, 0),
    ]);
  });
  return row;
}

export function rucksackDetails(scene: Phaser.Scene, w: number, item: Item, used: number, capacity: number, surface?: ContentSurface) {
  const palette = surfacePalette(scene, surface);
  const fill = scene.add.graphics().fillStyle(palette.divider, 0.35).fillRect(0, 247, w, 6);
  if (used && capacity) fill.fillStyle(palette.dark ? 0xe6bc89 : 0x8e532b).fillRect(0, 247, w * used / capacity, 6);
  return [
    scene.add.container(w / 2, 128, [createItemIcon(scene, item, 116)]),
    text(scene, 0, 48, item.name, { size: 15, weight: 700, surface }),
    text(scene, 0, 211, 'Занято ячеек', { size: 16, surface }),
    text(scene, w, 208, `${used} / ${capacity}`, { kind: 'mono', size: 21, weight: 700, surface }).setOrigin(1, 0),
    fill,
  ];
}
