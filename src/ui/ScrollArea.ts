import Phaser from 'phaser';
import { isDragRelease, setDragging } from './dragGuard';
import { text, type TextOpts } from './text';
import { Tooltip } from './Tooltip';
import { surfacePalette, type ContentSurface } from './theme';

const BAR_W = 4;
/** Зазор между содержимым и полосой прокрутки. */
const BAR_GAP = 8;

function containsBounds(viewport: Phaser.Geom.Rectangle, bounds: Phaser.Geom.Rectangle) {
  return viewport.contains(bounds.left, bounds.top) && viewport.contains(bounds.right, bounds.bottom);
}

/** Скрытое за краем области не должно ловить клики (кнопки внутри контейнеров — тоже). */
function setInputEnabled(o: Phaser.GameObjects.GameObject, on: boolean, viewport?: Phaser.Geom.Rectangle) {
  if (o.input) {
    const bounded = o as Phaser.GameObjects.GameObject & { getBounds?: () => Phaser.Geom.Rectangle };
    const bounds = viewport && bounded.getBounds?.();
    o.input.enabled = on && (!viewport || !bounds || containsBounds(viewport, bounds));
  }
  if (o instanceof Phaser.GameObjects.Container) for (const c of o.list) setInputEnabled(c, on, viewport);
}
const WHEEL_K = 0.5;
const SWIPE_THRESHOLD_PX = 6;

/**
 * Область с вертикальной прокруткой свайпом, перетаскиванием мышью, колесом или ползунком.
 * По умолчанию скрывает строки, не поместившиеся целиком. Для крупных виджетов clipEdges
 * обрезает по краям окна в WebGL, в Canvas используется построчное скрытие.
 * Левый верхний угол в (x, y), окно w × h. Дети — в `content`; после наполнения — layout().
 */
export class ScrollArea extends Phaser.GameObjects.Container {
  readonly content: Phaser.GameObjects.Container;
  private offset = 0;
  private contentH = 0;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly knob: Phaser.GameObjects.Zone;
  private readonly touchArea: Phaser.GameObjects.Zone;
  private swipe: { id: number; x: number; y: number; lastY: number; axis: 'x' | 'y' | null } | null = null;
  private dragY0: number | null = null;
  private readonly clipEdges: boolean;

  constructor(scene: Phaser.Scene, x: number, y: number, readonly w: number, readonly h: number, clipEdges = false, private readonly surface?: ContentSurface) {
    super(scene, x, y);
    this.content = scene.add.container(0, 0);
    this.bar = scene.add.graphics();
    this.knob = scene.add.zone(w + BAR_GAP + BAR_W / 2, 0, 14, 10).setOrigin(0.5, 0).setInteractive({ useHandCursor: true, draggable: true });
    this.touchArea = scene.add.zone(0, 0, w, h).setOrigin(0).setVisible(false).setInteractive();
    this.add([this.touchArea, this.content, this.bar, this.knob]);
    this.clipEdges = clipEdges && scene.game.renderer.type === Phaser.WEBGL;
    if (this.clipEdges) {
      const mask = scene.add.rectangle(x, y, w, h, 0xffffff).setOrigin(0).removeFromDisplayList();
      const filter = this.content.enableFilters().filters!.external.addMask(mask);
      filter.autoUpdate = false;
      this.once(Phaser.GameObjects.Events.DESTROY, () => mask.destroy());
    }
    const onWheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (!this.active || !this.visible || !this.hitsPointer(p)) return;
      for (let parent = this.parentContainer; parent; parent = parent.parentContainer) {
        if (parent instanceof ScrollArea && parent.clipEdges) return;
      }
      this.scrollBy(dy * WHEEL_K);
    };
    scene.input.on('wheel', onWheel);
    this.once(Phaser.GameObjects.Events.DESTROY, () => scene.input.off('wheel', onWheel));
    this.knob.on('dragstart', () => (this.dragY0 = this.offset));
    this.knob.on('drag', (_p: Phaser.Input.Pointer, _x: number, dragY: number) => {
      if (this.dragY0 === null) return;
      const track = this.h - this.knobH();
      if (track > 0) this.scrollTo((dragY / track) * this.maxOffset());
    });
    this.knob.on('dragend', () => (this.dragY0 = null));
    this.enableSwipe(scene);
    scene.add.existing(this);
  }

  private enableSwipe(scene: Phaser.Scene) {
    const down = (p: Phaser.Input.Pointer, hits: Phaser.GameObjects.GameObject[]) => {
      if ((!p.wasTouch && !p.leftButtonDown()) || this.swipe || hits[0]?.input?.draggable) return;
      // Первый подходящий ScrollArea вверх от объекта под пальцем. Модалка перехватывает касание своим фоном.
      for (let target: Phaser.GameObjects.GameObject | null = hits[0] ?? null; target; target = target.parentContainer) {
        if (!(target instanceof ScrollArea) || target.maxOffset() === 0 || !target.hitsPointer(p)) continue;
        if (target === this) this.swipe = { id: p.id, x: p.x, y: p.y, lastY: this.localPointer(p).y, axis: null };
        return;
      }
    };
    const move = (p: Phaser.Input.Pointer) => {
      const swipe = this.swipe;
      if (swipe?.id !== p.id || !p.isDown) return;
      if (swipe.axis === null) {
        const { x: scaleX, y: scaleY } = scene.scale.displayScale;
        const dx = Math.abs(p.x - swipe.x) / scaleX;
        const dy = Math.abs(p.y - swipe.y) / scaleY;
        if (Math.max(dx, dy) < SWIPE_THRESHOLD_PX) return;
        if (isDragRelease(scene)) {
          this.swipe = null;
          return;
        }
        swipe.axis = dx < dy ? 'y' : 'x';
        setDragging(scene, true);
        Tooltip.for(scene).hide();
      }
      if (swipe.axis !== 'y') return;
      const y = this.localPointer(p).y;
      this.scrollBy(swipe.lastY - y);
      swipe.lastY = y;
    };
    const finish = () => {
      if (this.swipe?.axis) scene.time.delayedCall(0, () => setDragging(scene, false));
      this.swipe = null;
    };
    const up = (p: Phaser.Input.Pointer) => {
      if (this.swipe?.id === p.id && (p.wasTouch || !p.leftButtonDown())) finish();
    };
    scene.input.on('pointerdown', down);
    scene.input.on('pointermove', move);
    scene.input.on('pointerup', up);
    scene.input.on('pointerupoutside', up);
    scene.game.events.on(Phaser.Core.Events.BLUR, finish);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.input.off('pointerdown', down);
      scene.input.off('pointermove', move);
      scene.input.off('pointerup', up);
      scene.input.off('pointerupoutside', up);
      scene.game.events.off(Phaser.Core.Events.BLUR, finish);
      if (this.swipe?.axis) setDragging(scene, false);
      this.swipe = null;
    });
  }

  private localPointer(p: Phaser.Input.Pointer) {
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    return this.getWorldTransformMatrix().applyInverse(world.x, world.y);
  }

  /** Курсор над окном области с учётом масштаба родительской панели. */
  hitsPointer(p: Phaser.Input.Pointer): boolean {
    const { x, y } = this.localPointer(p);
    return x >= 0 && x <= this.w + BAR_GAP + BAR_W + 6 && y >= 0 && y <= this.h;
  }

  /** Видимая область в мировых координатах для подсветки карточки и жеста прокрутки. */
  viewportBounds() {
    return this.touchArea.getBounds();
  }

  fullyVisible(bounds: Phaser.Geom.Rectangle) {
    return containsBounds(this.viewportBounds(), bounds);
  }

  /** Строки длинного текста — отдельными объектами, чтобы скрывались по одной. Возвращает высоту. */
  addLines(x: number, y: number, value: string, opts: TextOpts & { wrap: number; lineGap?: number }): number {
    const probe = text(this.scene, 0, 0, value, opts);
    const lines = probe.getWrappedText(value);
    const lineH = Math.ceil(probe.height / Math.max(1, lines.length)) + (opts.lineGap ?? 0);
    probe.destroy();
    lines.forEach((ln, k) => this.content.add(text(this.scene, x, y + k * lineH, ln, { ...opts, wrap: undefined })));
    return lines.length * lineH;
  }

  /** Пересчитать высоту содержимого и видимость; contentH — если известна (иначе по детям). */
  layout(contentH?: number) {
    this.contentH = contentH ?? this.measure();
    this.scrollTo(this.offset);
    return this;
  }

  scrollBy(d: number) {
    this.scrollTo(this.offset + d);
  }

  reveal(top: number, height: number) {
    if (top < this.offset || height >= this.h) this.scrollTo(top);
    else if (top + height > this.offset + this.h) this.scrollTo(top + height - this.h);
  }

  scrollTo(v: number) {
    this.offset = Phaser.Math.Clamp(v, 0, this.maxOffset());
    this.content.y = -this.offset;
    this.cull();
    this.drawBar();
  }

  private maxOffset() {
    return Math.max(0, this.contentH - this.h);
  }

  private measure() {
    let bottom = 0;
    const transform = this.getWorldTransformMatrix();
    for (const c of this.content.list) {
      const r = this.localRect(c, transform);
      if (r) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  }

  /** Вертикальные границы ребёнка в координатах содержимого (без прокрутки). */
  private localRect(c: Phaser.GameObjects.GameObject, transform: Phaser.GameObjects.Components.TransformMatrix): { top: number; bottom: number } | null {
    const any = c as unknown as { getBounds?: () => Phaser.Geom.Rectangle };
    if (!any.getBounds) return null;
    const b = any.getBounds();
    return {
      top: transform.applyInverse(b.left, b.top).y + this.offset,
      bottom: transform.applyInverse(b.right, b.bottom).y + this.offset,
    };
  }

  private cull() {
    const viewport = this.clipEdges ? this.viewportBounds() : undefined;
    const transform = this.getWorldTransformMatrix();
    for (const c of this.content.list) {
      const r = this.localRect(c, transform);
      if (!r) continue;
      const v = this.clipEdges
        ? r.bottom > this.offset && r.top < this.offset + this.h
        : r.top >= this.offset - 1 && r.bottom <= this.offset + this.h + 1;
      (c as unknown as Phaser.GameObjects.Components.Visible).setVisible(v);
      setInputEnabled(c as Phaser.GameObjects.GameObject, v, viewport);
    }
  }

  private knobH() {
    return this.contentH > this.h ? Math.max(24, (this.h * this.h) / this.contentH) : this.h;
  }

  private drawBar() {
    const g = this.bar.clear();
    const over = this.contentH > this.h;
    this.knob.setVisible(over);
    this.touchArea.setVisible(over);
    if (!over) return;
    const kh = this.knobH();
    const ky = (this.offset / this.maxOffset()) * (this.h - kh);
    const lightBar = this.clipEdges || surfacePalette(this.scene, this.surface).dark;
    g.fillStyle(lightBar ? 0xdbc4a2 : 0x4a2a12, lightBar ? 0.2 : 0.15).fillRoundedRect(this.w + BAR_GAP, 0, BAR_W, this.h, 2);
    g.fillStyle(lightBar ? 0xc89b54 : 0x4a2a12, lightBar ? 0.85 : 0.6).fillRoundedRect(this.w + BAR_GAP, ky, BAR_W, kh, 2);
    this.knob.setPosition(this.w + BAR_GAP + BAR_W / 2, ky).setSize(14, kh);
    if (this.knob.input) this.knob.input.hitArea.setTo(0, 0, 14, kh);
  }
}
