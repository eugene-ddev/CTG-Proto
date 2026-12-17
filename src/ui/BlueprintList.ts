import Phaser from 'phaser';
import type { BlueprintGroup } from '../data/catalog';
import type { Blueprint } from '../data/types';
import { BLUEPRINT_STACK_STEP, BLUEPRINT_TILE_H as TILE_H, BLUEPRINT_TILE_W as TILE_W, BlueprintTile } from './BlueprintTile';
import { isDragRelease } from './dragGuard';
import type { ScrollArea } from './ScrollArea';
import { text } from './text';
import { surfacePalette, type ContentSurface } from './theme';
import { Tooltip } from './Tooltip';

const COLS = 4;
const ROW_GAP = 20;
const ROW_STEP = TILE_H + ROW_GAP;
const HEADER_H = 38;
const EDGE = BLUEPRINT_STACK_STEP * 2;

interface TileState {
  locked: boolean;
  affordable: boolean;
  prerequisite?: Blueprint;
}

interface BlueprintListOpts {
  stateOf: (bp: Blueprint) => TileState;
  onSelect: (bp: Blueprint) => void;
  onToggle?: (expandedId: string | undefined) => void;
  surface?: ContentSurface;
}

interface Point { x: number; y: number }

/** Обычные карточки и одна развёрнутая цепочка используют общую область прокрутки. */
export class BlueprintList {
  readonly tiles = new Map<string, BlueprintTile>();
  private readonly stacks = new Map<string, BlueprintTile>();
  private groups: readonly BlueprintGroup[] = [];
  private expanded?: string;
  private animation?: Phaser.Tweens.Tween;

  constructor(private readonly area: ScrollArea, private readonly opts: BlueprintListOpts) {
    area.once(Phaser.GameObjects.Events.DESTROY, () => this.animation?.remove());
  }

  show(groups: readonly BlueprintGroup[], expanded?: string) {
    this.groups = groups;
    this.expanded = expanded;
    this.refresh();
  }

  reveal(bp: Blueprint) {
    const tile = this.tiles.get(bp.id);
    if (tile) this.area.reveal(tile.y, tile.height);
  }

  updateAffordability() {
    for (const group of this.groups) {
      for (const bp of group.blueprints) {
        this.tiles.get(bp.id)?.setAffordable(this.opts.stateOf(bp).affordable);
      }
    }
  }

  refresh(origin?: Point) {
    const { scene, content, w } = this.area;
    const previous = new Map([...this.tiles, ...this.stacks].map(([id, tile]) => [id, { x: tile.x, y: tile.y }]));
    this.animation?.remove();
    this.animation = undefined;
    content.removeAll(true);
    this.tiles.clear();
    this.stacks.clear();
    const step = (w - TILE_W - EDGE) / (COLS - 1);
    const palette = surfacePalette(scene, this.opts.surface);
    const motions: { object: BlueprintTile; from: Point; to: Point; delay: number; enter: boolean }[] = [];
    const fade: Phaser.GameObjects.Container[] = [];
    let col = 0;
    let y = 0;
    let expandedTop: number | undefined;

    const addTile = (bp: Blueprint, point: Point, group?: BlueprintGroup, index?: number) => {
      const { locked, affordable, prerequisite } = this.opts.stateOf(bp);
      const tile = new BlueprintTile(scene, point.x, point.y, bp, {
        locked, prerequisite, stack: group?.blueprints.length, showProgress: index !== undefined,
        onClick: () => {
          if (this.animation) return;
          if (group) this.toggle(group.id, tile);
          else this.opts.onSelect(bp);
        },
      });
      tile.setAffordable(affordable);
      content.add(tile);
      this.tiles.set(bp.id, tile);
      if (group) this.stacks.set(group.id, tile);
      if (!origin) return;
      const enter = index !== undefined;
      const from = enter ? origin : previous.get(group?.id ?? bp.id) ?? previous.get(bp.id) ?? origin;
      const delay = index === undefined ? 0 : Math.min(index, 9) * 12;
      if (enter) tile.setAlpha(0);
      tile.setPosition(from.x, from.y);
      motions.push({ object: tile, from, to: point, delay, enter });
    };

    for (const group of this.groups) {
      const [first] = group.blueprints;
      const linked = group.blueprints.length > 1;
      if (!linked || group.id !== this.expanded) {
        addTile(first, { x: Math.round(col * step), y }, linked ? group : undefined);
        if (++col === COLS) {
          col = 0;
          y += ROW_STEP;
        }
        continue;
      }
      if (col > 0) y += ROW_STEP;
      col = 0;
      expandedTop = y;
      const header = groupHeading(scene, w - EDGE, y, group.title, this.opts.surface, () => this.toggle(group.id, header));
      content.add(header);
      fade.push(header);
      y += HEADER_H;
      let prev: Point | undefined;
      group.blueprints.forEach((bp, i) => {
        const row = Math.floor(i / COLS);
        const n = i % COLS;
        const point = { x: Math.round((row % 2 ? COLS - 1 - n : n) * step), y: y + row * ROW_STEP };
        if (prev) {
          const arrow = chainArrow(scene, prev, point, palette.divider);
          content.add(arrow);
          fade.push(arrow);
        }
        addTile(bp, point, undefined, i);
        prev = point;
      });
      y += Math.ceil(group.blueprints.length / COLS) * ROW_STEP;
    }
    const height = y + (col > 0 ? TILE_H + EDGE : 0);
    this.area.layout(height);
    if (!origin) return;
    if (expandedTop !== undefined) this.area.reveal(expandedTop, HEADER_H + TILE_H);
    for (const object of fade) object.setAlpha(0);
    this.animation = scene.tweens.addCounter({
      from: 0, to: 348, duration: 348,
      onUpdate: (tween) => {
        const time = tween.getValue() ?? 0;
        for (const { object, from, to, delay, enter } of motions) {
          const progress = Phaser.Math.Clamp((time - delay) / 240, 0, 1);
          const eased = Phaser.Math.Easing.Cubic.Out(progress);
          object.setPosition(Phaser.Math.Linear(from.x, to.x, eased), Phaser.Math.Linear(from.y, to.y, eased));
          if (enter) object.setAlpha(eased);
        }
        for (const object of fade) object.setAlpha(Phaser.Math.Clamp((time - 120) / 180, 0, 1));
        this.area.layout(height);
      },
      onComplete: () => { this.animation = undefined; },
    });
  }

  private toggle(id: string, origin: Point) {
    if (this.animation) return;
    Tooltip.for(this.area.scene).hide();
    this.expanded = this.expanded === id ? undefined : id;
    this.opts.onToggle?.(this.expanded);
    this.refresh({ x: origin.x, y: origin.y });
  }
}

function groupHeading(scene: Phaser.Scene, width: number, y: number, title: string, surface: ContentSurface | undefined, close: () => void) {
  const palette = surfacePalette(scene, surface);
  const heading = text(scene, 0, 5, title, { kind: 'display', size: 23, color: palette.ink });
  const line = scene.add.rectangle(0, 30, width, 1, palette.divider, 0.4).setOrigin(0);
  const mark = scene.add.graphics({ x: width - 18, y: 13 })
    .lineStyle(2, palette.divider).lineBetween(-6, 3, 0, -3).lineBetween(0, -3, 6, 3);
  const hit = scene.add.zone(0, 0, width, 34).setOrigin(0).setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => heading.setAlpha(0.75)).on('pointerout', () => heading.setAlpha(1));
  hit.on('pointerup', () => !isDragRelease(scene) && close());
  return scene.add.container(0, y, [heading, line, mark, hit]);
}

function chainArrow(scene: Phaser.Scene, from: Point, to: Point, color: number) {
  const down = from.y !== to.y;
  const positive = down || to.x > from.x;
  const length = down ? ROW_GAP - 6 : Math.abs(to.x - from.x) - TILE_W - 12;
  const x = down ? from.x + TILE_W / 2 : Math.min(from.x, to.x) + TILE_W + 6;
  const y = down ? from.y + TILE_H + 3 : from.y + TILE_H / 2;
  const tip = positive ? length : 0;
  const tail = positive ? 0 : length;
  const wing = tip + (positive ? -5 : 5);
  const mark = scene.add.graphics().lineStyle(2, color, 0.9);
  if (down) mark.lineBetween(0, 0, 0, tip).lineBetween(-4, wing, 0, tip).lineBetween(0, tip, 4, wing);
  else mark.lineBetween(tail, 0, tip, 0).lineBetween(wing, -4, tip, 0).lineBetween(tip, 0, wing, 4);
  const bounds = down ? scene.add.zone(-4, 0, 8, length) : scene.add.zone(0, -4, length, 8);
  return scene.add.container(x, y, [bounds.setOrigin(0), mark]);
}
