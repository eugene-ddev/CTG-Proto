import type Phaser from 'phaser';
import type { Item } from '../data/types';
import { createItemIcon } from './ItemIcon';
import { RUCKSACK_EQUIPMENT_SLOT_SIZE } from './RucksackPanel';
import { Slot, type SlotOpts } from './Slot';

const EQUIPMENT_SCALE = 1.2;
export const ARTIFACT_SLOT_SIZE = 49 * EQUIPMENT_SCALE;

export function characterEquipmentSlot(scene: Phaser.Scene, x: number, y: number, opts: Pick<SlotOpts, 'tooltip' | 'onClick'> & {
  item: Item | null;
  artifact: boolean;
  compact: boolean;
  selected: boolean;
}) {
  const { item, artifact, compact, selected, tooltip, onClick } = opts;
  const size = compact ? RUCKSACK_EQUIPMENT_SLOT_SIZE * EQUIPMENT_SCALE : artifact ? ARTIFACT_SLOT_SIZE : 64 * EQUIPMENT_SCALE;
  const slot = new Slot(scene, x, y, {
    size, alternate: true, tint: artifact ? 0xc3a3ec : undefined, tooltip, onClick,
  });
  if (item) slot.setContent(createItemIcon(scene, item, size - 13 * EQUIPMENT_SCALE)).setItemGems(item);
  return slot.setSelected(selected);
}
