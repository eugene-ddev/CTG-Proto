import Phaser from 'phaser';
import { setDragging } from './dragGuard';
import { randomSeed } from '../core/rng';
import type { ArtifactEffect, BlockGeometry, CharacterBlueprintSlot, EffectId, ItemModel } from '../data/types';
import { PITCH_DEG, bounds, mul, prepareModel, projectModel, projectPoint, projectedExtent, shade, type Face, type PlacedBlock, type ProjectOpts } from '../render/iso';
import {
  ARTIFACT_BLOCK_GLOW, ARTIFACT_GLOW, ARTIFACT_RETURN_MS, ATTACK_HIT, ATTACK_KEYS, EFFECT_TINT, EVADE_KEYS, IDLE_PERIOD_MS, LUNGE_KEYS, REFLECTION_SWEEP_MS, SLOT_SCALE, artifactMount, idleItemPose, placeItem, sampleArtifactMotion, sampleOffset, samplePose, type ActiveArtifact, type ArtifactBlockGlow, type AttackStyle,
} from '../render/anim';
import { WEAPON_POISON_DRIP_MS, isWeaponSteel, weaponElements, type WeaponElementMount } from '../render/weaponElements';
import { CONTOUR_STEPS, FIRE_CONTOUR_STEPS, elementOutline, statusElementBands, weaponElementBands, type ElementBand, type StatusBand } from '../render/elementalContours';
import type { Vec3 } from '../data/types';
import { COLOR } from './theme';
import { text } from './text';
import { PoisonDrips2D, drawElementContour, drawIceCrystals } from './ElementalFx2D';
import { attachPedestalShadow } from './PedestalShadow';

/** Цвет блока без характеристик и без цвета из чертежа (неокрашенная модель). */
export const NEUTRAL_BLOCK = 0xc2b8a3;
/** Силуэт непоставленного блока при крафте. */
export const GHOST_BLOCK = 0x7d7262;
/** Подсветка мест, куда можно поставить куб (по умолчанию). */
export const GHOST_ACCENT = 0x2e9bd6;

export type BlockLook = 'solid' | 'ghost' | 'faint' | 'broken' | 'hidden';

export interface VoxelViewOpts {
  blocks: BlockGeometry[];
  /** Рамка, в которую вписывается модель при любом повороте. */
  width: number;
  height: number;
  /** Цвет блока; undefined — цвет из чертежа или нейтральный. */
  colorOf?: (index: number) => number | undefined;
  /** Процедурный узор на видимых гранях блоков. */
  pattern?: 'spots';
  /** Вид блока: обычный, доступный для установки, полупрозрачный, разбитый или скрытый. */
  lookOf?: (index: number) => BlockLook;
  /** Цвет подсветки пустых мест (ghost); по умолчанию GHOST_ACCENT. */
  ghostColor?: (index: number) => number;
  /** Блок, который сейчас восстанавливается: обводка и кольцо прогресса 0..1 над ним. */
  focusBlock?: () => { index: number; progress: number } | null;
  /** Бесцветная модель — так выглядят все чертежи. Стекло остаётся полупрозрачным. */
  neutral?: boolean;
  /** Слоты персонажа (руки, артефакты): маркеры и места для предметов. */
  slots?: CharacterBlueprintSlot[];
  /** Рисовать маркеры пустых слотов (по умолчанию да). */
  slotMarkers?: boolean;
  /** Маркер выделенной точки остаётся видимым поверх надетого образца. */
  selectedSlot?: number;
  /** Модели предметов по слотам (null — пусто). Если задано, модель вписывается в рамку с запасом под оружие. */
  equipped?: Array<ItemModel | null>;
  /** Эталонное снаряжение для масштаба превью с подставкой. В кадре рисуется equipped. */
  fitEquipment?: Array<ItemModel | null>;
  slotEffects?: Array<readonly EffectId[] | undefined>;
  /** Покачивание предметов (Idle из клиента) — только в бою; на превью предметы неподвижны. */
  idle?: boolean;
  /** Запас по высоте над слотами под предметы, в блоках (по умолчанию 3). */
  reserve?: number;
  /** Начальный поворот модели в градусах. */
  yaw?: number;
  /** Скорость автоматического поворота в градусах в секунду. */
  spinSpeed?: number;
  /** Наведение на блок: подсветка и события blockover / blockout / blockclick. */
  interactive?: boolean;
  /** Подсветка наведённой грани вместо целого блока. Нормаль задана в координатах модели. */
  faceHoverColor?: (index: number, normal: Vec3) => number;
  /** Поворот жестом (по умолчанию да); false — модель стоит, клики по блокам работают. */
  rotatable?: boolean;
  /** Максимальный размер блока в px — маленькие модели не раздуваются. */
  maxBlockPx?: number;
  /** Обводка блока цветом (предпросмотр раскопки); undefined — без обводки. */
  outlineOf?: (index: number) => number | undefined;
  /** Треугольник у пола перед моделью: куда смотрит перёд (+Z) — с этой стороны её бьют (этап 5). */
  showFront?: boolean;
  /** Подставка в плоскости пола модели. 'fit' учитывает её и полный оборот модели при вписывании в рамку. */
  pedestal?: boolean | 'fit';
}

export function pedestalShape(blocks: BlockGeometry[], pivot: Vec3) {
  return {
    floor: Math.min(...blocks.map(({ pos }) => pos[1])) - 0.5,
    radius: Math.max(...blocks.map(({ pos }) => Math.hypot(pos[0] - pivot[0], pos[2] - pivot[2]))) + 1.12,
    height: 0.52,
  };
}

/** Габариты подставки на экране относительно центра модели. */
export function pedestalExtent(blocks: BlockGeometry[], fit: ReturnType<typeof fitModel>) {
  const { floor, radius, height } = pedestalShape(blocks, fit.pivot);
  const pitch = PITCH_DEG * Math.PI / 180;
  const cy = (fit.pivot[1] - floor) * Math.cos(pitch) * fit.px + fit.offsetY;
  const halfDepth = radius * Math.sin(pitch) * fit.px;
  const baseY = cy + height * Math.cos(pitch) * fit.px;
  return { halfWidth: radius * fit.px, halfDepth, baseY, top: cy - halfDepth, bottom: baseY + halfDepth };
}
/** Пунктирный замкнутый контур (в Phaser Graphics нет пунктира). Фаза сквозная по периметру. */
function dashedPolygon(g: Phaser.GameObjects.Graphics, pts: Phaser.Math.Vector2[], dash: number, gap: number) {
  let phase = 0; // сколько уже пройдено в текущем периоде dash+gap
  const period = dash + gap;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length];
    const len = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
    if (len === 0) continue;
    const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    let t = 0;
    while (t < len) {
      const inDash = phase < dash;
      const step = Math.min(len - t, inDash ? dash - phase : period - phase);
      if (inDash) g.lineBetween(a.x + dx * t, a.y + dy * t, a.x + dx * (t + step), a.y + dy * (t + step));
      t += step;
      phase = (phase + step) % period;
    }
  }
}

/** Предметы в позе покоя — для вписывания в рамку. */
function restItems(eq: Array<ItemModel | null>, slots: CharacterBlueprintSlot[], animated: boolean): PlacedBlock[] {
  const phases = animated ? Array.from({ length: 8 }, (_, i) => i * IDLE_PERIOD_MS / 8) : [undefined];
  return eq.flatMap((model, k) => {
    const sl = slots[k];
    if (!model || !sl) return [];
    return phases.flatMap((time) => {
      const pose = idleItemPose(sl.type === 'Artifact', 0, time);
      const pivot = sl.type === 'Artifact' ? artifactMount(model.blocks)?.pivot : undefined;
      return placeItem(model.blocks, sl.pos, sl.isLeftHand, pose, { slot: sl.scale, model: model.scale }, { pivot });
    });
  });
}

function fullTurnExtent(blocks: ReturnType<typeof prepareModel>, pivot: Vec3) {
  const pitch = PITCH_DEG * Math.PI / 180;
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  let halfWidth = 0, top = Infinity, bottom = -Infinity;
  // При обороте радиус вершины задаёт её крайние положения по обеим экранным осям.
  for (const block of blocks) {
    for (const [x, y, z] of block.verts) {
      const radius = Math.hypot(x - pivot[0], z - pivot[2]);
      const vertical = (pivot[1] - y) * cosPitch;
      halfWidth = Math.max(halfWidth, radius);
      top = Math.min(top, vertical - radius * sinPitch);
      bottom = Math.max(bottom, vertical + radius * sinPitch);
    }
  }
  return { halfWidth, top, bottom };
}

/**
 * Вписать модель в рамку изометрии: центр вращения (центр габаритов в координатах чертежа), размер блока в px и
 * сдвиг по вертикали. Обычная рамка оставляет запас под пустые слоты. Режим 'fit' учитывает подставку и предметы.
 * Общий для 2D (VoxelView) и 3D (VoxelView3D) — превью одинаково занимают рамку.
 */
export function fitModel(opts: VoxelViewOpts): {
  pivot: Vec3; px: number; offsetY: number; gearExtent?: ReturnType<typeof fullTurnExtent>;
} {
  // габариты и масштаб — по полной модели, чтобы при сборке она не прыгала
  const full = prepareModel(opts.blocks);
  const pivot = bounds(full).center;
  // с предметами — запас вверх над каждым слотом (оружие высотой ~4), чтобы смена снаряжения не меняла масштаб
  const fit = opts.pedestal !== 'fit' && opts.equipped && opts.slots
    ? prepareModel([...opts.blocks, ...opts.slots.flatMap((sl) => Array.from({ length: Math.ceil(opts.reserve ?? 3) + 1 }, (_, dy) => dy).map((dy) => ({ shape: 'cube' as const, pos: [sl.pos[0], sl.pos[1] + dy - 0.5, sl.pos[2]] as Vec3, rot: [0, 0, 0] as Vec3 })))])
    : full;
  // и сами предметы в позе покоя — иначе наклонённое оружие вылезает за рамку
  const frameGear = opts.pedestal === 'fit' ? opts.fitEquipment ?? opts.equipped : opts.equipped;
  const animated = opts.pedestal === 'fit' && !!opts.idle;
  const items = frameGear && opts.slots ? restItems(frameGear, opts.slots, animated) : [];
  const fitAll = items.length ? [...fit, ...prepareModel(items)] : fit;
  let w = 0, top = Infinity, bottom = -Infinity;
  if (opts.pedestal === 'fit') {
    const disk = pedestalExtent(opts.blocks, { pivot, px: 1, offsetY: 0 });
    const extent = fullTurnExtent(fitAll, pivot);
    w = 2 * Math.max(disk.halfWidth, extent.halfWidth);
    top = Math.min(disk.top, extent.top);
    bottom = Math.max(disk.bottom, extent.bottom);
  } else {
    for (const yaw of [0, 90, 180, 270, opts.yaw ?? 0]) {
      const e = projectedExtent(projectModel(fitAll, { yaw, pivot }));
      w = Math.max(w, e.maxX - e.minX, -e.minX * 2, e.maxX * 2);
      top = Math.min(top, e.minY);
      bottom = Math.max(bottom, e.maxY);
    }
  }
  const px = Math.min(opts.width / Math.max(w, 1e-3), opts.height / Math.max(bottom - top, 1e-3), opts.maxBlockPx ?? 40);
  const offsetY = -((top + bottom) / 2) * px;
  if (frameGear === opts.equipped || !opts.equipped?.some(Boolean) || !opts.slots) return { pivot, px, offsetY };

  // Крупное оружие может выйти из рамки масштаба. Оставляем ему место в буфере 3D-превью.
  const gear = fullTurnExtent(prepareModel(restItems(opts.equipped, opts.slots, animated)), pivot);
  const gearExtent = { halfWidth: gear.halfWidth * px, top: gear.top * px + offsetY, bottom: gear.bottom * px + offsetY };
  return { pivot, px, offsetY, gearExtent };
}

/** Порог, после которого нажатие считается жестом поворота, px. */
export const DRAG_THRESHOLD = 6;
/** Скорость поворота жестом: градусов на пиксель. */
export const DRAG_DEG_PER_PX = 0.6;

/** Смешать цвет с белым: k = 0 — исходный, 1 — белый. */
export function lighten(c: number, k: number): number {
  const ch = (sh: number) => {
    const v = (c >> sh) & 0xff;
    return Math.round(v + (255 - v) * k) << sh;
  };
  return ch(16) | ch(8) | ch(0);
}

export const hexToNum = (hex: string) => parseInt(hex.slice(1), 16);

/**
 * Изометрическая модель из кубов и клиньев. Центр в (x, y).
 * События: 'blockover' (index), 'blockout', 'blockclick' (index, normal), 'rotationend'.
 */
export class VoxelView extends Phaser.GameObjects.Container {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly markers: Phaser.GameObjects.Container;
  private prepared: ReturnType<typeof prepareModel>;
  private readonly pivot: [number, number, number];
  private readonly px: number;
  private readonly offsetY: number;
  private faces: Face[] = [];
  private yaw: number;
  private hovered: number | null = null;
  private hoveredFace?: number;
  private rotating?: Phaser.Tweens.Tween;
  /** Прозрачность заливки пустых мест — пульсирует, чтобы их было видно. */
  private pulse = 0.4;
  private hasGhost = false;
  private readonly flashes = new Map<number, number>();
  private hitPattern?: { start: number; duration: number; cells: Array<[number, number]>; shapes: ReturnType<typeof prepareModel> };
  private drag?: { id: number; x0: number; yaw0: number; active: boolean };
  /** Подготовленные блоки предметов на кадр и их цвета/свечение. */
  private attColor: number[] = [];
  private attGlow: Array<{ color: number; strength: number } | undefined> = [];
  private slotElements: Array<{ mounts: Map<number, WeaponElementMount>; bands: ElementBand[] } | undefined>;
  private readonly attElements: Array<WeaponElementMount & { index: number; pos: Vec3; scale: number }> = [];
  private readonly attContours: Array<{ slot: number; bands: ElementBand[]; xf: NonNullable<PlacedBlock['xf']>; scale: number }> = [];
  private readonly contourRows = new Float32Array((CONTOUR_STEPS + 1) * 4);
  private readonly fireContourRows = new Float32Array((FIRE_CONTOUR_STEPS + 1) * 4);
  private readonly slotAnchors = new Map<number, Vec3>();
  private readonly activeArtifacts = new Map<number, ActiveArtifact>();
  private weaponBoosted = false;
  private readonly statuses = new Map<number, Set<EffectId>>();
  private statusContours: StatusBand[] = [];
  private statusContoursDirty = false;
  private readonly iceSeed = randomSeed();
  private poisonDrips?: PoisonDrips2D;
  private readonly floorY: number;
  private artifactBlockGlows: ReadonlyMap<number, ArtifactBlockGlow> = new Map();
  private readonly t0: number;
  private markersKey = '';
  /** Анимации слотов: удар оружием или срабатывание артефакта. */
  private readonly actions = new Map<number, { kind: 'attack' | 'artifact'; style?: AttackStyle; start: number; dur: number; color?: number; hit?: () => void }>();
  /** Анимация тела: выпад или уворот. */
  private bodyAnim?: { keys: Array<[number, Vec3]>; start: number; dur: number };
  /** Рассыпание (поражение): смещение на экране и прозрачность каждого блока и предмета. */
  private scatter?: Map<number, { x: number; y: number; a: number }>;

  constructor(scene: Phaser.Scene, x: number, y: number, private opts: VoxelViewOpts) {
    super(scene, x, y);
    this.yaw = opts.yaw ?? 0;
    this.t0 = scene.time.now;
    this.floorY = Math.min(...opts.blocks.map((b) => b.pos[1])) - 0.5;
    const fit = fitModel(opts);
    this.pivot = fit.pivot;
    this.px = fit.px;
    this.offsetY = fit.offsetY;
    this.prepared = opts.lookOf ? prepareModel(opts.blocks, opts.lookOf) : prepareModel(opts.blocks);
    this.slotElements = this.weaponMounts();

    this.gfx = scene.add.graphics();
    this.markers = scene.add.container(0, 0);
    this.add([this.gfx, this.markers]);
    if (opts.pedestal) attachPedestalShadow(this, pedestalExtent(opts.blocks, fit));
    this.setSize(opts.width, opts.height);

    if (opts.interactive) {
      const zone = scene.add.zone(0, 0, opts.width, opts.height).setInteractive();
      this.add(zone);
      zone.on('pointermove', (p: Phaser.Input.Pointer) => {
        if (this.drag?.active) return;
        const face = this.faceAt(scene.cameras.main.getWorldPoint(p.x, p.y));
        this.hover(face?.block ?? null, opts.faceHoverColor ? face?.faceIndex : undefined);
      });
      zone.on('pointerout', () => this.hover(null));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        this.drag = { id: p.id, x0: p.x, yaw0: this.yaw, active: false };
      });
      zone.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (this.drag?.active) return; // был жест поворота — не клик
        const face = this.faceAt(scene.cameras.main.getWorldPoint(p.x, p.y));
        if (face) this.emit('blockclick', face.block, this.prepared[face.block].normals[face.faceIndex]);
      });
      // жест поворота: тянем по горизонтали; отслеживаем и за пределами зоны
      const onMove = (p: Phaser.Input.Pointer) => {
        const d = this.drag;
        if (opts.rotatable === false || !d || p.id !== d.id || !p.isDown) return;
        const dx = p.x - d.x0;
        if (!d.active && Math.abs(dx) < DRAG_THRESHOLD) return;
        if (!d.active) {
          d.active = true;
          setDragging(scene, true);
          this.rotating?.stop();
          this.hover(null);
          scene.input.setDefaultCursor('grabbing');
        }
        this.yaw = d.yaw0 + dx * DRAG_DEG_PER_PX;
        this.redraw();
      };
      const onUp = (p: Phaser.Input.Pointer) => {
        const d = this.drag;
        if (!d || p.id !== d.id) return;
        // сбросить после того, как зона получит свой pointerup
        scene.time.delayedCall(0, () => (this.drag = undefined));
        if (!d.active) return;
        scene.time.delayedCall(0, () => setDragging(scene, false));
        scene.input.setDefaultCursor('default');
        this.rotateTo(Math.round(this.yaw / 90) * 90);
      };
      scene.input.on('pointermove', onMove);
      scene.input.on('pointerup', onUp);
      scene.input.on('pointerupoutside', onUp);
      this.once(Phaser.GameObjects.Events.DESTROY, () => {
        scene.input.off('pointermove', onMove);
        scene.input.off('pointerup', onUp);
        scene.input.off('pointerupoutside', onUp);
        if (this.drag?.active) scene.input.setDefaultCursor('default');
      });
    }
    if (opts.lookOf) {
      const pulse = scene.tweens.addCounter({
        from: 0.22, to: 0.6, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        onUpdate: (tw) => {
          this.pulse = tw.getValue() ?? 0.4;
          if (this.hasGhost) this.redraw();
        },
      });
      this.once(Phaser.GameObjects.Events.DESTROY, () => pulse.remove());
    }
    if (opts.equipped || opts.spinSpeed) {
      const onUpdate = (_time: number, delta: number) => this.animTick(delta);
      scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
      this.once(Phaser.GameObjects.Events.DESTROY, () => scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate));
    }
    this.once(Phaser.GameObjects.Events.DESTROY, () => this.rotating?.stop());
    this.redraw();
    scene.add.existing(this);
  }

  /** Кадр поворота модели и анимации предметов. */
  private animTick(delta: number) {
    if (!this.active) return;
    const speed = this.opts.spinSpeed;
    const spinning = !!speed && !this.drag && !this.rotating?.isPlaying();
    if (spinning) this.yaw = (this.yaw + speed * delta / 1000) % 360;
    const now = this.scene.time.now;
    for (const [slot, a] of this.actions) {
      const u = (now - a.start) / a.dur;
      if (a.hit && a.style && u >= ATTACK_HIT[a.style]) {
        const hit = a.hit;
        a.hit = undefined;
        hit();
      }
      const returnMs = a.kind === 'artifact' && !this.activeArtifacts.has(slot) ? ARTIFACT_RETURN_MS : 0;
      if (now >= a.start + a.dur + returnMs) this.actions.delete(slot);
    }
    if (this.bodyAnim && now - this.bodyAnim.start >= this.bodyAnim.dur) this.bodyAnim = undefined;
    if (spinning || (this.opts.idle && this.opts.equipped?.some((e) => e)) || this.attContours.length || this.actions.size || this.bodyAnim || this.statuses.size || this.statusContoursDirty || this.poisonDrips?.active || this.hitPattern) this.redraw();
  }

  /** Сменить предметы в слотах. */
  setEquipped(equipped: VoxelViewOpts['equipped'], slotEffects?: VoxelViewOpts['slotEffects']) {
    for (const { index } of this.attElements) this.poisonDrips?.stop(index);
    this.opts.equipped = equipped;
    this.opts.slotEffects = slotEffects;
    this.slotElements = this.weaponMounts();
    return this.redraw();
  }

  private weaponMounts() {
    return (this.opts.equipped ?? []).map((model, slot) => {
      const effects = this.opts.slotEffects?.[slot];
      if (!model || this.opts.slots?.[slot]?.type !== 'Hand' || !effects?.length) return;
      const mounts = weaponElements(model.blocks, effects);
      return { mounts, bands: weaponElementBands(model.blocks, effects) };
    });
  }

  /**
   * Удар предметом слота (клип меча или кинжала) с выпадом тела. Пустой слот — только выпад.
   * onHit вызывается в момент попадания. Возвращает задержку до попадания, мс.
   */
  playAttack(slot: number, style: AttackStyle, dur: number, onHit?: () => void): number {
    const now = this.scene.time.now;
    const prev = this.actions.get(slot);
    prev?.hit?.();
    const hitMs = dur * ATTACK_HIT[style];
    if (this.opts.equipped?.[slot]) this.actions.set(slot, { kind: 'attack', style, start: now, dur, hit: onHit });
    else if (onHit) this.scene.time.delayedCall(hitMs, () => this.active && onHit());
    this.bodyAnim = { keys: LUNGE_KEYS, start: now, dur };
    this.redraw();
    return hitMs;
  }

  /** Шаг в сторону — уворот. */
  playEvade(dur: number) {
    this.bodyAnim = { keys: EVADE_KEYS, start: this.scene.time.now, dur };
    return this.redraw();
  }

  /** Срабатывание артефакта: взлетает, вращается, увеличивается и вспыхивает. */
  playArtifact(slot: number, dur: number, color: number) {
    const start = this.scene.time.now;
    this.actions.set(slot, { kind: 'artifact', start, dur, color });
    const active = this.activeArtifacts.get(slot);
    if (active) active.spinStart = start + dur;
    return this.redraw();
  }

  setArtifactActive(slot: number, kind: ArtifactEffect['kind'] | null) {
    if (kind) this.activeArtifacts.set(slot, { kind, spinStart: this.scene.time.now });
    else this.activeArtifacts.delete(slot);
    return this.redraw();
  }

  setWeaponBoosted(active: boolean) {
    if (active === this.weaponBoosted) return;
    this.weaponBoosted = active;
    this.redraw();
  }

  setArtifactBlockGlows(blocks: ReadonlyMap<number, ArtifactBlockGlow>) {
    this.artifactBlockGlows = blocks;
    return this.redraw();
  }

  setEffect(block: number | null, effect: EffectId, on: boolean) {
    if (block === null) return;
    let statuses = this.statuses.get(block);
    if (on) {
      if (statuses?.has(effect)) return;
      if (!statuses) this.statuses.set(block, (statuses = new Set()));
      statuses.add(effect);
      this.statusContoursDirty = true;
      if (effect === 'poison') {
        this.poisonDrips ??= new PoisonDrips2D();
        this.poisonDrips.start(block, this.scene.time.now);
      }
    } else if (statuses?.delete(effect)) {
      this.statusContoursDirty = true;
      if (effect === 'poison') this.poisonDrips?.stop(block);
      if (!statuses.size) this.statuses.delete(block);
    }
  }

  /** Восстанавливающийся куб: яркая обводка и кольцо прогресса над ним. */
  private drawFocus(g: Phaser.GameObjects.Graphics) {
    const f = this.opts.focusBlock?.();
    if (!f) return;
    g.lineStyle(3, COLOR.highlight, 0.6 + 0.4 * this.pulse);
    for (const face of this.faces) if (face.block === f.index) g.strokePoints(this.toScreen(face), true);
    const b = this.opts.blocks[f.index];
    const p = projectPoint([b.pos[0], b.pos[1] + 0.5, b.pos[2]], this.yaw, this.effPivot());
    const x = p.x * this.px, y = p.y * this.px + this.offsetY - Math.max(14, this.px * 0.9);
    const r = Math.max(7, this.px * 0.38);
    g.fillStyle(0x2b1a0a, 0.85).fillCircle(x, y, r + 3);
    g.lineStyle(3, 0x6b5a45, 1).strokeCircle(x, y, r);
    g.lineStyle(3, COLOR.highlight, 1).beginPath();
    g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, f.progress)), false);
    g.strokePath();
  }

  /** Кольца-вспышки вокруг срабатывающих артефактов. */
  private drawArtifactBursts(g: Phaser.GameObjects.Graphics) {
    const now = this.scene.time.now;
    for (const [k, a] of this.actions) {
      const at = this.slotAnchors.get(k);
      if (a.kind !== 'artifact' || !at) continue;
      const u = (now - a.start) / a.dur;
      if (u >= 1) continue;
      const color = a.color ?? ARTIFACT_GLOW.shield;
      const p = projectPoint(at, this.yaw, this.effPivot());
      const x = p.x * this.px, y = p.y * this.px + this.offsetY;
      for (const [d, w] of [[0, 4], [0.18, 2]] as const) {
        const v = u - d;
        if (v <= 0 || v >= 0.8) continue;
        const r = this.px * (0.8 + 4 * v);
        g.lineStyle(w, color, 1 - v / 0.8).strokeCircle(x, y, r);
      }
      // искры
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + u;
        const r = this.px * (1 + 3.5 * u);
        g.fillStyle(0xffffff, Math.max(0, 1 - u * 1.2)).fillCircle(x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.6, Math.max(1.5, this.px * 0.12));
      }
    }
  }

  /**
   * Небольшой треугольник на полу перед моделью, остриём вдоль +Z (куда смотрит перёд). Вершины задаются в мире
   * и проецируются — треугольник лежит в плоскости пола по сетке модели и поворачивается вместе с ней.
   */
  private drawFront(g: Phaser.GameObjects.Graphics) {
    if (!this.opts.showFront) return;
    const bl = this.opts.blocks;
    const xs = bl.map((b) => b.pos[0]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const y = Math.min(...bl.map((b) => b.pos[1])) - 0.5; // пол — нижняя грань модели
    const z = Math.max(...bl.map((b) => b.pos[2])) + 0.9; // чуть впереди переднего куба
    const at = (x: number, zz: number) => {
      const p = projectPoint([x, y, zz], this.yaw, this.effPivot());
      return { x: p.x * this.px, y: p.y * this.px + this.offsetY };
    };
    const tip = at(cx, z + 0.9);
    const l = at(cx - 0.55, z);
    const r = at(cx + 0.55, z);
    g.fillStyle(COLOR.highlight, 0.95).fillTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
    g.lineStyle(1.5, 0x140a02, 0.8).strokeTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
  }

  /** Точка, вокруг которой вращается модель, со сдвигом тела (выпад, уворот). */
  private effPivot(): [number, number, number] {
    if (!this.bodyAnim) return this.pivot;
    const off = sampleOffset(this.bodyAnim.keys, (this.scene.time.now - this.bodyAnim.start) / this.bodyAnim.dur);
    return [this.pivot[0] - off[0], this.pivot[1] - off[1], this.pivot[2] - off[2]];
  }

  /** Блоки предметов в текущей позе. */
  private placedItems(): PlacedBlock[] {
    this.attColor = [];
    this.attGlow = [];
    this.attElements.length = 0;
    this.attContours.length = 0;
    this.slotAnchors.clear();
    const eq = this.opts.equipped;
    const slots = this.opts.slots;
    if (!eq || !slots) return [];
    const now = this.scene.time.now;
    const out: PlacedBlock[] = [];
    eq.forEach((model, k) => {
      const sl = slots[k];
      if (!model || !sl) return;
      const a = this.actions.get(k);
      const u = a ? Math.min(1, (now - a.start) / a.dur) : 0;
      // покачивание со сдвигом фазы по слотам, чтобы предметы не двигались синхронно; на превью — неподвижно
      const isArtifact = sl.type === 'Artifact';
      const rest = idleItemPose(isArtifact, k, this.opts.idle ? now - this.t0 : undefined);
      const active = this.activeArtifacts.get(k);
      const kind = active?.kind ?? (this.weaponBoosted && sl.type === 'Hand' ? 'damageBoost' : undefined);
      const motion = isArtifact ? sampleArtifactMotion(now, rest.pos[1] * (sl.scale ?? SLOT_SCALE), active, a?.kind === 'artifact' ? a : undefined) : undefined;
      const pose = motion ? { rot: [0, motion.yaw, 0] as Vec3, pos: [0, 0, 0] as Vec3 }
        : a?.kind === 'attack' && a.style ? samplePose(ATTACK_KEYS[a.style], u) : rest;
      const bump = motion?.bump ?? 0;
      const pulse = kind ? { color: ARTIFACT_GLOW[kind], strength: 0.54 + 0.14 * Math.sin(now / 145 + k) + 0.25 * bump }
        : a?.color !== undefined ? { color: a.color, strength: 0.7 * bump } : undefined;
      const element = !isArtifact ? this.opts.slotEffects?.[k]?.find((effect) => effect !== 'shield' && effect !== 'burn') : undefined;
      const gemGlow = element ? { color: EFFECT_TINT[element], strength: 0.42 + 0.12 * Math.sin(now / 170) } : undefined;
      const mount = isArtifact ? artifactMount(model.blocks) : undefined;
      const placed = placeItem(model.blocks, sl.pos, sl.isLeftHand, pose, { slot: sl.scale, model: model.scale }, { ...motion, pivot: mount?.pivot });
      const xf = placed[0]?.xf;
      const elements = this.slotElements[k];
      if (xf && elements?.bands.length) {
        this.attContours.push({ slot: k, bands: elements.bands, xf, scale: (sl.scale ?? SLOT_SCALE) * model.scale });
      }
      if (xf && this.opts.idle) {
        const ys = model.blocks.map((b) => b.pos[1]);
        const top = Math.max(...ys) + 0.5, bottom = Math.min(...ys) - 0.5;
        const local = mul(xf.m, mount?.center ?? [0, bottom + (top - bottom) * 0.58, 0]);
        this.slotAnchors.set(k, [xf.t[0] + local[0], xf.t[1] + local[1], xf.t[2] + local[2]]);
      }
      for (const [i, b] of placed.entries()) {
        const mount = elements?.mounts.get(i);
        if (b.xf && (mount?.ice || mount?.effects.includes('poison'))) {
          const pos = mul(b.xf.m, b.pos);
          this.attElements.push({
            index: this.prepared.length + out.length,
            pos: [pos[0] + b.xf.t[0], pos[1] + b.xf.t[1], pos[2] + b.xf.t[2]],
            scale: (sl.scale ?? SLOT_SCALE) * model.scale * (b.scale ?? 1),
            ...mount,
          });
        }
        out.push(b);
        this.attColor.push(b.color ? hexToNum(b.color) : NEUTRAL_BLOCK);
        this.attGlow.push(pulse ?? (isWeaponSteel(b) ? gemGlow : undefined));
      }
    });
    return out;
  }

  get blockPx() {
    return this.px;
  }

  get currentYaw() {
    return ((this.yaw % 360) + 360) % 360;
  }

  /** Повернуть модель на step·90° с анимацией. */
  rotateBy(step: number) {
    return this.rotateTo(Math.round(this.yaw / 90) * 90 + step * 90);
  }

  setYaw(yaw: number) {
    this.rotating?.stop();
    this.yaw = yaw;
    this.redraw();
  }

  /** Довернуть модель до угла (градусы) с анимацией. */
  rotateTo(target: number) {
    this.rotating?.stop();
    const state = { yaw: this.yaw };
    this.rotating = this.scene.tweens.add({
      targets: state,
      yaw: target,
      duration: 220,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        this.yaw = state.yaw;
        this.redraw();
      },
      onComplete: () => this.emit('rotationend'),
    });
    return this;
  }

  setColorOf(fn: VoxelViewOpts['colorOf']) {
    this.opts.colorOf = fn;
    return this.redraw();
  }

  setNeutral(neutral: boolean) {
    this.opts.neutral = neutral;
    return this.redraw();
  }

  setBlockScale(index: number, scale: number) {
    const blocks = [...this.opts.blocks];
    blocks[index] = { ...blocks[index], scale };
    this.opts.blocks = blocks;
    return this.setLookOf(this.opts.lookOf);
  }

  /** Сменить вид блоков (силуэт / поставлен). Пересчитывает, какие грани закрыты соседями. */
  setLookOf(fn: VoxelViewOpts['lookOf']) {
    this.opts.lookOf = fn;
    this.prepared = prepareModel(this.opts.blocks, fn);
    this.statusContoursDirty ||= this.statuses.size > 0;
    return this.redraw();
  }

  /** Центр блока на экране (мировые координаты) — для всплывающих чисел урона. */
  blockWorldPos(i: number): { x: number; y: number } {
    return this.projectBodyPoint(this.opts.blocks[i].pos);
  }

  slotWorldPos(slot: number): { x: number; y: number } | null {
    const at = this.slotAnchors.get(slot);
    return at && !this.scatter ? this.projectBodyPoint(at) : null;
  }

  projectBodyPoint(point: Vec3): { x: number; y: number } {
    const p = projectPoint(point, this.yaw, this.effPivot());
    const m = this.getWorldTransformMatrix();
    const w = m.transformPoint(p.x * this.px, p.y * this.px + this.offsetY);
    return { x: w.x, y: w.y };
  }

  /** Подсветить блок цветом на время (попадание, разлом). */
  flashBlock(i: number, color: number, ms = 160) {
    this.flashes.set(i, color);
    this.redraw();
    this.scene.time.delayedCall(ms, () => {
      if (!this.active) return;
      this.flashes.delete(i);
      this.redraw();
    });
  }

  showHitPattern(blocks: ReadonlyMap<number, number>, duration: number) {
    const cells = [...blocks];
    this.hitPattern = cells.length ? {
      start: this.scene.time.now,
      duration,
      cells,
      // Проецируем кубы отдельно, чтобы был виден контур клеток в глубине корпуса.
      shapes: cells.map(([index]) => prepareModel([this.opts.blocks[index]])[0]),
    } : undefined;
    this.redraw();
  }

  setFocusBlock(fn: VoxelViewOpts['focusBlock']) {
    this.opts.focusBlock = fn;
    return this.redraw();
  }

  setGhostColor(fn: VoxelViewOpts['ghostColor']) {
    this.opts.ghostColor = fn;
    return this.redraw();
  }

  setOutlineOf(fn: VoxelViewOpts['outlineOf']) {
    this.opts.outlineOf = fn;
    return this.redraw();
  }

  setSlotsVisible(visible: boolean) {
    this.markers.setVisible(visible);
    return this;
  }

  redraw() {
    const items = this.placedItems();
    const n = this.prepared.length;
    const projection = { yaw: this.yaw, pivot: this.effPivot() };
    this.faces = projectModel(items.length ? [...this.prepared, ...prepareModel(items)] : this.prepared, projection);
    const g = this.gfx.clear();
    if (this.opts.pedestal) this.drawPedestal(g);
    const look = this.opts.lookOf;
    const ghostOf = (i: number) => this.opts.ghostColor?.(i) ?? GHOST_ACCENT;
    let hasGhost = false;
    for (const f of this.faces) {
      const sc = this.scatter?.get(f.block);
      if (sc && sc.a <= 0.01) continue;
      const pts = this.toScreen(f);
      const alpha = sc ? sc.a : 1;
      if (f.block >= n) {
        // предмет в слоте; при срабатывании артефакта — вспышка к белому
        const k = f.block - n;
        const glow = this.attGlow[k];
        const c = glow ? lighten(this.attColor[k], glow.strength) : this.attColor[k];
        g.fillStyle(shade(c, f.light), (f.opacity < 1 ? f.opacity * 0.55 : 1) * alpha).fillPoints(pts, true);
        g.lineStyle(1, shade(c, f.light * 0.62), 0.9 * f.opacity * alpha).strokePoints(pts, true);
        if (glow) {
          g.lineStyle(3.5, glow.color, 0.32 * glow.strength * alpha).strokePoints(pts, true);
          g.lineStyle(1.5, glow.color, glow.strength * alpha).strokePoints(pts, true);
        }
        continue;
      }
      const mode = look ? look(f.block) : 'solid';
      if (mode === 'hidden') continue;
      const base = this.baseColor(f.block);
      if (mode === 'faint') {
        // недостроенная часть: чуть видна, чтобы угадывалась вся фигура; не нажимается
        g.fillStyle(shade(GHOST_BLOCK, f.light), 0.05 * alpha).fillPoints(pts, true);
        g.lineStyle(1, GHOST_BLOCK, 0.13 * alpha).strokePoints(pts, true);
      } else if (mode === 'broken') {
        // разбитый куб в бою: цвет характеристики, полупрозрачный, с заметным контуром
        g.fillStyle(shade(base, f.light), 0.22 * alpha).fillPoints(pts, true);
        g.lineStyle(1.5, shade(base, f.light * 0.55), 0.7 * alpha).strokePoints(pts, true);
      } else if (mode === 'ghost') {
        // пустое место: заливка цветом подсветки + пунктирный контур
        const ghost = ghostOf(f.block);
        g.fillStyle(shade(lighten(ghost, 0.45), f.light), this.pulse).fillPoints(pts, true);
        hasGhost = true;
        g.lineStyle(2, shade(ghost, 0.62), 0.95);
        dashedPolygon(g, pts, Math.max(3, this.px * 0.12), Math.max(2, this.px * 0.08));
      } else {
        // стекло: светлое и полупрозрачное, контур заметнее заливки
        g.fillStyle(shade(base, f.light), (f.opacity < 1 ? f.opacity * 0.55 : 1) * alpha).fillPoints(pts, true);
        g.lineStyle(1, shade(base, f.light * 0.62), 0.9 * f.opacity * alpha).strokePoints(pts, true);
        if (mode === 'solid' && this.opts.pattern === 'spots') this.drawSpots(g, pts, base, f.light, alpha);
        if (this.opts.blocks[f.block]?.cubeMaterial === 'magic') {
          g.lineStyle(4, 0x5676ff, 0.18 * alpha).strokePoints(pts, true);
          g.lineStyle(1, 0xa2c5ff, 0.75 * alpha).strokePoints(pts, true);
        }
        const statuses = this.statuses.get(f.block);
        if (statuses) for (const effect of statuses) {
          if (effect === 'burn') continue;
          const pulse = 0.5 + 0.5 * Math.sin(this.scene.time.now / 150 + f.block * 0.7);
          g.fillStyle(EFFECT_TINT[effect], (0.18 + 0.14 * pulse) * alpha).fillPoints(pts, true);
          g.lineStyle(1.5, EFFECT_TINT[effect], (0.34 + 0.3 * pulse) * alpha).strokePoints(pts, true);
        }
        const glow = this.artifactBlockGlows.get(f.block);
        if (mode === 'solid' && glow) this.drawArtifactBlockGlow(g, pts, glow);
      }
    }
    if (this.opts.outlineOf) {
      for (const f of this.faces) {
        if (f.block >= n) continue;
        const c = this.opts.outlineOf(f.block);
        if (c !== undefined) g.lineStyle(2.5, c, 1).strokePoints(this.toScreen(f), true);
      }
    }
    this.drawFront(g);
    this.drawElementalDetails(g, projection.pivot);
    this.drawArtifactBursts(g);
    this.drawFocus(g);
    this.drawHitPattern(g, projection);
    if (this.hovered !== null) {
      for (const f of this.faces) {
        if (f.block !== this.hovered) continue;
        const pts = this.toScreen(f);
        if (this.opts.faceHoverColor) {
          if (f.faceIndex !== this.hoveredFace) continue;
          const color = this.opts.faceHoverColor(f.block, this.prepared[f.block].normals[f.faceIndex]);
          g.fillStyle(color, 0.26).fillPoints(pts, true);
          g.lineStyle(2, color, 1).strokePoints(pts, true);
        } else {
          g.lineStyle(2, COLOR.highlight, 1).strokePoints(pts, true);
        }
      }
    }
    this.hasGhost = hasGhost;
    this.drawSlots();
    return this;
  }

  private drawElementalDetails(g: Phaser.GameObjects.Graphics, pivot: Vec3) {
    const now = this.scene.time.now;
    if (this.statusContoursDirty) {
      this.statusContours = this.statuses.size ? statusElementBands(this.opts.blocks, (index) =>
        !this.opts.lookOf || this.opts.lookOf(index) === 'solid' ? this.statuses.get(index) : undefined) : [];
      this.statusContoursDirty = false;
    }
    if ((this.statuses.size || this.attContours.length) && !this.scatter) {
      const visible = new Map<number, Face[]>();
      for (const face of this.faces) {
        const list = visible.get(face.block);
        if (list) list.push(face);
        else visible.set(face.block, [face]);
      }
      const floorPivot: Vec3 = [pivot[0], this.pivot[1], pivot[2]];
      const drawDetails = (index: number, pos: Vec3, scale: number, poison: boolean, ice: boolean) => {
        const faces = visible.get(index);
        if (!faces) return;
        const p = projectPoint(pos, this.yaw, pivot);
        const px = this.px * scale;
        const weapon = index >= this.prepared.length;
        if (ice) {
          for (const face of faces) drawIceCrystals(g, this.toScreen(face), face.normal, px, this.iceSeed + index, face.faceIndex);
        }
        const x = p.x * this.px, y = p.y * this.px + this.offsetY;
        if (!poison) return;
        const floor = projectPoint([pos[0], this.floorY, pos[2]], this.yaw, floorPivot);
        const lip = y + px * 0.18;
        const ground = Math.max(lip + px * 0.24, floor.y * this.px + this.offsetY + px * 0.26);
        this.poisonDrips ??= new PoisonDrips2D();
        this.poisonDrips.start(index, now);
        this.poisonDrips.emit(index, x, lip, ground, px, now, weapon ? WEAPON_POISON_DRIP_MS : undefined);
      };
      for (const [index, effects] of this.statuses) {
        if (this.opts.lookOf && this.opts.lookOf(index) !== 'solid') continue;
        const block = this.opts.blocks[index];
        drawDetails(index, block.pos, block.scale ?? 1, effects.has('poison'), effects.has('freeze'));
      }
      for (const { index, pos, scale, effects, ice } of this.attElements) drawDetails(index, pos, scale, effects.includes('poison'), ice);
      const project = (v: Vec3) => projectPoint(v, this.yaw, pivot);
      const drawBand = ({ vertices, centre, effect, compact }: ElementBand, place: (v: Vec3) => Vec3, scale: number, seed: number, weapon = false) => {
        const origin = project(place(centre));
        const relative = (v: Vec3) => {
          const p = project(place(v));
          return { x: (p.x - origin.x) / scale, y: (p.y - origin.y) / scale };
        };
        const [x, y, z] = centre;
        const rows = effect === 'burn' ? this.fireContourRows : this.contourRows;
        elementOutline(rows, vertices.map(relative), relative([x, y + 1, z]), effect, now / 1000, seed, compact);
        const source = compact ? 'block' : weapon ? 'weapon' : 'group';
        drawElementContour(g, rows, origin.x * this.px, origin.y * this.px + this.offsetY, this.px * scale, now / 111 + seed, effect, source);
      };
      for (const { band, indices } of this.statusContours) drawBand(band, (v) => v, 1, indices[0] * 0.83);
      for (const { slot, bands, xf, scale } of this.attContours) {
        const place = (v: Vec3): Vec3 => {
          const [x, y, z] = mul(xf.m, v);
          return [x + xf.t[0], y + xf.t[1], z + xf.t[2]];
        };
        for (const [i, band] of bands.entries()) drawBand(band, place, scale, slot * 2.4 + i, true);
      }
    }
    this.poisonDrips?.draw(g, now);
  }

  private drawHitPattern(g: Phaser.GameObjects.Graphics, projection: ProjectOpts) {
    const hit = this.hitPattern;
    if (!hit) return;
    const progress = (this.scene.time.now - hit.start) / hit.duration;
    if (progress >= 1) {
      this.hitPattern = undefined;
      return;
    }
    const alpha = Math.min(1, (1 - progress) * 2);
    for (const face of projectModel(hit.shapes, projection)) {
      const [block, color] = hit.cells[face.block];
      const pts = this.toScreen({ ...face, block });
      g.fillStyle(color, 0.58 * alpha).fillPoints(pts, true);
      g.lineStyle(2.3, color, 0.94 * alpha).strokePoints(pts, true);
    }
  }

  private drawArtifactBlockGlow(g: Phaser.GameObjects.Graphics, pts: Phaser.Math.Vector2[], kind: ArtifactBlockGlow) {
    const { edge, highlight } = ARTIFACT_BLOCK_GLOW[kind];
    const shieldPhase = (this.scene.time.now % 780) / 780;
    const reflecting = kind !== 'shield';
    const shielded = kind !== 'reflect';
    g.fillStyle(edge, shielded ? 0.2 + 0.04 * Math.sin(shieldPhase * Math.PI * 2) : 0.14).fillPoints(pts, true);
    g.lineStyle(1.5, edge, 0.83).strokePoints(pts, true);
    if (shielded) {
      g.lineStyle(1.4, ARTIFACT_BLOCK_GLOW.shield.highlight, 0.82);
      this.drawFaceBands(g, pts, 0.33, [shieldPhase, (shieldPhase + 0.52) % 1]);
    }
    if (reflecting) {
      const sweep = (this.scene.time.now % REFLECTION_SWEEP_MS) / REFLECTION_SWEEP_MS;
      g.lineStyle(3, highlight, 0.9);
      this.drawFaceBands(g, pts, -1.35, [sweep, 1 - sweep]);
    }
  }

  /** Обрезает полосы по контуру видимой грани куба. */
  private drawFaceBands(g: Phaser.GameObjects.Graphics, pts: Phaser.Math.Vector2[], slope: number, bands: number[]) {
    const slopes = pts.map((p) => p.y + p.x * slope);
    const min = Math.min(...slopes), span = Math.max(...slopes) - min;
    for (const band of bands) {
      const level = min + span * band;
      const points = [];
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        if ((slopes[i] < level) === (slopes[j] < level)) continue;
        const t = (level - slopes[i]) / (slopes[j] - slopes[i]);
        points.push({ x: Phaser.Math.Linear(pts[i].x, pts[j].x, t), y: Phaser.Math.Linear(pts[i].y, pts[j].y, t) });
      }
      if (points.length === 2) g.lineBetween(points[0].x, points[0].y, points[1].x, points[1].y);
    }
  }

  private drawPedestal(g: Phaser.GameObjects.Graphics) {
    const { floor, radius, height } = pedestalShape(this.opts.blocks, this.pivot);
    const project = (x: number, y: number, z: number) => {
      const p = projectPoint([this.pivot[0] + x, y, this.pivot[2] + z], this.yaw, this.pivot);
      return new Phaser.Math.Vector2(p.x * this.px, p.y * this.px + this.offsetY);
    };
    const circle = (y: number, r: number) => Array.from({ length: 48 }, (_, i) => {
      const angle = i * Math.PI / 24;
      return project(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
    g.fillStyle(0x412416).fillPoints(circle(floor - height, radius), true);
    const topRadius = radius * 0.98;
    const face = circle(floor, topRadius);
    g.fillStyle(0x976238).fillPoints(face, true);
    g.lineStyle(2, 0x4d2b17, 0.7);
    for (const offset of [-0.68, -0.28, 0.14, 0.54]) {
      const z = offset * topRadius;
      const end = Math.sqrt(topRadius ** 2 - z ** 2) * 0.98;
      const left = project(-end, floor, z);
      const right = project(end, floor, z);
      g.lineBetween(left.x, left.y, right.x, right.y);
    }
    g.lineStyle(1.5, 0xc89b54).strokePoints(face, true);
  }

  /** Пятна только внутри выпуклой видимой грани — 2D-запасной вариант текстурной маски. */
  private drawSpots(g: Phaser.GameObjects.Graphics, pts: Phaser.Math.Vector2[], base: number, light: number, alpha: number) {
    const poly = new Phaser.Geom.Polygon(pts);
    const cx = pts.reduce((n, p) => n + p.x, 0) / pts.length;
    const cy = pts.reduce((n, p) => n + p.y, 0) / pts.length;
    const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    const r = Math.max(1, Math.min(w, h) * 0.12);
    g.fillStyle(shade(base, light * 0.58), 0.55 * alpha);
    for (const [dx, dy, k] of [[0, 0, 1], [-0.23, 0.12, 0.65], [0.22, -0.15, 0.8]]) {
      const x = cx + w * dx, y = cy + h * dy;
      if (Phaser.Geom.Polygon.Contains(poly, x, y)) g.fillEllipse(x, y, r * 2 * k, r * 1.5 * k);
    }
  }

  private baseColor(i: number): number {
    const fl = this.flashes.get(i);
    if (fl !== undefined) return fl;
    const c = this.opts.colorOf?.(i);
    if (c !== undefined) return c;
    if (this.opts.neutral) return NEUTRAL_BLOCK;
    const own = this.opts.blocks[i].color;
    return own ? hexToNum(own) : NEUTRAL_BLOCK;
  }

  private toScreen(f: Face): Phaser.Math.Vector2[] {
    const pts: Phaser.Math.Vector2[] = [];
    const sc = this.scatter?.get(f.block);
    const dx = sc?.x ?? 0;
    const dy = sc?.y ?? 0;
    for (let i = 0; i < f.points.length; i += 2) pts.push(new Phaser.Math.Vector2(f.points[i] * this.px + dx, f.points[i + 1] * this.px + this.offsetY + dy));
    return pts;
  }

  /**
   * Рассыпаться в частицы: модель тает сверху вниз, каждый куб и предмет на месте распадается
   * на мелкие осколки своего цвета — они вспархивают, падают и гаснут. Возвращает длительность, мс.
   */
  playCrumble(dur = 1400): number {
    if (this.hitPattern) {
      this.hitPattern = undefined;
      this.redraw();
    }
    this.hover(null);
    this.markers.setVisible(false);
    const n = this.prepared.length;
    // центр и цвет каждого блока/предмета на экране — по текущим граням
    const acc = new Map<number, { x: number; y: number; k: number; color: number }>();
    for (const f of this.faces) {
      const c = acc.get(f.block) ?? { x: 0, y: 0, k: 0, color: f.block >= n ? this.attColor[f.block - n] : this.baseColor(f.block) };
      for (let i = 0; i < f.points.length; i += 2) {
        c.x += f.points[i] * this.px;
        c.y += f.points[i + 1] * this.px + this.offsetY;
        c.k++;
      }
      acc.set(f.block, c);
    }
    const look = this.opts.lookOf;
    const centers = [...acc].map(([block, c]) => ({ block, x: c.x / c.k, y: c.y / c.k, color: c.color, dim: block < n && !!look && look(block) !== 'solid' }));
    if (!centers.length) return 0;
    const top = Math.min(...centers.map((c) => c.y));
    const bottom = Math.max(...centers.map((c) => c.y));
    const span = Math.max(1, bottom - top);
    const sweep = dur * 0.45; // волна распада сверху вниз
    const life = dur - sweep;
    const size = Math.max(2, this.px * 0.22);
    this.scatter = new Map(centers.map((c) => [c.block, { x: 0, y: 0, a: 1 }]));
    const layer = this.scene.add.container(0, 0);
    this.add(layer);
    for (const c of centers) {
      const delay = ((c.y - top) / span) * sweep + Math.random() * dur * 0.06;
      // куб гаснет быстро, на его месте — осколки
      this.scene.time.delayedCall(delay, () => {
        if (!this.active || !this.scatter) return;
        this.scatter.set(c.block, { x: 0, y: 0, a: 0 });
        this.redraw();
        const count = c.dim ? 2 : c.block >= n ? 7 : 5;
        for (let k = 0; k < count; k++) {
          const s0 = size * (0.6 + Math.random() * 0.8);
          const col = shade(c.color, 0.75 + Math.random() * 0.45);
          const r = this.scene.add.rectangle(c.x + (Math.random() - 0.5) * this.px * 0.6, c.y + (Math.random() - 0.5) * this.px * 0.6, s0, s0, col, c.dim ? 0.35 : 1);
          r.setAngle(Math.random() * 90);
          layer.add(r);
          const vx = (Math.random() - 0.5) * this.px * 2.4;
          const up = this.px * (0.4 + Math.random() * 0.9);
          const fall = this.px * (1.5 + Math.random() * 2.5);
          const t = life * (0.7 + Math.random() * 0.3);
          this.scene.tweens.add({ targets: r, x: r.x + vx, duration: t, ease: 'Sine.easeOut' });
          // вверх и вниз — как подброшенная пыль
          this.scene.tweens.add({ targets: r, y: r.y - up, duration: t * 0.3, ease: 'Quad.easeOut', onComplete: () => r.active && this.scene.tweens.add({ targets: r, y: r.y + up + fall, duration: t * 0.7, ease: 'Quad.easeIn' }) });
          this.scene.tweens.add({ targets: r, angle: r.angle + (Math.random() - 0.5) * 540, scale: 0.3, alpha: 0, duration: t, ease: 'Quad.easeIn', onComplete: () => r.destroy() });
        }
      });
    }
    this.scene.time.delayedCall(dur + 50, () => layer.active && layer.destroy());
    return dur;
  }

  blockAt(p: { x: number; y: number }): number | null {
    return this.faceAt(p)?.block ?? null;
  }

  private faceAt(p: { x: number; y: number }): Face | undefined {
    const m = this.getWorldTransformMatrix();
    const local = m.applyInverse(p.x, p.y);
    const look = this.opts.lookOf;
    for (let k = this.faces.length - 1; k >= 0; k--) {
      const f = this.faces[k];
      if (f.block >= this.prepared.length) continue; // предметы не нажимаются
      if (look && (look(f.block) === 'hidden' || look(f.block) === 'faint')) continue;
      const poly = new Phaser.Geom.Polygon(this.toScreen(f));
      if (Phaser.Geom.Polygon.Contains(poly, local.x, local.y)) return f;
    }
  }

  hover(i: number | null, face?: number) {
    if (i === this.hovered && face === this.hoveredFace) return;
    const changed = i !== this.hovered;
    this.hovered = i;
    this.hoveredFace = face;
    this.redraw();
    if (changed) this.emit(i === null ? 'blockout' : 'blockover', i);
  }

  private drawSlots() {
    const pivot = this.effPivot();
    // маркеры пересоздаются, только если что-то сдвинулось — redraw идёт каждый кадр
    const key = `${this.yaw}|${pivot.join()}|${this.px}|${(this.opts.equipped ?? []).map((e) => (e ? 1 : 0)).join('')}|${this.opts.slotMarkers}|${this.opts.selectedSlot}`;
    if (key === this.markersKey) return;
    this.markersKey = key;
    this.markers.removeAll(true);
    if (this.opts.slotMarkers === false) return;
    for (const [k, s] of (this.opts.slots ?? []).entries()) {
      const selected = this.opts.selectedSlot === k;
      if (this.opts.equipped?.[k] && !selected) continue;
      const p = projectPoint(s.pos, this.yaw, pivot);
      const x = p.x * this.px;
      const y = p.y * this.px + this.offsetY;
      const hand = s.type === 'Hand';
      const g = this.scene.add.graphics();
      const color = hand ? COLOR.highlight : COLOR.mana;
      if (selected) g.lineStyle(2, 0xffffff, 0.9).strokeCircle(x, y, 13);
      g.fillStyle(color, 0.95).lineStyle(2, 0x2b1a0a, 0.8);
      if (hand) g.fillPoints([new Phaser.Math.Vector2(x, y - 9), new Phaser.Math.Vector2(x + 9, y), new Phaser.Math.Vector2(x, y + 9), new Phaser.Math.Vector2(x - 9, y)], true).strokePoints([new Phaser.Math.Vector2(x, y - 9), new Phaser.Math.Vector2(x + 9, y), new Phaser.Math.Vector2(x, y + 9), new Phaser.Math.Vector2(x - 9, y)], true);
      else g.fillCircle(x, y, 8).strokeCircle(x, y, 8);
      this.markers.add(g);
      this.markers.add(text(this.scene, x, y, hand ? (s.isLeftHand ? 'Л' : 'П') : 'А', { kind: 'mono', size: 10, weight: 700, color: hand ? COLOR.ink : '#ffffff' }).setOrigin(0.5));
    }
  }
}
