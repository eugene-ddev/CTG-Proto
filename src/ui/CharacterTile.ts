import type Phaser from 'phaser';
import { skinColorOf, skinPatternOf } from '../data/skins';
import type { BlockGeometry, Stat } from '../data/types';
import { isDragRelease } from './dragGuard';
import { panel } from './Panel';
import { text } from './text';
import { STAT_COLOR, WOOD_COLOR } from './theme';
import { attachTooltip } from './Tooltip';
import { VoxelView } from './VoxelView';

interface CharacterTileOpts {
  name: string;
  blueprintId: string;
  skinId?: string;
  blocks: BlockGeometry[];
  blockStats: Stat[];
  selected: boolean;
  active?: boolean;
  summary?: string;
  yaw?: number;
  onSelect: () => void;
}

/** Карточка выбора бойца в списке персонажей и в модальном окне арены. */
export function characterTile(scene: Phaser.Scene, x: number, y: number, width: number, opts: CharacterTileOpts) {
  const row = scene.add.container(x, y);
  const horizontal = opts.summary !== undefined;
  const h = horizontal ? 68 : 85;
  row.add(panel(scene, 0, 0, width, h, horizontal && !opts.selected ? 'beige' : 'light'));
  if (opts.selected) row.add(scene.add.graphics()
    .lineStyle(horizontal ? 3 : 2, horizontal ? 0x4a2a12 : 0x805026)
    .strokeRoundedRect(1, 1, width - 2, h - 2, horizontal ? 8 : 7));
  row.add(new VoxelView(scene, horizontal ? 44 : width / 2, 34, {
    blocks: opts.blocks, width: horizontal ? 70 : width - 16, height: horizontal ? 56 : 55,
    maxBlockPx: horizontal ? 9 : 10, yaw: opts.yaw,
    colorOf: (i) => skinColorOf(opts.blueprintId, opts.skinId, i) ?? STAT_COLOR[opts.blockStats[i]],
    pattern: skinPatternOf(opts.blueprintId, opts.skinId),
  }));
  if (horizontal) {
    row.add([
      text(scene, 90, 10, opts.name, { kind: 'display', size: 20 }),
      text(scene, 90, 40, opts.summary!, { size: 13, color: WOOD_COLOR.inkQuiet }),
    ]);
  } else {
    const name = text(scene, width / 2, 70, opts.name, { size: 15, weight: 700 }).setOrigin(0.5);
    row.add(name.setScale(Math.min(1, (width - 10) / name.width)));
  }
  if (opts.active) row.add(scene.add.circle(width - 12, 12, 4, 0x5c9d3e).setStrokeStyle(1, 0x36592a));
  const hit = scene.add.zone(0, 0, width, h).setOrigin(0).setInteractive({ useHandCursor: true });
  hit.on('pointerup', () => !isDragRelease(scene) && opts.onSelect());
  if (opts.active) attachTooltip(hit, () => ({ title: `${opts.name} · активный` }));
  row.add(hit);
  return row;
}
