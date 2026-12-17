import type Phaser from 'phaser';
import { itemModel } from '../data/catalog';
import { modelView, PEDESTAL_SPIN_SPEED } from './modelView';
import type { VoxelViewOpts } from './VoxelView';

type LobbyFighterOpts = Pick<VoxelViewOpts, 'blocks' | 'slots' | 'yaw' | 'colorOf' | 'pattern' | 'lookOf' | 'equipped' | 'slotEffects'>;

/** Модель главного меню и её контактная тень на полу. */
export function lobbyFighterView(scene: Phaser.Scene, x: number, y: number, opts: LobbyFighterOpts, scale = 1) {
  const hand = opts.slots?.findIndex((slot) => slot.type === 'Hand');
  const viewOpts: VoxelViewOpts = {
    ...opts,
    width: 574 * scale,
    height: 324 * scale,
    maxBlockPx: 80 * scale,
    pedestal: 'fit',
    fitEquipment: opts.slots?.map((_, index) => index === hand ? itemModel('rustySword') : null),
    interactive: true,
    slotMarkers: false,
    idle: true,
    spinSpeed: PEDESTAL_SPIN_SPEED / 4,
  };
  return modelView(scene, x, y, viewOpts);
}
