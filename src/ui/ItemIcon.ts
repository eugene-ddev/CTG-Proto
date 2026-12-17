import Phaser from 'phaser';
import { getBlueprint, itemModel } from '../data/catalog';
import type { Item, PotionItem, ResourceItem } from '../data/types';
import { STAT_COLOR } from './theme';
import { shade } from '../render/iso';
import { CHEST_ICON_MODEL, FIST_ICON_MODEL } from './actionIconModels';
import { RESOURCE_ICON_MODELS } from './resourceIconModels';
import { voxelIcon } from './VoxelIcon';

export function fistIcon(scene: Phaser.Scene, size = 34) {
  return voxelIcon(scene, 0, 0, { ...FIST_ICON_MODEL, width: size, height: size, maxBlockPx: size / 4 });
}

export function chestIcon(scene: Phaser.Scene, size = 44) {
  return voxelIcon(scene, 0, 0, { ...CHEST_ICON_MODEL, width: size, height: size, maxBlockPx: size / 4 });
}

/**
 * Иконка предмета: изометрическая модель его чертежа. Запасной вариант для зелья
 * без чертежа — нарисованный флакон цвета характеристики.
 */
export function createItemIcon(scene: Phaser.Scene, item: Item, size: number) {
  if (item.kind === 'resource') return resourceIcon(scene, item, size);
  if (!item.blueprintId) return item.kind === 'potion' ? potionIcon(scene, item, size) : scene.add.graphics();
  const bp = getBlueprint(item.blueprintId);
  // перекрашиваемые блоки (жидкость зелья, камень) — цвет этого варианта
  const tint = item.kind === 'potion' || item.kind === 'gem' ? parseInt(item.tint.slice(1), 16) : undefined;
  const blocks = 'itemLevel' in item ? itemModel(item.id, item.itemLevel)?.blocks ?? bp.blocks : bp.blocks;
  return voxelIcon(scene, 0, 0, {
    blocks,
    width: size,
    height: size,
    maxBlockPx: size / 4,
    colorOf: tint === undefined ? undefined : (i) => (blocks[i].tinted ? tint : undefined),
  });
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
export function cubeItemIcon(scene: Phaser.Scene, item: ResourceItem, size: number, color?: number) {
  return voxelIcon(scene, 0, 0, {
    blocks: [{ shape: 'cube', pos: [0, 0, 0], rot: [0, 0, 0], color: item.tint, opacity: item.opacity, cubeMaterial: item.cubeType }],
    width: size, height: size, maxBlockPx: size / 2,
    colorOf: color === undefined ? undefined : () => color,
  });
}

function resourceIcon(scene: Phaser.Scene, item: ResourceItem, size: number) {
  if (item.icon === 'cube') return cubeItemIcon(scene, item, size);
  return voxelIcon(scene, 0, 0, { ...RESOURCE_ICON_MODELS[item.icon], width: size, height: size, maxBlockPx: size / 4 });
}
