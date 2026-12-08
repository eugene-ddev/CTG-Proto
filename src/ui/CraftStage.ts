import Phaser from 'phaser';
import type { BlockGeometry, Vec3 } from '../data/types';
import { prepareModel, projectModel, rx, shade } from '../render/iso';
import { Button } from './Button';
import { setDragging } from './dragGuard';
import { modelView, type ModelView } from './modelView';
import { text } from './text';
import { GAME_H, GAME_W, WOOD_COLOR } from './theme';
import { uiIcon } from './UiIcon';
import { DRAG_DEG_PER_PX, DRAG_THRESHOLD, fitModel, lighten, pedestalExtent, type VoxelViewOpts } from './VoxelView';

const CENTER_Y = 360;
const MODEL_Y = -24;
const VIEW_TOP = 94;
const VIEW_BOTTOM = 613;
const PILE_SIZE = 22;
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 1.55;
const PILE_CELLS: Array<{ pos: Vec3; rot: Vec3 }> = [
  { pos: [0, 0, 0], rot: [0, 6, 0] },
  { pos: [-1.27, 0.09, -0.19], rot: [2, -12, 7] },
  { pos: [0.81, 0.06, 1.16], rot: [5, 28, 1] },
  { pos: [1.25, 0.04, -0.3], rot: [0, -22, -4] },
  { pos: [-0.37, 0.05, 1.14], rot: [-5, 12, 0] },
  { pos: [0.15, 1.08, -0.04], rot: [6, 24, -7] },
];
const PILE_TOP = PILE_CELLS.length - 1;

export interface CraftPile {
  color: number;
  label?: string;
  onPick?: () => void;
}

interface PileVisual {
  root: Phaser.GameObjects.Container;
  light: Phaser.GameObjects.Graphics;
  view: ModelView;
}

interface PointerStart {
  pointer: Phaser.Input.Pointer;
  x: number;
  y: number;
  yaw: number;
}

function paintBlocks(g: Phaser.GameObjects.Graphics, faces: ReturnType<typeof projectModel>, size: number, color: number) {
  for (const face of faces) {
    const points: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < face.points.length; i += 2) points.push(new Phaser.Math.Vector2(face.points[i] * size, face.points[i + 1] * size));
    g.fillStyle(shade(color, face.light), face.opacity).fillPoints(points, true);
    g.lineStyle(1, shade(color, face.light * 0.49), 0.74).strokePoints(points, true);
  }
}

/** Полноэкранная площадка сборки. Модель вращается и масштабируется независимо от кучек и UI. */
export class CraftStage {
  readonly view: ModelView;
  readonly hint: Phaser.GameObjects.Text;
  private readonly root: Phaser.GameObjects.Container;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly floorShadow: Phaser.GameObjects.Ellipse;
  private readonly piles = new Map<number, PileVisual>();
  private readonly effects: Phaser.GameObjects.Container;
  private readonly left: Button;
  private readonly right: Button;
  private readonly zoomValue: Phaser.GameObjects.Text;
  private readonly zoomIn: Button;
  private readonly zoomOut: Button;
  private readonly fingers = new Map<number, PointerStart>();
  private readonly layout: { width: number };
  private readonly disk: ReturnType<typeof pedestalExtent>;
  private readonly zoomHeight: number;
  private pinch?: { distance: number; zoom: number };
  private moved = false;
  private zoom = 1;

  constructor(private readonly scene: Phaser.Scene, opts: VoxelViewOpts, piles: CraftPile[], width: number,
    onPlace: (i: number) => void, clearBrush?: { label: string; run: () => void }) {
    this.layout = { width };
    this.disk = pedestalExtent(opts.blocks, fitModel(opts));
    this.zoomHeight = this.disk.bottom - Math.min(-opts.height / 2, this.disk.top);
    const shade = scene.add.graphics().setDepth(-99);
    shade.fillStyle(0x1a0e08, 0.28).fillRect(0, 0, GAME_W, GAME_H);
    shade.fillGradientStyle(0x170c06, 0x170c06, 0x170c06, 0x170c06, 0.9, 0.9, 0, 0).fillRect(0, 0, GAME_W, 218);
    shade.fillGradientStyle(0x170c06, 0x170c06, 0x170c06, 0x170c06, 0, 0, 0.87, 0.87).fillRect(0, 538, GAME_W, 182);
    this.root = scene.add.container(width / 2, CENTER_Y);
    this.zone = scene.add.zone(0, (VIEW_TOP + VIEW_BOTTOM) / 2 - CENTER_Y, width, VIEW_BOTTOM - VIEW_TOP).setInteractive();
    this.root.add(this.zone);

    this.floorShadow = scene.add.ellipse(0, MODEL_Y + 102, 396, 145, 0x201209, 0.27);
    this.view = modelView(scene, 0, MODEL_Y, { ...opts, pedestal: true });
    this.root.add([this.floorShadow, this.view]);
    this.effects = scene.add.container().setDepth(1);

    piles.forEach((pile) => this.addPile(pile));
    const rotateButton = (step: -1 | 1) => {
      const icon = uiIcon(scene, step < 0 ? 'left' : 'right', 'light', 21);
      return new Button(scene, 0, MODEL_Y, '', { variant: 'wood', width: 52, height: 52, icon, onClick: () => this.view.rotateBy(step) });
    };
    this.left = rotateButton(-1);
    this.right = rotateButton(1);
    const zoomY = 282;
    const zoomButton = (step: -1 | 1) => new Button(scene, 67 * step, zoomY, '', {
      variant: 'wood', width: 52, height: 46, icon: uiIcon(scene, step < 0 ? 'minus' : 'plus', 'light', 19),
      onClick: () => this.setZoom(this.zoom * 1.2 ** step),
    });
    this.zoomOut = zoomButton(-1);
    this.zoomIn = zoomButton(1);
    this.zoomValue = text(scene, 0, zoomY, '100%', { size: 16, kind: 'mono', color: WOOD_COLOR.light }).setOrigin(0.5);
    this.hint = text(scene, 0, 326, '', { size: 14, color: WOOD_COLOR.lightQuiet, align: 'center', wrap: 720 }).setOrigin(0.5);
    this.root.add([this.left, this.right, this.zoomOut, this.zoomIn, this.zoomValue, this.hint]);
    if (clearBrush) this.root.add(new Button(scene, -190, zoomY, clearBrush.label, {
      variant: 'wood', width: 126, height: 44, onClick: clearBrush.run,
    }));
    this.positionElements();
    this.bindGestures(onPlace);
  }

  setWidth(width: number) {
    this.scene.tweens.killTweensOf(this.layout);
    this.scene.tweens.add({
      targets: this.layout, width, duration: 200, ease: 'Cubic.easeOut', onUpdate: () => this.positionElements(),
    });
  }

  private positionElements() {
    const width = this.layout.width;
    this.root.x = width / 2;
    this.zone.setSize(width, this.zone.height);
    this.left.x = 54 - width / 2;
    this.right.x = width / 2 - 54;
    this.setZoom(this.zoom);
    const rows = Math.ceil(this.piles.size / 2);
    const spacing = Math.min(126, 322 / Math.max(1, rows - 1));
    [...this.piles.values()].forEach(({ root }, i) => {
      const row = Math.floor(i / 2);
      const side = i % 2 ? 1 : -1;
      const stagger = row % 2 ? 28 : 0;
      root.setPosition(side * Math.min(width * 0.33 + stagger, 437), -26 + (row - (rows - 1) / 2) * spacing + side * 8);
    });
  }

  private addPile({ color, label, onPick }: CraftPile) {
    const root = this.scene.add.container();
    const light = this.scene.add.graphics();
    light.fillStyle(lighten(color, 0.5), 0.24).fillEllipse(0, 13, 105, 48);
    light.lineStyle(2, 0xffdb83, 0.9).strokeEllipse(0, 13, 86, 36);
    light.lineStyle(1, 0xffdb83, 0.4).strokeEllipse(0, 13, 101, 45);
    root.add([this.scene.add.ellipse(0, 14, 92, 32, 0x160d08, 0.66), light.setVisible(false)]);
    const view = modelView(this.scene, 0, -10, {
      blocks: PILE_CELLS.map(({ pos, rot }) => ({ shape: 'cube', pos, rot })),
      width: 112, height: 78, maxBlockPx: PILE_SIZE,
      yaw: 18 + this.piles.size * 59,
      colorOf: () => color,
    });
    root.add(view);
    if (label) root.add(text(this.scene, 0, 37, label, { size: 13, color: WOOD_COLOR.light }).setOrigin(0.5).setStroke('#241309', 3));
    if (onPick) {
      const hit = this.scene.add.zone(0, 5, 106, 90).setInteractive({ useHandCursor: true });
      hit.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (!p.wasCanceled && !this.fingers.size && p.getDistance() < DRAG_THRESHOLD) onPick();
      });
      root.add(hit);
    }
    this.root.add(root);
    this.piles.set(color, { root, light, view });
  }

  highlight(colors: ReadonlySet<number>) {
    for (const [color, { light }] of this.piles) light.setVisible(colors.has(color));
  }

  private setZoom(value: number) {
    const max = Math.min(ZOOM_MAX, (this.layout.width - 64) / (2 * this.disk.halfWidth), (VIEW_BOTTOM - VIEW_TOP) / this.zoomHeight);
    this.zoom = Phaser.Math.Clamp(value, ZOOM_MIN, max);
    // Приближаем до границ сцены, поднимая модель, когда подставка доходит до кнопок.
    const y = Math.min(MODEL_Y, VIEW_BOTTOM - CENTER_Y - this.disk.bottom * this.zoom);
    this.view.setY(y).setScale(this.zoom);
    this.floorShadow.setY(y + 102 * this.zoom).setScale(this.zoom);
    this.zoomValue.setText(`${Math.round(this.zoom * 100)}%`);
    this.zoomIn.setEnabled(this.zoom < max);
    this.zoomOut.setEnabled(this.zoom > ZOOM_MIN);
  }

  private bindGestures(onPlace: (i: number) => void) {
    const { scene, zone } = this;
    const finish = () => {
      this.fingers.clear();
      this.pinch = undefined;
      this.moved = false;
      scene.input.setDefaultCursor('default');
      setDragging(scene, false);
    };
    const distance = () => {
      const [a, b] = [...this.fingers.values()];
      return Phaser.Math.Distance.Between(a.pointer.x, a.pointer.y, b.pointer.x, b.pointer.y);
    };
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.fingers.size >= 2 || (!p.wasTouch && !p.leftButtonDown())) return;
      this.fingers.set(p.id, { pointer: p, x: p.x, y: p.y, yaw: this.view.currentYaw });
      if (this.fingers.size === 2) {
        this.pinch = { distance: Math.max(12, distance()), zoom: this.zoom };
        this.moved = true;
        setDragging(scene, true);
        this.view.hover(null);
      }
    });
    zone.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && !this.fingers.size) this.view.hover(this.view.blockAt(p));
    });
    zone.on('pointerout', () => this.view.hover(null));
    zone.on('pointerup', (p: Phaser.Input.Pointer) => {
      const start = this.fingers.get(p.id);
      if (!start || p.wasCanceled || this.moved ||
        Phaser.Math.Distance.Between(start.x, start.y, p.x, p.y) >= DRAG_THRESHOLD) return;
      const block = this.view.blockAt(p);
      if (block !== null) onPlace(block);
    });
    zone.on('wheel', (_p: Phaser.Input.Pointer, _dx: number, dy: number) => {
      if (dy) this.setZoom(this.zoom * (dy < 0 ? 1.13 : 1 / 1.13));
    });
    const move = (p: Phaser.Input.Pointer) => {
      const start = this.fingers.get(p.id);
      if (!start || !p.isDown) return;
      if (this.pinch) {
        if (this.fingers.size === 2) this.setZoom(this.pinch.zoom * distance() / this.pinch.distance);
        return;
      }
      const dx = p.x - start.x;
      if (!this.moved && Math.hypot(dx, p.y - start.y) < DRAG_THRESHOLD) return;
      if (!this.moved) {
        this.moved = true;
        setDragging(scene, true);
        scene.input.setDefaultCursor('grabbing');
        this.view.hover(null);
      }
      this.view.setYaw((start.yaw + dx * DRAG_DEG_PER_PX) % 360);
    };
    const up = (p: Phaser.Input.Pointer) => {
      if (!this.fingers.delete(p.id) || this.fingers.size) return;
      finish();
    };
    scene.input.on('pointermove', move).on('pointerup', up).on('pointerupoutside', up);
    scene.game.events.on(Phaser.Core.Events.BLUR, finish);
    this.root.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.input.off('pointermove', move).off('pointerup', up).off('pointerupoutside', up);
      scene.game.events.off(Phaser.Core.Events.BLUR, finish);
      finish();
    });
  }

  fly(index: number, block: BlockGeometry, color: number, shake: boolean, onLand: () => void) {
    const pile = this.piles.get(color)!;
    const art = this.scene.add.graphics();
    this.effects.add(art);
    const flight = { progress: 0 };
    const draw = () => {
      const t = flight.progress;
      const from = pile.view.blockWorldPos(PILE_TOP);
      const to = this.view.blockWorldPos(index);
      // Куб отрывается сразу, затем ячейка резко притягивает его на последнем участке.
      const travel = 0.65 * t + 0.35 * t ** 8;
      const lift = Math.min(32, Phaser.Math.Distance.Between(from.x, from.y, to.x, to.y) * 0.18);
      art.setPosition(Phaser.Math.Linear(from.x, to.x, travel), Phaser.Math.Linear(from.y, to.y, travel) - Math.sin(t * Math.PI) * lift);
      const size = Phaser.Math.Linear(pile.view.blockPx, this.view.blockPx * this.zoom, travel);
      const tumble = Math.max(0, 1 - t / 0.8) ** 2;
      const geometry = prepareModel([{ ...block, pos: [0, 0, 0], xf: { m: rx(230 * tumble), t: [0, 0, 0] } }]);
      paintBlocks(art.clear(), projectModel(geometry, { yaw: this.view.currentYaw - 225 * tumble }), size, color);
    };
    draw();
    this.scene.tweens.add({
      targets: flight, progress: 1, duration: 360, ease: 'Linear', onUpdate: draw,
      onComplete: () => {
        art.destroy();
        const at = this.view.blockWorldPos(index);
        onLand();
        this.puff(at.x, at.y, color, shake);
      },
    });
  }

  private puff(x: number, y: number, color: number, shake: boolean) {
    const g = this.scene.add.graphics({ x, y });
    const motion = { progress: 0 };
    this.effects.add(g);
    if (shake) this.scene.cameras.main.shake(75, 0.0017);
    const draw = () => {
      g.clear();
      const t = motion.progress;
      const alpha = (1 - t) ** 1.2;
      for (let i = 0; i < 7; i++) {
        const angle = i * Math.PI * 2 / 7 + 0.31;
        const reach = 7 + (23 + (i % 3) * 6) * t;
        const px = Math.cos(angle) * reach;
        const py = Math.sin(angle) * reach * 0.72 - t * 8;
        const r = (5 + i % 3) * (1 + t * 0.7);
        g.fillStyle(0x704931, alpha * 0.68).fillCircle(px, py + 2, r + 2);
        g.fillStyle(0xffe4ac, alpha).fillCircle(px, py, r);
        g.fillStyle(0xfff3d6, alpha * 0.84).fillCircle(px - r * 0.24, py - r * 0.27, r * 0.61);
        g.lineStyle(2, lighten(color, 0.57), alpha).lineBetween(px * 1.3, py * 1.3, px * 1.6, py * 1.6);
      }
    };
    draw();
    this.scene.tweens.add({ targets: motion, progress: 1, duration: 420, ease: 'Quad.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  }
}
