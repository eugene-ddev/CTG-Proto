// Карточка предмета: иконка, имя, строки свойств, прокачка, описание — в ScrollArea.
// Общая для инвентаря и правой колонки персонажа; кнопки действий — у вызывающего, под областью.
import type Phaser from 'phaser';
import { COMBAT, getItem, hasItem } from '../data/catalog';
import { perkOf } from '../core/battle';
import { createSpreadView } from './SpreadView';
import { effectDescription, itemDescription, itemRows, itemSummary, weaponPerkText } from '../data/labels';
import type { ArtifactSettings, Item, ItemKind } from '../data/types';
import { Button } from './Button';
import { createItemIcon } from './ItemIcon';
import { dottedLine } from './Panel';
import type { ScrollArea } from './ScrollArea';
import { Slot } from './Slot';
import { text } from './text';
import { surfacePalette, type ContentSurface } from './theme';
import { attachTooltip } from './Tooltip';
import { uiIcon } from './UiIcon';

/** Высота строки «подпись — значение» и добавка между строками переносимого текста. */
const ROW_H = 32;
const LINE_GAP = 3;
/** Неактивные уровни прокачки — бледнее обычного «тихого» текста. */
const PALE = '#b39a7c';

export const KIND_LABEL: Record<ItemKind, string> = { weapon: 'Оружие', artifact: 'Артефакт', gem: 'Камень', potion: 'Зелье', bag: 'Сумка', resource: 'Ресурс' };

export interface ItemInfoRow {
  label: string;
  value: string;
  color?: string;
}

export interface ItemInfoOpts {
  surface?: ContentSurface;
  iconSize?: number;
  count?: number;
  artifactSettings?: ArtifactSettings;
  gems?: { locked: boolean; onCell: (cell: number) => void; onAddCell?: () => void };
  /** Строки сверху (например, урон у этого бойца). */
  extraRows?: ItemInfoRow[];
  /** Строка под описанием (предупреждение, где лежит). */
  note?: { text: string; color?: string };
}

/** Заполнить область карточкой предмета. */
export function fillItemInfo(scene: Phaser.Scene, area: ScrollArea, item: Item, o: ItemInfoOpts = {}) {
  const palette = surfacePalette(scene, o.surface);
  const divider = palette.dark ? palette.divider : 0x9a7a58;
  const c = area.content;
  c.removeAll(true);
  const w = area.w;
  const iconSize = o.iconSize ?? (item.kind === 'weapon' ? 100 : 130);
  const icon = createItemIcon(scene, item, iconSize) as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
  icon.setPosition(w / 2, iconSize / 2 + 4);
  c.add(icon);
  let y = iconSize + 14;
  const gems = item.kind === 'weapon' ? (item.gems ?? []).filter(hasItem) : [];
  if (item.kind === 'weapon') y = gemCells(scene, area, item.gemSlots, gems, y, o.gems);
  const name = text(scene, 0, y, item.name, { kind: 'display', size: 22, wrap: w, surface: o.surface });
  c.add(name);
  y += name.height + 6;
  const kindLine = `${KIND_LABEL[item.kind]} · ${itemSummary(item, o.artifactSettings)}${(o.count ?? 1) > 1 ? ` · ×${o.count}` : ''}`;
  y += area.addLines(0, y, kindLine, { size: 13, color: palette.inkQuiet, wrap: w, lineGap: LINE_GAP });
  y += 14;
  const rows: ItemInfoRow[] = [...(o.extraRows ?? []), ...itemRows(item, o.artifactSettings).filter((r) =>
    r.label !== 'Свойства' && !(item.kind === 'weapon' && (r.label === 'Удар' || r.label === 'Ячейки камней')))];
  for (const r of rows) {
    // строка — один контейнер, чтобы скрывалась целиком
    const row = scene.add.container(0, y);
    const label = text(scene, 0, 0, r.label.toUpperCase(), { size: 12, color: palette.inkQuiet });
    const color = palette.dark && r.color === '#c0281e' ? palette.lose : r.color ?? palette.ink;
    row.add(label);
    const value = text(scene, w, -1, r.value, { kind: 'mono', size: 14, color }).setOrigin(1, 0);
    if (value.width <= w - label.width - 12) {
      row.add(value);
      row.add(dottedLine(scene, 0, ROW_H - 8, w, divider));
      c.add(row);
      y += ROW_H;
      continue;
    }
    // длинное значение (схема удара) — под подписью, с переносом
    value.destroy();
    c.add(row);
    y += 20;
    y += area.addLines(0, y, r.value, { size: 13, color, wrap: w, lineGap: LINE_GAP });
    c.add(scene.add.container(0, y + 3, [
      dottedLine(scene, 0, 0, w, divider),
      scene.add.zone(0, 0, w, 1).setOrigin(0),
    ]));
    y += ROW_H - 16;
  }
  if (item.kind === 'weapon') {
    // все уровни прокачки: взятые — тёмным и жирным, ещё не взятые — бледнее
    const { max } = COMBAT.weaponLevels;
    const pattern = item.pattern ?? 'carry';
    const cur = Math.min(item.itemLevel, max);
    for (const gemId of gems) {
      const gem = getItem(gemId);
      if (gem.kind !== 'gem') continue;
      c.add(text(scene, 0, y, gem.name, { size: 13, weight: 700, color: palette.ink }));
      y += 19;
      for (const effect of gem.effects) y += area.addLines(0, y, effectDescription(effect), { size: 13, color: palette.ink, wrap: w, lineGap: LINE_GAP }) + 2;
      y += 6;
    }
    y += 16;
    c.add(text(scene, 0, y, 'ПРОКАЧКА', { size: 12, color: palette.inkQuiet, letterSpacing: 1 }));
    y += 22;
    for (let lvl = 1; lvl <= max; lvl++) {
      const on = lvl <= cur; // взятые уровни (включая предыдущие) — тёмные
      const color = on ? palette.ink : palette.dark ? palette.inkQuiet : PALE;
      c.add(text(scene, 0, y, `Уровень ${lvl}`, { size: 13, weight: 700, color }));
      y += 20;
      // схема удара этого уровня кубами; ещё не взятый — бледнее
      const perk = perkOf({ id: item.id, itemLevel: lvl });
      const view = createSpreadView(scene, w / 2, y + 42, w, 84, pattern, perk).setAlpha(on ? 1 : 0.45);
      c.add(view);
      y += 88;
      const desc = weaponPerkText(item.id, pattern, lvl);
      y += area.addLines(0, y, desc.charAt(0).toUpperCase() + desc.slice(1), { size: 13, weight: on ? 700 : undefined, color, wrap: w, lineGap: LINE_GAP });
      y += 10;
    }
  }
  y += 12;
  y += area.addLines(0, y, itemDescription(item), { size: 13, color: palette.inkQuiet, wrap: w, lineGap: LINE_GAP });
  if (item.kind === 'bag') {
    y += 8;
    c.add(text(scene, 0, y, `ВМЕСТИМОСТЬ · ${item.capacity} ЯЧ.`, { size: 12, color: palette.inkQuiet, letterSpacing: 1 }));
    y += 18;
  }
  if (o.note) {
    y += 12;
    y += area.addLines(0, y, o.note.text, { size: 13, color: o.note.color ?? palette.ink, wrap: w, lineGap: LINE_GAP });
  }
  area.layout(y + 4);
}

const GEM_CELL = 52;
const GEM_STEP = 66;

function gemCells(
  scene: Phaser.Scene, area: ScrollArea, cells: number, gems: string[], top: number, actions?: ItemInfoOpts['gems'],
): number {
  const add = actions?.onAddCell;
  const columns = cells + Number(!!add);
  if (!columns) return top;
  const x = (area.w - (columns - 1) * GEM_STEP) / 2;
  const y = top + GEM_CELL / 2;
  const note = actions?.locked ? 'Доступно после серии арены.' : undefined;
  const pick = actions?.locked ? undefined : actions?.onCell;
  for (let k = 0; k < cells; k++) {
    const gemId = gems[k];
    const gem = gemId ? getItem(gemId) : null;
    const slot = new Slot(scene, x + k * GEM_STEP, y, {
      size: GEM_CELL,
      tooltip: () => (gem
        ? { title: gem.name, note: [itemDescription(gem), note ?? (pick ? 'Клик — заменить или вынуть.' : '')].filter(Boolean).join('\n\n') }
        : { title: 'Пустая ячейка камня', note: note ?? (pick ? 'Клик — выбрать камень.' : undefined) }),
      onClick: pick ? () => pick(k) : undefined,
    });
    if (gem) slot.setContent(createItemIcon(scene, gem, GEM_CELL - 16));
    area.content.add(slot);
  }
  if (add) {
    const button = new Button(scene, x + cells * GEM_STEP, y, '', {
      variant: 'wood', width: 58, height: GEM_CELL, icon: uiIcon(scene, 'plus', 'light', 27), onClick: add,
    }).setEnabled(!actions?.locked);
    attachTooltip(button.hit, () => ({ title: 'Открыть ячейку камня', note }));
    area.content.add(button);
  }
  return top + GEM_CELL + 10;
}
