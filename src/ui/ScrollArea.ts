import Phaser from 'phaser';
import { isDragRelease, setDragging } from './dragGuard';
import { text, type TextOpts } from './text';
import { Tooltip } from './Tooltip';

const BAR_W = 4;
/** Зазор между содержимым и полосой прокрутки. */
const BAR_GAP = 8;

/** Скрытое за краем области не должно ловить клики (кнопки внутри контейнеров — тоже). */
function setInputEnabled(o: Phaser.GameObjects.GameObject, on: boolean, viewport?: Phaser.Geom.Rectangle) {
  if (o.input) {
    const bounded = o as Phaser.GameObjects.GameObject & { getBounds?: () => Phaser.Geom.Rectangle };
    const bounds = viewport && bounded.getBounds?.();
    o.input.enabled = on && (!bounds || Phaser.Geom.Rectangle.ContainsRect(viewport!, bounds));
  }
  if (o instanceof Phaser.GameObjects.Container) for (const c of o.list) setInputEnabled(c, on, viewport);
}
const WHEEL_K = 0.5;
const SWIPE_THRESHOLD = 8;

/**
 * Область с вертикальной прокруткой свайпом, колесом мыши и перетаскиванием ползунка справа.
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
  private swipe: { id: number; x: number; y: number; lastY: number; dragging: boolean } | null = null;
  private dragY0: number | null = null;
  private readonly clipEdges: boolean;

  constructor(scene: Phaser.Scene, x: number, y: number, readonly w: number, readonly h: number, clipEdges = false) {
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
      if (!p.wasTouch || this.swipe || hits[0]?.input?.draggable) return;
      // Первый подходящий ScrollArea вверх от объекта под пальцем. Модалка перехватывает касание своим фоном.
      for (let target: Phaser.GameObjects.GameObject | null = hits[0] ?? null; target; target = target.parentContainer) {
        if (!(target instanceof ScrollArea) || target.maxOffset() === 0 || !target.hitsPointer(p)) continue;
        if (target === this) this.swipe = { id: p.id, x: p.x, y: p.y, lastY: this.localPointer(p).y, dragging: false };
        return;
      }
    };
    const move = (p: Phaser.Input.Pointer) => {
      const swipe = this.swipe;
      if (swipe?.id !== p.id || !p.isDown) return;
      if (!swipe.dragging) {
        const dx = Math.abs(p.x - swipe.x);
        const dy = Math.abs(p.y - swipe.y);
        if (Math.max(dx, dy) < SWIPE_THRESHOLD) return;
        if (dx >= dy || isDragRelease(scene)) {
          this.swipe = null;
          return;
        }
        swipe.dragging = true;
        setDragging(scene, true);
        Tooltip.for(scene).hide();
      }
      const y = this.localPointer(p).y;
      this.scrollBy(swipe.lastY - y);
      swipe.lastY = y;
    };
    const up = (p: Phaser.Input.Pointer) => {
      if (this.swipe?.id !== p.id) return;
      if (this.swipe.dragging) scene.time.delayedCall(0, () => setDragging(scene, false));
      this.swipe = null;
    };
    scene.input.on('pointerdown', down);
    scene.input.on('pointermove', move);
    scene.input.on('pointerup', up);
    scene.input.on('pointerupoutside', up);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.input.off('pointerdown', down);
      scene.input.off('pointermove', move);
      scene.input.off('pointerup', up);
      scene.input.off('pointerupoutside', up);
      if (this.swipe?.dragging) setDragging(scene, false);
      this.swipe = null;
    });
  }

  private localPointer(p: Phaser.Input.Pointer) {
    return this.getWorldTransformMatrix().applyInverse(p.x, p.y);
  }

  /** Курсор над окном области с учётом масштаба родительской панели. */
  hitsPointer(p: Phaser.Input.Pointer): boolean {
    const { x, y } = this.localPointer(p);
    return x >= 0 && x <= this.w + BAR_GAP + BAR_W + 6 && y >= 0 && y <= this.h;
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
    for (const c of this.content.list) {
      const r = this.localRect(c as Phaser.GameObjects.GameObject);
      if (r) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  }

  /** Вертикальные границы ребёнка в координатах содержимого (без прокрутки). */
  private localRect(c: Phaser.GameObjects.GameObject): { top: number; bottom: number } | null {
    const any = c as unknown as { getBounds?: () => Phaser.Geom.Rectangle };
    if (!any.getBounds) return null;
    const b = any.getBounds();
    const top = b.y - this.getWorldTransformMatrix().ty + this.offset;
    return { top, bottom: top + b.height };
  }

  private cull() {
    const { tx, ty } = this.getWorldTransformMatrix();
    const viewport = this.clipEdges ? new Phaser.Geom.Rectangle(tx, ty, this.w, this.h) : undefined;
    for (const c of this.content.list) {
      const r = this.localRect(c as Phaser.GameObjects.GameObject);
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
    g.fillStyle(this.clipEdges ? 0xdbc4a2 : 0x4a2a12, this.clipEdges ? 0.2 : 0.15).fillRoundedRect(this.w + BAR_GAP, 0, BAR_W, this.h, 2);
    g.fillStyle(this.clipEdges ? 0xc89b54 : 0x4a2a12, this.clipEdges ? 0.85 : 0.6).fillRoundedRect(this.w + BAR_GAP, ky, BAR_W, kh, 2);
    this.knob.setPosition(this.w + BAR_GAP + BAR_W / 2, ky).setSize(14, kh);
    if (this.knob.input) this.knob.input.hitArea.setTo(0, 0, 14, kh);
  }
}
