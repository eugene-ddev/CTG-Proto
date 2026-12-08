import Phaser from 'phaser';
import { getBlueprint, getItem, itemModel } from '../data/catalog';
import type { BlockGeometry, Item, PotionItem, ResourceItem } from '../data/types';
import { STAT_COLOR } from './theme';
import { shade } from '../render/iso';
import { CHEST_ICON_MODEL, FIST_ICON_MODEL } from './actionIconModels';
import { RESOURCE_ICON_MODELS } from './resourceIconModels';
import { VoxelView } from './VoxelView';

export interface PotionCharges {
  left: number;
  max: number;
}

export function fistIcon(scene: Phaser.Scene, size = 34) {
  return new VoxelView(scene, 0, 0, { ...FIST_ICON_MODEL, width: size, height: size, maxBlockPx: size / 4 });
}

export function chestIcon(scene: Phaser.Scene, size = 44) {
  return new VoxelView(scene, 0, 0, { ...CHEST_ICON_MODEL, width: size, height: size, maxBlockPx: size / 4 });
}

/**
 * Иконка предмета: изометрическая модель его чертежа. Запасной вариант для зелья
 * без чертежа — нарисованный флакон цвета статы.
 */
export function createItemIcon(scene: Phaser.Scene, item: Item, size: number, charges?: PotionCharges): Phaser.GameObjects.GameObject {
  if (item.kind === 'resource') return resourceIcon(scene, item, size);
  if (!item.blueprintId) return item.kind === 'potion' ? potionIcon(scene, item, size) : scene.add.graphics();
  const bp = getBlueprint(item.blueprintId);
  // перекрашиваемые блоки (жидкость зелья, камень) — цвет этого варианта
  const tint = item.kind === 'potion' || item.kind === 'gem' ? parseInt(item.tint.slice(1), 16) : undefined;
  const model = 'itemLevel' in item ? itemModel(item.id, item.itemLevel)?.blocks ?? bp.blocks : bp.blocks;
  const blocks = item.kind === 'potion' && charges ? potionBlocks(model, charges) : model;
  return new VoxelView(scene, 0, 0, {
    blocks,
    width: size,
    height: size,
    maxBlockPx: size / 4,
    colorOf: tint === undefined ? undefined : (i) => (blocks[i].tinted ? tint : undefined),
  });
}

/** Оптическая поправка для модели рюкзака с правой застёжкой в круглой кнопке. */
export function createRucksackShortcutIcon(scene: Phaser.Scene, itemId: string) {
  return scene.add.container(itemId === 'rucksack' ? -2 : 0, 0, [createItemIcon(scene, getItem(itemId), 35)]);
}

/** Оставить геометрию флакона из чертежа и заменить опустевшие кубы прозрачными. */
function potionBlocks(blocks: BlockGeometry[], { left, max }: PotionCharges): BlockGeometry[] {
  if (left >= max) return blocks;
  const bottom = blocks.filter((b) => b.tinted).sort((a, b) => a.pos[1] - b.pos[1])[0];
  if (!bottom) return blocks;
  const glass = blocks.map((b) => b.tinted && !(left > 1 && b.pos[1] === bottom.pos[1])
    ? { ...b, tinted: false, color: '#edf6f8', opacity: b === bottom && left === 1 ? 0.3 : 0.7 }
    : b);
  if (left === 1) {
    const [x, y, z] = bottom.pos;
    glass.push({ ...bottom, pos: [x, y - 0.1, z], scale: 0.8 });
  }
  return glass;
}

function potionIcon(scene: Phaser.Scene, item: PotionItem, size: number) {
  const g = scene.add.graphics();
  const color = STAT_COLOR[item.restoreStat];
  const big = item.restoreAmount > 1;
  const r = size * (big ? 0.3 : 0.22); // радиус колбы
  const cy = size * 0.12;
  const neckW = r * 0.62;
  const neckH = r * 0.75;
  // колба
  g.fillStyle(shade(color, 0.7), 1).fillCircle(0, cy, r);
  g.fillStyle(color, 1).fillCircle(0, cy + r * 0.12, r * 0.86);
  g.fillStyle(0xffffff, 0.35).fillCircle(-r * 0.35, cy - r * 0.25, r * 0.22);
  // горлышко и пробка
  g.fillStyle(0xd9d4c8, 1).fillRect(-neckW / 2, cy - r - neckH + 2, neckW, neckH);
  g.fillStyle(0x8a5a2b, 1).fillRect(-neckW / 2 - 2, cy - r - neckH - r * 0.28, neckW + 4, r * 0.34);
  g.lineStyle(1.5, 0x2b1a0a, 0.7).strokeCircle(0, cy, r);
  return g;
}

/** Значки ресурсов. */
function resourceIcon(scene: Phaser.Scene, item: ResourceItem, size: number) {
  if (item.icon !== 'cube') {
    const model = RESOURCE_ICON_MODELS[item.icon];
    return new VoxelView(scene, 0, 0, { ...model, width: size, height: size, maxBlockPx: size / 4 });
  }
  const g = scene.add.graphics();
  const c = parseInt(item.tint.slice(1), 16);
  const cy = 2;
  const r = size * 0.3;
  const w = r * 0.87;
  const h = r * 0.58;
  const top = [0, cy - r, w, cy - r + h, 0, cy - r + 2 * h, -w, cy - r + h];
  const left = [-w, cy - r + h, 0, cy - r + 2 * h, 0, cy + r, -w, cy + r - h];
  const right = [w, cy - r + h, 0, cy - r + 2 * h, 0, cy + r, w, cy + r - h];
  const pts = (a: number[]) => [0, 2, 4, 6].map((i) => new Phaser.Math.Vector2(a[i], a[i + 1]));
  g.fillStyle(shade(c, 1.15), 1).fillPoints(pts(top), true);
  g.fillStyle(shade(c, 0.85), 1).fillPoints(pts(left), true);
  g.fillStyle(shade(c, 0.65), 1).fillPoints(pts(right), true);
  g.lineStyle(1.5, 0x2b1a0a, 0.6);
  for (const f of [top, left, right]) g.strokePoints(pts(f), true);
  return g;
}
