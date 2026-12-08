import Phaser from 'phaser';
import { blueprintCost } from '../data/catalog';
import { blueprintSummary } from '../data/labels';
import type { Blueprint } from '../data/types';
import { isDragRelease } from './dragGuard';
import { panel } from './Panel';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';
import { attachTooltip, type TooltipContent } from './Tooltip';
import { VoxelView } from './VoxelView';

export const BLUEPRINT_TILE_W = 186;
export const BLUEPRINT_TILE_H = 152;

interface BlueprintTileOpts {
  locked: boolean;
  onClick: () => void;
  tooltip: () => TooltipContent;
}

/** Кнопка чертежа с предпросмотром модели и статусом открытия. */
export class BlueprintTile extends Phaser.GameObjects.Container {
  private readonly cost: number;
  private readonly costText: Phaser.GameObjects.Text;
  private readonly locked: boolean;

  constructor(scene: Phaser.Scene, x: number, y: number, blueprint: Blueprint, opts: BlueprintTileOpts) {
    super(scene, x, y);
    const w = BLUEPRINT_TILE_W;
    const h = BLUEPRINT_TILE_H;
    const inset = 26;
    const nameY = h - 52;
    this.locked = opts.locked;
    this.cost = blueprintCost(blueprint);
    this.costText = text(scene, w - inset, nameY + 3, opts.locked ? 'ЗАКРЫТ' : `${this.cost} куб.`, {
      size: 12, weight: 700, color: opts.locked ? COLOR.lose : COLOR.ink,
    }).setOrigin(1, 0);

    const view = new VoxelView(scene, w / 2, 60, {
      blocks: blueprint.blocks, width: w - 2 * inset, height: 72, maxBlockPx: 24,
      neutral: true, yaw: blueprint.kind === 'character' ? 180 : 0,
    });
    const name = text(scene, inset, nameY, blueprint.name, { kind: 'display', size: 18 });
    const titleW = w - 2 * inset - this.costText.width - 8;
    if (name.width > titleW) name.setFontSize(Math.floor(18 * titleW / name.width));
    const summary = text(scene, inset, nameY + 22, blueprintSummary(blueprint), { size: 11, color: COLOR.inkQuiet });
    summary.setScale(Math.min(1, (w - 2 * inset) / summary.width));
    if (opts.locked) {
      view.setAlpha(0.35);
      name.setColor(COLOR.inkQuiet);
    }

    const hover = scene.add.graphics().lineStyle(3, 0x4a2a12, 1).strokeRoundedRect(1, 1, w - 2, h - 2, 8).setVisible(false);
    const hit = scene.add.zone(w / 2, h / 2, w, h).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => hover.setVisible(true)).on('pointerout', () => hover.setVisible(false));
    hit.on('pointerup', () => !isDragRelease(scene) && opts.onClick());
    attachTooltip(hit, opts.tooltip);
    this.add([panel(scene, 0, 0, w, h, 'framedParchment'), view, name, summary, this.costText, hover, hit]);
    this.setSize(w, h);
    scene.add.existing(this);
  }

  setAvailableCubes(cubes: number) {
    if (!this.locked) this.costText.setColor(cubes >= this.cost ? COLOR.ink : COLOR.lose);
  }
}
