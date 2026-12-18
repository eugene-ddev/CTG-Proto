import Phaser from 'phaser';
import { faceNeighbours } from '../core/build';
import { battleGraphics } from '../game/battleGraphics';
import { Button } from './Button';
import { CRAFT_CUBE_PANEL_HEIGHT, CraftCubePanel, type CraftCubeOption } from './CraftCubePanel';
import { setDragging } from './dragGuard';
import { holdModelPlacement, modelView, playModelPlacement, type ModelView } from './modelView';
import { text } from './text';
import { ARENA_FOREGROUND, SCREEN_CONTENT_BOTTOM } from './theme';
import { uiIcon } from './UiIcon';
import { DRAG_DEG_PER_PX, DRAG_THRESHOLD, fitModel, pedestalExtent, type BlockLook, type VoxelViewOpts } from './VoxelView';

const CENTER_Y = 360;
const MODEL_Y = 56;
const ROTATE_Y = 12;
const CUBES_Y = 106;
const VIEW_TOP = CUBES_Y + CRAFT_CUBE_PANEL_HEIGHT + 12;
const VIEW_BOTTOM = 613;
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 1.55;
const ROTATE_BUTTON_SIZE = 52;
export const CRAFT_STAGE_MARGIN = 28;

export function craftBlockLook(index: number, placed: ReadonlySet<number>, open: ReadonlySet<number>): BlockLook {
  return placed.has(index) ? 'solid' : open.has(index) ? 'ghost' : 'hidden';
}

interface PointerStart {
  pointer: Phaser.Input.Pointer;
  x: number;
  y: number;
  yaw: number;
}

/** Полноэкранная площадка сборки. Модель вращается и масштабируется независимо от панели кубов. */
export class CraftStage {
  readonly view: ModelView;
  readonly cubes: CraftCubePanel;
  readonly hint: Phaser.GameObjects.Text;
  private readonly root: Phaser.GameObjects.Container;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly effects: Phaser.GameObjects.Container;
  private readonly left: Button;
  private readonly right: Button;
  private readonly zoomValue: Phaser.GameObjects.Text;
  private readonly zoomIn: Button;
  private readonly zoomOut: Button;
  private readonly fingers = new Map<number, PointerStart>();
  private readonly layout: { left: number; width: number };
  private readonly disk: ReturnType<typeof pedestalExtent>;
  private readonly modelTop: number;
  private pinch?: { distance: number; zoom: number };
  private moved = false;
  private zoom = ZOOM_MIN;

  constructor(private readonly scene: Phaser.Scene, private readonly opts: VoxelViewOpts, private readonly adjacency: number[][],
    cubeOptions: readonly CraftCubeOption[], width: number,
    onPlace: (i: number) => void, clearBrush?: { label: string; run: () => void },
    onPress?: (i: number) => (() => void) | undefined) {
    this.layout = { left: 0, width };
    const theme = battleGraphics().arenaTheme;
    const viewOpts = { ...opts, pedestal: true };
    this.disk = pedestalExtent(opts.blocks, fitModel(viewOpts));
    this.modelTop = Math.min(-opts.height / 2, this.disk.top);
    this.root = scene.add.container(width / 2, CENTER_Y);
    this.zone = scene.add.zone(0, (VIEW_TOP + VIEW_BOTTOM) / 2 - CENTER_Y, width, VIEW_BOTTOM - VIEW_TOP).setInteractive();
    this.root.add(this.zone);

    this.view = modelView(scene, 0, MODEL_Y, viewOpts);
    this.root.add(this.view);
    this.effects = scene.add.container().setDepth(1);

    this.cubes = new CraftCubePanel(scene, 0, CUBES_Y - CENTER_Y, cubeOptions);
    this.root.add(this.cubes);
    const rotateButton = (step: -1 | 1) => {
      const icon = uiIcon(scene, step < 0 ? 'left' : 'right', 'light', 21);
      return new Button(scene, 0, ROTATE_Y, '', {
        variant: 'wood', width: ROTATE_BUTTON_SIZE, height: ROTATE_BUTTON_SIZE, icon, onClick: () => this.view.rotateBy(step),
      });
    };
    this.left = rotateButton(-1);
    this.right = rotateButton(1);
    const zoomY = SCREEN_CONTENT_BOTTOM - CENTER_Y - 48;
    const zoomButton = (step: -1 | 1) => new Button(scene, 67 * step, zoomY, '', {
      variant: 'wood', width: 52, height: 46, icon: uiIcon(scene, step < 0 ? 'minus' : 'plus', 'light', 19),
      onClick: () => this.setZoom(this.zoom * 1.2 ** step),
    });
    this.zoomOut = zoomButton(-1);
    this.zoomIn = zoomButton(1);
    const foreground = ARENA_FOREGROUND[theme];
    this.zoomValue = text(scene, 0, zoomY, '100%', { size: 16, kind: 'mono', color: foreground.text }).setOrigin(0.5);
    this.hint = text(scene, 0, SCREEN_CONTENT_BOTTOM - CENTER_Y, '', {
      size: 14, color: foreground.quiet, align: 'center', wrap: 720,
    }).setOrigin(0.5, 1);
    this.root.add([this.left, this.right, this.zoomOut, this.zoomIn, this.zoomValue, this.hint]);
    if (clearBrush) this.root.add(new Button(scene, -190, zoomY, clearBrush.label, {
      variant: 'wood', width: 126, height: 44, onClick: clearBrush.run,
    }));
    this.positionElements();
    this.bindGestures(onPlace, onPress);
  }

  setRegion(left: number, right: number, animate: boolean) {
    this.scene.tweens.killTweensOf(this.layout);
    const width = right - left;
    if (animate) {
      this.scene.tweens.add({
        targets: this.layout, left, width, duration: 200, ease: 'Cubic.easeOut', onUpdate: () => this.positionElements(),
      });
    } else {
      Object.assign(this.layout, { left, width });
      this.positionElements();
    }
  }

  modelArea() {
    return this.zone.getBounds();
  }

  rotationAreas() {
    return [this.left.hit.getBounds(), this.right.hit.getBounds()];
  }

  blockArea(index: number) {
    const center = this.view.blockWorldPos(index);
    const side = Math.max(32, this.view.blockPx * this.zoom * 1.5);
    return { x: center.x - side / 2, y: center.y - side / 2, width: side, height: side };
  }

  private positionElements() {
    const width = this.layout.width;
    this.root.x = this.layout.left + width / 2;
    this.zone.setSize(width, this.zone.height);
    const rotationX = width / 2 - CRAFT_STAGE_MARGIN - ROTATE_BUTTON_SIZE / 2;
    this.left.x = -rotationX;
    this.right.x = rotationX;
    this.setZoom(this.zoom);
  }

  private setZoom(value: number) {
    const max = Math.min(ZOOM_MAX, (this.layout.width - 64) / (2 * this.disk.halfWidth),
      (VIEW_BOTTOM - VIEW_TOP) / (this.disk.bottom - this.modelTop));
    this.zoom = Phaser.Math.Clamp(value, ZOOM_MIN, max);
    const top = VIEW_TOP - CENTER_Y - this.modelTop * this.zoom;
    const bottom = VIEW_BOTTOM - CENTER_Y - this.disk.bottom * this.zoom;
    this.view.setY(Phaser.Math.Clamp(MODEL_Y, top, bottom)).setScale(this.zoom);
    const rotateY = Phaser.Math.Clamp(ROTATE_Y, top, bottom);
    this.left.setY(rotateY);
    this.right.setY(rotateY);
    this.zoomValue.setText(`${Math.round(this.zoom * 100)}%`);
    this.zoomIn.setEnabled(this.zoom < max);
    this.zoomOut.setEnabled(this.zoom > ZOOM_MIN);
  }

  private bindGestures(onPlace: (i: number) => void, onPress?: (i: number) => (() => void) | undefined) {
    const { scene, zone } = this;
    let release: (() => void) | undefined;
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
      if (release || this.fingers.size >= 2 || (!p.wasTouch && !p.leftButtonDown())) return;
      const block = !p.wasTouch && !this.fingers.size ? this.view.blockAt(scene.cameras.main.getWorldPoint(p.x, p.y)) : null;
      if (block !== null) release = onPress?.(block);
      this.fingers.set(p.id, { pointer: p, x: p.x, y: p.y, yaw: this.view.currentYaw });
      if (this.fingers.size === 2) {
        this.pinch = { distance: Math.max(12, distance()), zoom: this.zoom };
        this.moved = true;
        setDragging(scene, true);
        this.view.hover(null);
      }
    });
    zone.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && !this.fingers.size) this.view.hover(this.view.blockAt(scene.cameras.main.getWorldPoint(p.x, p.y)));
    });
    zone.on('pointerout', () => this.view.hover(null));
    zone.on('pointerup', (p: Phaser.Input.Pointer) => {
      const start = this.fingers.get(p.id);
      if (release || !start || p.wasCanceled || this.moved ||
        Phaser.Math.Distance.Between(start.x, start.y, p.x, p.y) >= DRAG_THRESHOLD) return;
      const block = this.view.blockAt(scene.cameras.main.getWorldPoint(p.x, p.y));
      if (block !== null) onPlace(block);
    });
    zone.on('wheel', (_p: Phaser.Input.Pointer, _dx: number, dy: number) => {
      if (dy) this.setZoom(this.zoom * (dy < 0 ? 1.13 : 1 / 1.13));
    });
    const move = (p: Phaser.Input.Pointer) => {
      const start = this.fingers.get(p.id);
      if (release || !start || !p.isDown) return;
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
      if (release && !p.wasTouch && p.leftButtonDown()) return;
      if (!this.fingers.delete(p.id) || this.fingers.size) return;
      blur();
    };
    const blur = () => {
      const complete = release;
      release = undefined;
      finish();
      complete?.();
    };
    scene.input.on('pointermove', move).on('pointerup', up).on('pointerupoutside', up);
    scene.game.events.on(Phaser.Core.Events.BLUR, blur);
    this.root.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.input.off('pointermove', move).off('pointerup', up).off('pointerupoutside', up);
      scene.game.events.off(Phaser.Core.Events.BLUR, blur);
      finish();
    });
  }

  pressBlock(index: number) {
    return holdModelPlacement(this.view, this.effects, index, this.opts.blocks[index], this.installedNeighbours(index));
  }

  private installedNeighbours(index: number, isInstalled = (i: number) => this.opts.lookOf?.(i) === 'solid') {
    const { blocks } = this.opts;
    return faceNeighbours(blocks, index, this.adjacency)
      .filter((other) => other !== -1 && isInstalled(other)).map((other) => blocks[other]);
  }

  placementFeedback(index: number, isInstalled?: (i: number) => boolean) {
    playModelPlacement(this.view, this.effects, index, this.opts.blocks[index], this.installedNeighbours(index, isInstalled));
  }
}
