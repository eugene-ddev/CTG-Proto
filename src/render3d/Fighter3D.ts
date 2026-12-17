// Боец в 3D-бою: модель из кубов, оружие в слотах, клипы ударов, отдача, уворот, рассыпание.
// Внутри группы unity координаты — как в чертежах (Unity: X вправо, Y вверх, Z вперёд); зеркало по Z переводит их в three.js.
import {
  BackSide, Box3, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, LinearSRGBColorSpace, LineBasicMaterial, LineSegments, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import type { ArtifactEffect, BlockGeometry, CharacterBlueprintSlot, EffectId, ItemModel, Vec3 } from '../data/types';
import { ARTIFACT_BLOCK_GLOW, ARTIFACT_GLOW, ARTIFACT_RETURN_MS, EFFECT_TINT, IDLE_KEYS, IDLE_PERIOD_MS, REFLECTION_SWEEP_MS, SLOT_SCALE, idleItemPose, sampleArtifactMotion, samplePose, type ActiveArtifact, type ArtifactBlockGlow } from '../render/anim';
import { eulerMatrix, quatMatrix, type Mat3 } from '../render/iso';
import { isWeaponSteel } from '../render/weaponElements';
import { statusElementBands, type StatusBand } from '../render/elementalContours';
import { skinColorOf } from '../data/skins';
import type { Arena3D } from './Arena3D';
import { ARTIFACT_SHELL_LIFT, artifactShellGeometries } from './artifactShell';
import { BLOCK_EDGES, blockGeometry, blockMaterial, unityColor } from './blocks';
import { CLIPS, sampleBody, sampleWeapon, weaponStyleOf, type BodyPose, type Clip, type WeaponStyle } from './clips';
import { Trail } from './fx';
import { disposeElementContour, type ElementContourMesh } from './elementContour';
import { WeaponFx, emitElementMotes, emitPoisonDrip, type PoisonEmitter } from './weaponFx';

const NEUTRAL = 0xc2b8a3;
const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
/** Тело длинное — полный разворот из клипа выглядел бы заносом; берём долю. */
const YAW_SCALE = 0.5;
const hex = (color?: string) => (color ? parseInt(color.slice(1), 16) : NEUTRAL);
const ICE = new Color(0xbfe9ff);

// контуры — по габариту блока (без шипа): у целых кубов еле заметные (рёбра и пазы уже в карте нормалей),
// у разбитых — светлый контур на месте куба
const CUBE_EDGES = BLOCK_EDGES.cube;
const WEDGE_EDGES = BLOCK_EDGES.wedge;
const EDGE_MAT = new LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16 });
const GHOST_EDGE_MAT = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false });
const HIT_FILL_ALPHA = 0.68;
const HIT_OUTLINE_ALPHA = 0.94;

export const setFromMat3 = (out: Matrix4, m: Mat3, k: number, t: [number, number, number]) =>
  out.set(m[0][0] * k, m[0][1] * k, m[0][2] * k, t[0], m[1][0] * k, m[1][1] * k, m[1][2] * k, t[1], m[2][0] * k, m[2][1] * k, m[2][2] * k, t[2], 0, 0, 0, 1);

type BlockMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

interface BlockStatus extends PoisonEmitter {
  effects: Set<EffectId>;
  ice?: InstancedMesh;
}

function artifactBlockGlowMaterial(kind: ArtifactBlockGlow) {
  const { edge, highlight } = ARTIFACT_BLOCK_GLOW[kind];
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: {
      SHIELD_RIPPLE: kind === 'reflect' ? 0 : 1,
      REFLECTION_BANDS: kind === 'shield' ? 0 : 1,
    },
    uniforms: {
      time: { value: 0 },
      baseColor: { value: new Color().setHex(kind === 'reflect' ? edge : 0x2eadff, LinearSRGBColorSpace) },
      edgeColor: { value: new Color().setHex(kind === 'reflect' ? highlight : ARTIFACT_BLOCK_GLOW.shield.highlight, LinearSRGBColorSpace) },
      reflectionColor: { value: new Color().setHex(highlight, LinearSRGBColorSpace) },
    },
    vertexShader: `
      varying vec3 cell;
      varying vec3 facing;
      varying vec3 viewDir;
      void main() {
        cell = position - vec3(0.0, ${ARTIFACT_SHELL_LIFT}, 0.0);
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        facing = normalize(normalMatrix * normal);
        viewDir = -eye.xyz;
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 baseColor;
      uniform vec3 edgeColor;
      uniform vec3 reflectionColor;
      varying vec3 cell;
      varying vec3 facing;
      varying vec3 viewDir;
      void main() {
        float ripple = 0.0;
        #if SHIELD_RIPPLE
          float wave = length(cell - vec3(-0.25, 0.48, 0.17)) * 18.0;
          ripple = pow(0.5 + 0.5 * sin(wave - time * 7.0), 5.0);
        #endif
        float glint = 0.0;
        #if REFLECTION_BANDS
          float diagonal = dot(cell, vec3(0.80, 0.60, -0.75));
          float sweep = mix(-1.35, 1.35, fract(time / ${REFLECTION_SWEEP_MS / 1000}));
          float distanceToBand = abs(abs(diagonal) - abs(sweep));
          glint = 1.0 - smoothstep(0.035, 0.14, distanceToBand);
        #endif
        float rim = pow(1.0 - clamp(dot(normalize(facing), normalize(viewDir)), 0.0, 1.0), 2.0);
        vec3 p = abs(cell);
        float edge = smoothstep(0.48, 0.56, max(min(p.x,p.y), max(min(p.y,p.z),min(p.z,p.x))));
        vec3 color = mix(baseColor, edgeColor, ripple * 0.62 + edge * 0.3);
        color = mix(color, reflectionColor, glint * 0.85);
        gl_FragColor = vec4(color, 0.13 + max(ripple * 0.24, glint * 0.38) + rim * 0.1 + edge * 0.38);
      }
    `,
  });
}

/** Блок — меш и материал из Unity-клиента (render3d/blocks.ts). */
function blockMesh(b: BlockGeometry, color: number, pattern?: 'spots'): BlockMesh {
  const cube = b.shape === 'cube';
  const opacity = b.opacity ?? 1;
  const mesh = new Mesh(blockGeometry(b.shape), blockMaterial(b.shape, color, opacity, pattern));
  mesh.matrixAutoUpdate = false;
  setFromMat3(mesh.matrix, b.quat ? quatMatrix(b.quat) : eulerMatrix(b.rot), b.scale ?? 1, b.pos);
  mesh.castShadow = opacity >= 1;
  mesh.receiveShadow = true;
  const edges = new LineSegments(cube ? CUBE_EDGES : WEDGE_EDGES, EDGE_MAT);
  mesh.add(edges);
  return mesh;
}

/** Цвет стихии удара: первый эффект оружия с известным цветом. */
function gemTint(effects?: readonly EffectId[]): number | undefined {
  const id = effects?.find((e) => e !== 'shield');
  return id ? EFFECT_TINT[id] : undefined;
}

export interface Fighter3DOpts {
  side: 'player' | 'enemy';
  blueprintId: string;
  skinId?: string;
  pattern?: 'spots';
  blocks: BlockGeometry[];
  slots: CharacterBlueprintSlot[];
  equipped: Array<ItemModel | null>;
  colorOf: (index: number) => number;
  alive: (index: number) => boolean;
  /** Эффекты удара по слотам (камни в оружии): оружие светится и искрит цветом стихии. */
  slotEffects?: Array<readonly EffectId[] | undefined>;
}

/** Что известно об ударе заранее — чтобы прицелиться в куб и вовремя увернуться. */
export interface AttackCtx {
  itemId?: string | null;
  pattern?: string;
  target?: Fighter3D;
  block?: number;
  outcome?: 'hit' | 'evade' | 'shield';
  crit?: boolean;
  /** Эффекты удара (камни в оружии) — красят шлейф и искры. */
  effects?: readonly EffectId[];
}

interface Action {
  kind: 'attack' | 'artifact';
  slot: number;
  clip?: Clip;
  style?: WeaponStyle;
  start: number;
  dur: number;
  color?: number;
  hit?: () => void;
  ctx?: AttackCtx;
  /** Удар начат, когда боец уже стоял у цели (вторая рука, серия кинжала): тело не возвращается между ударами. */
  chained: boolean;
  /** Смещение тела к цели (локально: x — вбок, z — вперёд со знаком минус) и поправка высоты оружия. */
  reach: Vector3;
  aimY: number;
  evadeSent?: boolean;
}

interface SlotRig {
  slot: CharacterBlueprintSlot;
  holder: Group;
  pose: Group;
  model: ItemModel;
  tip: Vector3;
  base: Vector3;
  trail?: Trail;
  /** Светящиеся блоки клинка с камнем или артефакта. */
  tint?: number;
  glowBlocks: BlockMesh[];
  blocks: BlockMesh[];
  effects?: WeaponFx;
}

const tmpQ = new Quaternion(), restQ = new Quaternion();
const tmpP = new Vector3(), restP = new Vector3();
const tmpM = new Matrix4();
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3();
const bodyPose: BodyPose = { adv: 0, hop: 0, yaw: 0, pitch: 0 };

export class Fighter3D {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly unity = new Group();
  private readonly meshes: Array<BlockMesh> = [];
  private readonly profiles: Float32Array[] = [];
  private readonly contactShadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly solid: boolean[];
  private readonly flashes = new Map<number, { left: number; total: number }>();
  private readonly hitCells: Array<{
    fill: Mesh<BufferGeometry, MeshBasicMaterial>;
    outline: LineSegments<BufferGeometry, LineBasicMaterial>;
  }> = [];
  private hitPatternStart = 0;
  private hitPatternDuration = 0;
  private readonly rigs = new Map<number, SlotRig>();
  private readonly actions = new Map<number, Action>();
  private readonly activeArtifacts = new Map<number, ActiveArtifact>();
  private weaponBoosted = false;
  private artifactBlockGlows?: {
    materials: Map<ArtifactBlockGlow, ShaderMaterial>;
    shells: Map<number, Mesh<BufferGeometry, ShaderMaterial>>;
  };
  private readonly home = new Vector3();
  /** Центр модели (Unity) и её габариты. */
  private readonly centre: Vector3;
  readonly halfLength: number;
  readonly halfWidth: number;
  private readonly frontZ: number;
  private facing = 1;
  private readonly bodyOffset = new Vector3();
  private readonly knock = new Vector3();
  private readonly knockVel = new Vector3();
  private tilt = 0;
  private tiltVel = 0;
  private evade?: { start: number; dur: number; landed: boolean };
  private crumbled = false;
  /** Эффекты на кубах (горение, яд, лёд) и таймеры их частиц. */
  private readonly statuses = new Map<number, BlockStatus>();
  private statusContours = new Map<string, StatusBand & { mesh: ElementContourMesh }>();
  private statusContoursDirty = false;
  private readonly baseColors: Color[] = [];
  private statusClock = 0;
  private glowClock = 0;
  private shield?: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly t0: number;

  constructor(private readonly arena: Arena3D, private readonly opts: Fighter3DOpts) {
    this.t0 = arena.now;
    const xs = opts.blocks.map((b) => b.pos[0]), ys = opts.blocks.map((b) => b.pos[1]), zs = opts.blocks.map((b) => b.pos[2]);
    const [x0, x1, y0, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.min(...zs), Math.max(...zs)];
    this.centre = new Vector3((x0 + x1) / 2, y0 - 0.5, (z0 + z1) / 2);
    this.halfLength = (z1 - z0) / 2 + 0.5;
    this.halfWidth = (x1 - x0) / 2 + 0.5;
    this.frontZ = z1 + 0.5;
    this.unity.scale.set(1, 1, -1);
    this.unity.position.set(-this.centre.x, -this.centre.y, this.centre.z);
    this.body.rotation.order = 'YXZ';
    this.body.add(this.unity);
    this.root.add(this.body);
    this.contactShadow = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({
      map: arena.fx.softMask, color: 0x180e09, transparent: true, depthWrite: false, opacity: 0.58,
    }));
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.scale.set(this.halfWidth + 0.6, this.halfLength + 0.6, 1);
    this.contactShadow.position.y = 0.004;
    this.root.add(this.contactShadow);

    this.solid = opts.blocks.map((_, i) => opts.alive(i));
    opts.blocks.forEach((b, i) => {
      const mesh = blockMesh(b, skinColorOf(opts.blueprintId, opts.skinId, i) ?? opts.colorOf(i), opts.pattern);
      this.meshes.push(mesh);
      // Для контакта с полом достаточно координат Y и Z вершин в системе корпуса.
      const points = mesh.geometry.getAttribute('position');
      const profile = new Float32Array(points.count * 2);
      for (let j = 0; j < points.count; j++) {
        v1.fromBufferAttribute(points, j).applyMatrix4(mesh.matrix);
        profile[2 * j] = v1.y - this.centre.y;
        profile[2 * j + 1] = this.centre.z - v1.z;
      }
      this.profiles.push(profile);
      this.baseColors.push(mesh.material.color.clone());
      this.unity.add(mesh);
      if (!this.solid[i]) this.applyLook(i);
    });

    opts.equipped.forEach((model, k) => {
      const slot = opts.slots[k];
      if (!model || !slot) return;
      const holder = new Group();
      const scale = slot.scale ?? SLOT_SCALE;
      holder.position.set(...slot.pos);
      holder.scale.set(slot.isLeftHand ? -scale : scale, scale, scale);
      const pose = new Group();
      const inner = new Group();
      inner.scale.setScalar(model.scale);
      const slotEffects = slot.type === 'Hand' ? opts.slotEffects?.[k] : undefined;
      const tint = gemTint(slotEffects?.filter((effect) => effect !== 'burn'));
      const glowBlocks: BlockMesh[] = [];
      const blocks: BlockMesh[] = [];
      const top = Math.max(...model.blocks.map((b) => b.pos[1])) + 0.5;
      const bottom = Math.min(...model.blocks.map((b) => b.pos[1])) - 0.5;
      for (const b of model.blocks) {
        const mesh = blockMesh(b, hex(b.color));
        blocks.push(mesh);
        inner.add(mesh);
        if (slot.type === 'Artifact') glowBlocks.push(mesh);
        else if (tint !== undefined && isWeaponSteel(b)) {
          mesh.material.emissive.set(tint);
          glowBlocks.push(mesh);
        }
      }
      const base = new Vector3(0, (bottom + (top - bottom) * 0.58) * model.scale, 0);
      if (slot.type === 'Artifact' && blocks.length) {
        const bounds = new Box3().setFromObject(inner, true);
        const center = bounds.getCenter(base);
        inner.position.set(-center.x, -bounds.min.y, -center.z);
        base.set(0, (bounds.max.y - bounds.min.y) / 2, 0);
      }
      const effects = slotEffects?.some((effect) => effect !== 'shield') ? new WeaponFx(arena.fx, inner, model.blocks, blocks, slotEffects, this.t0) : undefined;
      pose.add(inner);
      holder.add(pose);
      this.unity.add(holder);
      this.rigs.set(k, {
        slot, holder, pose, model, tint, glowBlocks, blocks, effects,
        tip: new Vector3(0, top * model.scale, 0),
        base,
      });
    });
    arena.scene.add(this.root);
  }

  /** Поставить бойца: x — мировая координата центра, facing: +1 — смотрит вправо (+X), −1 — влево. */
  place(x: number, facing: 1 | -1) {
    this.facing = facing;
    this.home.set(x, 0, 0);
    this.root.position.copy(this.home);
    this.root.rotation.y = (-facing * Math.PI) / 2;
    this.setBodyPose(0, 0, 0, 0, 0);
    this.root.updateMatrixWorld(true);
  }

  /** Направление «вперёд» бойца в мире. */
  get forward(): Vector3 {
    return new Vector3(this.facing, 0, 0);
  }

  get isAnimating(): boolean {
    return this.actions.size > 0 || this.evade !== undefined || this.crumbled;
  }

  /** Смещение от выпада вдоль заданной мировой оси. */
  lungeAlong(axis: Vector3): number {
    return v1.copy(this.bodyOffset).applyQuaternion(this.root.quaternion).dot(axis);
  }

  /** Экранная X центра бойца (для подписей над ним). */
  get x(): number {
    return this.screenCentre().x;
  }

  screenCentre(): { x: number; y: number } {
    return this.arena.project(v1.copy(this.home).setY(1));
  }

  /** Центр куба на экране — для чисел урона и надписей. */
  blockWorldPos(index: number): { x: number; y: number } {
    return this.arena.project(this.blockPoint(index, v1));
  }

  projectBodyPoint(point: Vec3): { x: number; y: number } {
    return this.arena.project(this.unity.localToWorld(v1.set(...point)));
  }

  slotWorldPos(index: number): { x: number; y: number } | null {
    const rig = this.rigs.get(index);
    return rig?.holder.visible ? this.arena.project(rig.pose.localToWorld(v1.copy(rig.base))) : null;
  }

  /** Центр куба в мире. */
  blockPoint(index: number, out = new Vector3()): Vector3 {
    const mesh = this.meshes[index];
    if (!mesh) return out.copy(this.root.position).setY(1);
    this.root.updateMatrixWorld(true);
    return out.setFromMatrixPosition(mesh.matrixWorld);
  }

  // ───────────── действия ─────────────

  /** Удар слотом: клип по типу оружия, рывок к кубу-цели. Возвращает задержку до попадания, мс. */
  playAttack(slot: number, _style: unknown, dur: number, onHit?: () => void, ctx: AttackCtx = {}): number {
    const prev = this.actions.get(slot);
    prev?.hit?.();
    const rig = this.rigs.get(slot);
    const forward = this.advance();
    let style = weaponStyleOf(rig ? ctx.itemId : null, ctx.pattern);
    const chained = forward > 0.6;
    if (style === 'stab' && chained && prev?.kind === 'attack' && (prev.style === 'stab' || prev.style === 'stabCombo')) style = 'stabCombo';
    const clip = CLIPS[style];
    const action: Action = { kind: 'attack', slot, clip, style, start: this.arena.now, dur, hit: onHit, ctx, chained, reach: new Vector3(), aimY: 0 };
    // рывок с места — пыль из-под хвоста
    if (!chained) this.arena.fx.dust(this.footPoint(-0.5), 5, { dir: this.forward.negate(), speed: 2.5, size: 0.9 });
    this.solveReach(action, rig);
    this.actions.set(slot, action);
    if (rig && clip.trail[1] > clip.trail[0]) {
      rig.trail ??= new Trail(this.arena.scene);
      rig.trail.setColor(ctx.crit ? 0xffd24a : gemTint(ctx.effects) ?? clip.trailColor);
    }
    return dur * clip.hit;
  }

  /** Насколько тело сейчас выдвинуто к цели, 0..1. */
  private advance(): number {
    let best = 0;
    for (const a of this.actions.values()) {
      if (a.kind !== 'attack' || !a.clip) continue;
      const u = (this.arena.now - a.start) / a.dur;
      best = Math.max(best, this.advOf(a, u));
    }
    return best;
  }

  private advOf(a: Action, u: number): number {
    const adv = sampleBody(a.clip!, u, bodyPose).adv;
    return a.chained && u <= a.clip!.hit ? Math.max(adv, 1) : adv;
  }

  /** Куда и насколько шагнуть, чтобы в момент попадания остриё пришло в куб-цель. */
  private solveReach(a: Action, rig?: SlotRig) {
    const clip = a.clip!;
    const target = a.ctx?.target;
    const gap = this.arena.gap;
    if (!target || a.ctx?.block === undefined) {
      a.reach.set(0, 0, -(gap - 1));
      return;
    }
    // поза в момент попадания при теле «дома»
    const keepPos = this.body.position.clone(), keepRot = this.body.rotation.clone(), keepRoot = this.root.position.clone();
    const hitBody = sampleBody(clip, clip.hit, bodyPose);
    this.root.position.copy(this.home);
    const sign = rig?.slot.isLeftHand ? -1 : 1;
    this.setBodyPose(0, 0, hitBody.hop, -hitBody.yaw * YAW_SCALE * DEG * sign, -hitBody.pitch * 0.6 * DEG);
    if (rig) {
      this.idlePose(a.slot, rig);
      sampleWeapon(clip, clip.hit, restQ, restP, tmpQ, tmpP);
      rig.pose.quaternion.copy(tmpQ);
      rig.pose.position.copy(tmpP);
    }
    this.root.updateMatrixWorld(true);
    const tip = rig ? rig.pose.localToWorld(v1.copy(rig.tip)) : this.unity.localToWorld(v1.set(this.centre.x, this.centre.y + 1.2, this.frontZ));
    const aim = target.blockPoint(a.ctx.block, v2).addScaledVector(this.forward, -0.35);
    const local = this.root.worldToLocal(v3.copy(aim)).sub(this.root.worldToLocal(tip));
    // вперёд — это −Z локально; не заходить вглубь противника дальше пары кубов
    const maxForward = gap + 0.6;
    a.reach.set(Math.max(-4, Math.min(4, local.x)), 0, -Math.max(gap * 0.35, Math.min(maxForward, -local.z)));
    a.aimY = rig ? Math.max(-2.6, Math.min(1.6, local.y)) / (rig.slot.scale ?? SLOT_SCALE) : 0;
    this.body.position.copy(keepPos);
    this.body.rotation.copy(keepRot);
    this.root.position.copy(keepRoot);
  }

  /** Уворот: отскок назад, от удара; пыль из-под ног на старте и при приземлении. */
  playEvade(dur: number) {
    if (this.evade && this.arena.now - this.evade.start < this.evade.dur * 0.8) return this;
    this.evade = { start: this.arena.now, dur, landed: false };
    this.arena.fx.dust(this.footPoint(0.6), 7, { dir: this.forward, speed: 3.5 });
    return this;
  }

  /** Точка на земле под бойцом: along — доля длины тела вперёд (+1 — нос, −1 — хвост), с учётом текущего смещения. */
  private footPoint(along: number): Vector3 {
    this.root.updateMatrixWorld(true);
    return this.body.localToWorld(new Vector3(0, 0, -along * this.halfLength)).setY(0.05);
  }

  /** Срабатывание артефакта: взлетает, вращается, увеличивается, вспышка и кольца. */
  playArtifact(slot: number, dur: number, color: number) {
    const start = this.arena.now;
    this.actions.set(slot, { kind: 'artifact', slot, start, dur, color, chained: false, reach: new Vector3(), aimY: 0 });
    const active = this.activeArtifacts.get(slot);
    if (active) active.spinStart = start + dur;
    const rig = this.rigs.get(slot);
    if (rig) {
      this.root.updateMatrixWorld(true);
      const at = rig.pose.localToWorld(rig.base.clone());
      this.arena.fx.flash(at, color, 3.2, 0.26, 40);
      this.arena.fx.ring(at, color, 0.4, 2.9, 0.45, new Vector3(0, 0.25, 1));
      this.arena.fx.sparksAt(at, color, 18, { speed: 9, grav: -0.15, life: [0.3, 0.7] });
    }
    return this;
  }

  setArtifactActive(slot: number, kind: ArtifactEffect['kind'] | null) {
    if (kind) this.activeArtifacts.set(slot, { kind, spinStart: this.arena.now });
    else this.activeArtifacts.delete(slot);
    const rig = this.rigs.get(slot);
    for (const mesh of rig?.glowBlocks ?? []) {
      mesh.material.emissive.set(kind ? ARTIFACT_GLOW[kind] : 0x000000);
      mesh.material.emissiveIntensity = kind ? 0.55 : 0;
    }
  }

  setWeaponBoosted(active: boolean) {
    if (active === this.weaponBoosted) return;
    this.weaponBoosted = active;
    for (const rig of this.rigs.values()) {
      if (rig.slot.type !== 'Hand') continue;
      for (const mesh of rig.blocks) {
        mesh.material.emissive.set(active ? ARTIFACT_GLOW.damageBoost : 0x000000);
        mesh.material.emissiveIntensity = active ? 0.85 : 0;
      }
      if (!active && rig.tint !== undefined) {
        for (const mesh of rig.glowBlocks) {
          mesh.material.emissive.set(rig.tint);
          mesh.material.emissiveIntensity = 0.5;
        }
      }
    }
  }

  setArtifactBlockGlows(blocks: ReadonlyMap<number, ArtifactBlockGlow>) {
    const active = [...blocks].filter(([index]) => this.solid[index]);
    if (!this.artifactBlockGlows && !active.length) return;
    const glow = this.artifactBlockGlows ??= { materials: new Map(), shells: new Map() };
    const changed = active.length !== glow.shells.size || active.some(([index]) => !glow.shells.has(index));
    const geometries = changed ? artifactShellGeometries(this.opts.blocks, new Map(active.map(([index]) => [index, this.meshes[index].matrix]))) : undefined;
    for (const [index, shell] of glow.shells) {
      if (blocks.has(index) && this.solid[index]) continue;
      shell.removeFromParent();
      shell.geometry.dispose();
      glow.shells.delete(index);
    }
    for (const [index, kind] of active) {
      let material = glow.materials.get(kind);
      if (!material) {
        material = artifactBlockGlowMaterial(kind);
        glow.materials.set(kind, material);
      }
      const existing = glow.shells.get(index);
      const geometry = geometries?.get(index);
      if (existing) {
        existing.material = material;
        if (geometry) {
          existing.geometry.dispose();
          existing.geometry = geometry;
        }
        continue;
      }
      const shell = new Mesh(geometry!, material);
      shell.renderOrder = 5;
      this.meshes[index].add(shell);
      glow.shells.set(index, shell);
    }
  }

  /** Вспышка куба цветом (попадание, тик эффекта). */
  flashBlock(index: number, color: number, ms = 160) {
    const mesh = this.meshes[index];
    if (!mesh) return this;
    mesh.material.emissive.set(color);
    this.flashes.set(index, { left: ms, total: ms });
    return this;
  }

  /** След удара остаётся на модели, даже если куб разбился в этот кадр. */
  showHitPattern(cells: ReadonlyMap<number, number>, duration: number) {
    this.clearHitPattern();
    this.hitPatternStart = this.arena.now;
    this.hitPatternDuration = duration;
    for (const [index, color] of cells) {
      const mesh = this.meshes[index];
      const fill = new Mesh(mesh.geometry, new MeshBasicMaterial({
        color, transparent: true, opacity: HIT_FILL_ALPHA, depthWrite: false, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }));
      const edges = this.opts.blocks[index].shape === 'cube' ? CUBE_EDGES : WEDGE_EDGES;
      // Контур показывает также кубы в глубине корпуса, пробитые ударом.
      const outline = new LineSegments(edges, new LineBasicMaterial({
        color, transparent: true, opacity: HIT_OUTLINE_ALPHA, depthTest: false, depthWrite: false, toneMapped: false,
        side: DoubleSide, forceSinglePass: true,
      }));
      fill.renderOrder = 6;
      outline.renderOrder = 7;
      mesh.add(fill, outline);
      this.hitCells.push({ fill, outline });
    }
  }

  private clearHitPattern() {
    for (const { fill, outline } of this.hitCells) {
      fill.removeFromParent();
      outline.removeFromParent();
      fill.material.dispose();
      outline.material.dispose();
    }
    this.hitCells.length = 0;
  }

  /** Какие кубы целы: разбитые отлетают осколками и остаются полупрозрачным контуром. */
  setLookOf(fn: (index: number) => string) {
    this.meshes.forEach((_, i) => {
      const alive = fn(i) === 'solid';
      if (alive === this.solid[i]) return;
      this.solid[i] = alive;
      this.statusContoursDirty ||= this.statuses.size > 0;
      const shell = this.artifactBlockGlows?.shells.get(i);
      if (shell) shell.visible = alive;
      this.applyLook(i);
      if (!alive && !this.crumbled) this.breakFx(i);
      if (!alive) this.clearStatus(i);
    });
    return this;
  }

  redraw() {
    return this;
  }

  private applyLook(index: number) {
    const mesh = this.meshes[index];
    const alive = this.solid[index];
    mesh.material.transparent = !alive;
    mesh.material.opacity = alive ? 1 : 0.1;
    mesh.material.depthWrite = alive;
    mesh.material.needsUpdate = true;
    mesh.castShadow = alive;
    mesh.renderOrder = alive ? 0 : 2;
    (mesh.children[0] as LineSegments).material = alive ? EDGE_MAT : GHOST_EDGE_MAT;
  }

  private breakFx(index: number) {
    const at = this.blockPoint(index);
    const color = unityColor(this.opts.colorOf(index));
    const dir = this.arena.lastHit?.dir ?? this.forward.negate();
    const weight = this.arena.lastHit?.weight ?? 0.4;
    this.arena.fx.cube(at, color, v1.copy(dir).multiplyScalar(4 + 6 * weight).add(v2.set((Math.random() - 0.5) * 5, 7 + Math.random() * 4, (Math.random() - 0.5) * 7)), 0.85, 1.5);
    this.arena.fx.debris(at, color, 14, { dir, speed: 5 + 4 * weight, size: [0.14, 0.36] });
    this.arena.fx.sparksAt(at, 0xffffff, 8, { speed: 12 });
    this.arena.fx.flash(at, 0xffffff, 2.6, 0.14);
    this.arena.shake(0.18 + 0.12 * weight, dir);
  }

  /** Удар пришёл в этого бойца: искры, вспышка, тряска, стоп-кадр, отдача. */
  struck(block: number, outcome: 'hit' | 'evade' | 'shield', crit: boolean) {
    const hit = this.arena.lastHit;
    const dir = hit?.dir.clone() ?? this.forward.negate();
    const weight = (hit?.weight ?? 0.4) * (crit ? 1.35 : 1);
    const at = this.blockPoint(block).addScaledVector(dir, -0.5);
    const fx = this.arena.fx;
    const back = dir.clone().negate();
    if (outcome === 'evade') {
      fx.sparksAt(at, 0xffffff, 6, { dir, speed: 20, cone: 0.15, life: [0.1, 0.2] });
      return;
    }
    this.arena.panToHit(this.home, outcome === 'shield' ? 0.55 : 0.72 + 0.28 * Math.min(1, weight));
    if (outcome === 'shield') {
      const centre = v1.copy(this.root.position).setY(1.4);
      fx.ring(centre, 0x7fb8ff, 2.5, this.halfLength + 2.5, 0.35, new Vector3(0, 0.3, 1), 0.7);
      fx.ring(at, 0x9fd0ff, 0.3, 2.4, 0.25, back);
      fx.flash(at, 0x7fb8ff, 4, 0.2, 40);
      fx.sparksAt(at, 0x9fd0ff, 16, { dir: back, speed: 14, cone: 0.9 });
      this.arena.shake(0.2, dir);
      this.arena.hitStop(30);
      return;
    }
    const tint = crit ? 0xffd24a : 0xfff4dc;
    fx.flash(at, tint, 2.4 + 3.2 * weight, 0.16, 40 + 110 * weight);
    fx.ring(at, tint, 0.25, 1.5 + 2.4 * weight, 0.2 + 0.1 * weight, back);
    const count = Math.round(10 + 24 * weight);
    switch (hit?.impact ?? 'cut') {
      case 'cut':
        fx.sparksAt(at, 0xffe9b0, count, { dir: v2.copy(back).multiplyScalar(0.6).add(v3.set(0, 0.7, 0)), speed: 20, cone: 0.7 });
        break;
      case 'pierce':
        fx.sparksAt(at, 0xffe9b0, Math.round(count * 0.6), { dir: back, speed: 24, cone: 0.25, len: 1.5 });
        fx.sparksAt(at, 0xffffff, Math.round(count * 0.5), { dir, speed: 16, cone: 0.35 });
        break;
      case 'crush': {
        const ground = v2.copy(at).setY(0.06);
        fx.sparksAt(at, 0xffd9a0, count, { speed: 18, cone: 1 });
        fx.ring(ground, 0xffffff, 0.6, 4 + 3 * weight, 0.45, undefined, 0.28);
        fx.ring(ground, 0xffd9a0, 0.3, 2.4 + 2 * weight, 0.3, undefined, 0.4);
        fx.debris(ground, 0x55565c, Math.round(14 * weight), { speed: 6, size: [0.1, 0.26], up: 5, life: [0.5, 0.9] });
        fx.dust(ground, Math.round(8 + 8 * weight), { speed: 5 + 3 * weight, size: 1.3 });
        break;
      }
      case 'punch':
        fx.sparksAt(at, 0xffffff, Math.round(count * 0.6), { dir: back, speed: 14, cone: 0.9 });
        break;
    }
    if (hit?.tint !== undefined) {
      // стихия камня: свои искры и кольцо поверх обычных
      if (hit.tint === EFFECT_TINT.poison) fx.poisonMotes(at, 10);
      else fx.sparksAt(at, hit.tint, 18, { speed: 15, cone: 1, life: [0.3, 0.7], grav: hit.tint === EFFECT_TINT.burn ? -0.2 : 0.3 });
      fx.ring(at, hit.tint, 0.3, 2.6, 0.3, back, 0.8);
      fx.flash(at, hit.tint, 3.2, 0.22);
    }
    if (crit) {
      fx.sparksAt(at, 0xffd24a, 26, { speed: 26, cone: 1, life: [0.25, 0.6] });
      fx.ring(at, 0xffd24a, 0.4, 4.5, 0.35, back, 0.9);
      this.arena.punchZoom(1);
    }
    this.arena.shake(0.22 + 0.6 * weight, dir);
    this.arena.hitStop(28 + 70 * weight);
    this.knockVel.addScaledVector(dir, 6 + 18 * weight);
    if (weight >= 0.4) fx.dust(this.footPoint(-0.2), Math.round(3 + 5 * weight), { dir, speed: 2 + 3 * weight });
    this.tiltVel += (40 + 110 * weight) * DEG;
  }

  /** Куб получил урон: мелкие осколки его цвета или вспышка стихии. */
  damaged(block: number, source: string, spread: boolean) {
    const at = this.blockPoint(block);
    const color = unityColor(this.opts.colorOf(block));
    const fx = this.arena.fx;
    if (source === 'burn') {
      this.updateStatusContours();
      const compact = this.statusContours.get(`burn:${block}`)?.band.compact;
      this.flashBlock(block, 0xff8a2a, compact ? 160 : 260);
      fx.sparksAt(at, 0xff8a1f, compact ? 4 : 12, {
        dir: UP, speed: compact ? 4.5 : 7, cone: 0.6, grav: -0.25, life: compact ? [0.28, 0.56] : [0.35, 0.8],
      });
      fx.flash(at, 0xff7a1a, compact ? 1.25 : 2.2, 0.25);
    } else if (source === 'poison') {
      this.flashBlock(block, 0x8af06a, 260);
      fx.poisonMotes(at, 9);
    } else if (source === 'reflect') {
      this.flashBlock(block, ARTIFACT_GLOW.reflect, 230);
      fx.sparksAt(at, ARTIFACT_GLOW.reflect, 13, { speed: 9, grav: -0.2, life: [0.2, 0.5] });
    } else {
      const dir = this.arena.lastHit?.dir;
      fx.debris(at, color, spread ? 4 : 8, { dir: dir?.clone().multiplyScalar(-0.35), speed: spread ? 4 : 6, size: [0.08, 0.2], life: [0.5, 0.9] });
    }
  }

  /** Эффект на кубе появился / прошёл (block null — на всём бойце: щит). */
  setEffect(block: number | null, effect: EffectId, on: boolean) {
    if (block === null) {
      if (effect === 'shield') this.setShield(on);
      return;
    }
    const mesh = this.meshes[block];
    if (!mesh) return;
    let status = this.statuses.get(block);
    if (on) {
      if (!this.solid[block] || status?.effects.has(effect)) return;
      if (!status) this.statuses.set(block, (status = { effects: new Set(), nextDrip: 0, dripEdge: block }));
      status.effects.add(effect);
      this.statusContoursDirty = true;
      if (effect === 'freeze') status.ice = this.arena.fx.elemental.ice(mesh, block);
      if (effect === 'poison') status.nextDrip = this.arena.now + 60 + (block * 139) % 460;
      const at = this.blockPoint(block);
      this.arena.fx.flash(at, EFFECT_TINT[effect], 2.6, 0.25);
      this.arena.fx.ring(at, EFFECT_TINT[effect], 0.3, 1.6, 0.3, new Vector3(0, 1, 0.4), 0.7);
    } else if (status?.effects.delete(effect)) {
      this.statusContoursDirty = true;
      if (effect === 'freeze') {
        status.ice?.removeFromParent();
        status.ice?.dispose();
        status.ice = undefined;
      }
      if (!status.effects.size) this.clearStatus(block);
    }
  }

  private clearStatus(block: number) {
    const status = this.statuses.get(block);
    if (!status) return;
    status.ice?.removeFromParent();
    status.ice?.dispose();
    this.statuses.delete(block);
    this.statusContoursDirty = true;
    const material = this.meshes[block].material;
    material.color.copy(this.baseColors[block]);
    if (!this.flashes.has(block)) material.emissiveIntensity = 0;
  }

  private updateStatusContours() {
    if (!this.statusContoursDirty) return;
    this.statusContoursDirty = false;
    const previous = this.statusContours;
    this.statusContours = new Map();
    for (const group of statusElementBands(this.opts.blocks, (index) => this.statuses.get(index)?.effects)) {
      const { band, indices } = group;
      const key = `${band.effect}:${indices.join(',')}`;
      const existing = previous.get(key);
      previous.delete(key);
      if (existing) {
        this.statusContours.set(key, existing);
        continue;
      }
      const mesh = this.arena.fx.elemental.contour(band, indices[0] * 0.83);
      this.unity.add(mesh);
      // Контур добавляется после общего обновления матриц бойца.
      mesh.updateMatrixWorld();
      this.statusContours.set(key, { ...group, mesh });
    }
    for (const { mesh } of previous.values()) disposeElementContour(mesh);
  }

  private clearStatusContours() {
    for (const { mesh } of this.statusContours.values()) disposeElementContour(mesh);
    this.statusContours.clear();
  }

  private setShield(on: boolean) {
    if (on && !this.shield) {
      const radius = Math.max(this.halfLength, this.halfWidth) + 1.6;
      this.shield = new Mesh(new SphereGeometry(radius, 28, 18), new MeshBasicMaterial({ color: EFFECT_TINT.shield, transparent: true, opacity: 0.16, depthWrite: false, side: BackSide }));
      this.shield.position.y = 1;
      this.shield.scale.y = 0.6;
      this.body.add(this.shield);
      this.arena.fx.ring(v1.copy(this.root.position).setY(0.06), EFFECT_TINT.shield, 1, radius + 1, 0.4, undefined, 0.6);
    } else if (!on && this.shield) {
      this.body.remove(this.shield);
      this.shield.geometry.dispose();
      this.shield.material.dispose();
      this.shield = undefined;
    }
  }

  /** Пульсация усиленного оружия и частицы оружия с камнем. */
  private updateWeaponGlow(dt: number) {
    this.glowClock += dt;
    const emit = this.glowClock >= 0.07 && !this.crumbled;
    if (emit) this.glowClock = 0;
    const pulse = 0.5 + 0.5 * Math.sin(this.arena.now / 170);
    for (const rig of this.rigs.values()) {
      if (rig.slot.type !== 'Hand' || !rig.holder.visible) continue;
      if (this.weaponBoosted) {
        for (const mesh of rig.blocks) mesh.material.emissiveIntensity = 0.65 + 0.4 * pulse;
      } else if (rig.tint !== undefined) {
        for (const mesh of rig.glowBlocks) mesh.material.emissiveIntensity = 0.35 + 0.3 * pulse;
      }
      if (emit) rig.effects?.emit(this.arena.now);
    }
  }

  /** Кадр эффектов на кубах: свечение и частицы стихии. */
  private updateStatuses(dt: number) {
    if (this.shield) this.shield.material.opacity = 0.13 + 0.06 * Math.sin(this.arena.now / 260);
    if (this.crumbled) return;
    this.updateStatusContours();
    if (!this.statuses.size) return;
    this.statusClock += dt;
    const emit = this.statusClock >= 0.09;
    if (emit) this.statusClock = 0;
    const pulse = 0.5 + 0.5 * Math.sin(this.arena.now / 140);
    for (const [index, status] of this.statuses) {
      const mesh = this.meshes[index];
      const frozen = status.effects.has('freeze'), poisoned = status.effects.has('poison');
      mesh.material.color.copy(this.baseColors[index]);
      if (frozen) mesh.material.color.lerp(ICE, 0.7);
      if (!this.flashes.has(index)) {
        mesh.material.emissive.set(poisoned ? EFFECT_TINT.poison : EFFECT_TINT.freeze);
        mesh.material.emissiveIntensity = poisoned ? 0.25 + 0.2 * pulse : frozen ? 0.18 : 0;
      }
      if (poisoned && this.arena.now >= status.nextDrip) {
        const at = v1.setFromMatrixPosition(mesh.matrixWorld);
        emitPoisonDrip(this.arena.fx, at, status, this.opts.blocks[index].scale ?? 1, this.arena.now);
      }
    }
    if (emit) for (const { band, indices } of this.statusContours.values()) {
      const index = indices[Math.floor(Math.random() * indices.length)];
      emitElementMotes(this.arena.fx, this.meshes[index], band.effect, band.compact ? 'block' : 'group');
    }
  }

  /** Поражение: модель рассыпается на кубы. Возвращает длительность, мс. */
  playCrumble(dur = 1400): number {
    if (this.crumbled) return dur;
    this.crumbled = true;
    this.clearHitPattern();
    this.clearStatusContours();
    this.contactShadow.visible = false;
    this.root.updateMatrixWorld(true);
    const centre = v3.copy(this.root.position).setY(0.5);
    const life = (dur / 1000) * 1.25;
    const scatter = (mesh: BlockMesh, size: number) => {
      const at = new Vector3().setFromMatrixPosition(mesh.matrixWorld);
      const out = at.clone().sub(centre).setY(0).normalize().multiplyScalar(2 + Math.random() * 5);
      out.y = 5 + Math.random() * 8;
      out.addScaledVector(this.forward, -3);
      this.arena.fx.cube(at, mesh.material.color.getHex(), out, size, life * (0.7 + Math.random() * 0.5));
      mesh.visible = false;
    };
    this.meshes.forEach((mesh, i) => this.solid[i] && scatter(mesh, 0.92));
    this.meshes.forEach((mesh) => (mesh.visible = false));
    for (const rig of this.rigs.values()) {
      for (const mesh of rig.blocks) scatter(mesh, 0.6);
      rig.holder.visible = false;
    }
    this.arena.fx.ring(v1.copy(centre).setY(0.06), 0xffffff, 1, this.halfLength + 4, 0.6, undefined, 0.3);
    this.arena.fx.flash(v1.copy(centre).setY(1.5), 0xffffff, 9, 0.3, 80);
    this.arena.fx.dust(centre.clone().setY(0.05), 22, { speed: 6, size: 1.6, spread: 1.2 });
    this.arena.shake(0.7, this.forward.negate());
    return dur;
  }

  // ───────────── кадр ─────────────

  private idlePose(slot: number, rig: SlotRig) {
    const elapsed = this.arena.now - this.t0;
    if (rig.slot.type === 'Artifact') {
      // Слоты развёрнуты к сопернику, а лицевая сторона артефакта — к камере.
      restQ.setFromAxisAngle(UP, -this.facing * 62 * DEG);
      restP.set(...idleItemPose(true, slot, elapsed).pos);
      return;
    }
    const phase = ((((elapsed / IDLE_PERIOD_MS + slot * 0.21) % 1) + 1) % 1);
    const pose = samplePose(IDLE_KEYS, phase);
    restQ.setFromRotationMatrix(setFromMat3(tmpM, eulerMatrix(pose.rot), 1, [0, 0, 0]));
    restP.set(...pose.pos);
  }

  private setBodyPose(x: number, z: number, lift: number, yaw: number, pitch: number) {
    const sin = Math.sin(pitch), cos = Math.cos(pitch);
    let bottom = Infinity;
    // Разрушение кубов меняет их вид, а опора корпуса остаётся по форме чертежа.
    for (const profile of this.profiles) {
      for (let j = 0; j < profile.length; j += 2) {
        bottom = Math.min(bottom, profile[j] * cos - profile[j + 1] * sin);
      }
    }
    // Наклон разворачивает тело вокруг нижней точки, а подъём из клипа отрывает её от пола.
    this.body.rotation.set(pitch, yaw, 0);
    this.body.position.set(x, Math.max(0, lift) - (bottom === Infinity ? 0 : bottom), z);
  }

  update(dt: number) {
    const now = this.arena.now;
    // действия: момент попадания, упреждающий уворот цели, завершение
    for (const a of [...this.actions.values()]) {
      const u = (now - a.start) / a.dur;
      if (a.kind === 'attack' && a.clip) {
        if (!a.evadeSent && a.ctx?.outcome === 'evade' && u >= a.clip.hit - 0.09) {
          a.evadeSent = true;
          a.ctx.target?.playEvade(a.dur * 0.6);
        }
        if (a.hit && u >= a.clip.hit) {
          const hit = a.hit;
          a.hit = undefined;
          this.arena.lastHit = { dir: this.forward, weight: a.clip.weight, impact: a.clip.impact, tint: gemTint(a.ctx?.effects) };
          // тяжёлый удар — боец впечатывается в землю
          if (a.clip.weight >= 0.5) this.arena.fx.dust(this.footPoint(0.7), Math.round(4 + 8 * a.clip.weight), { speed: 2.5 + 3 * a.clip.weight, size: 0.8 + 0.5 * a.clip.weight });
          hit();
        }
      }
      const returnMs = a.kind === 'artifact' && !this.activeArtifacts.has(a.slot) ? ARTIFACT_RETURN_MS : 0;
      if (now >= a.start + a.dur + returnMs && this.actions.get(a.slot) === a) this.actions.delete(a.slot);
    }

    // Тело ведёт самый дальний рывок и самый высокий подъём из текущих клипов.
    let lead: Action | undefined;
    let leadAdv = 0, hop = 0, yaw = 0, pitch = 0;
    for (const a of this.actions.values()) {
      if (a.kind !== 'attack' || !a.clip) continue;
      const u = (now - a.start) / a.dur;
      const adv = this.advOf(a, u);
      const pose = sampleBody(a.clip, u, bodyPose);
      const sign = this.rigs.get(a.slot)?.slot.isLeftHand ?? this.opts.slots[a.slot]?.isLeftHand ? -1 : 1;
      hop = Math.max(hop, pose.hop);
      yaw += pose.yaw * sign;
      pitch += pose.pitch;
      if (!lead || adv >= leadAdv) {
        lead = a;
        leadAdv = adv;
      }
    }
    const target = lead ? v1.copy(lead.reach).multiplyScalar(leadAdv) : v1.set(0, 0, 0);
    this.bodyOffset.lerp(target, 1 - Math.exp(-26 * dt));

    // уворот
    let retreat = 0, lean = 0, evadeHop = 0, landed = false;
    if (this.evade) {
      const u = (now - this.evade.start) / this.evade.dur;
      if (u >= 1) this.evade = undefined;
      else {
        // быстро назад (первая четверть), пауза и плавный возврат
        const back = u < 0.22 ? 1 - (1 - u / 0.22) ** 3 : u < 0.5 ? 1 : 1 - ((u - 0.5) / 0.5) ** 2 * (3 - 2 * ((u - 0.5) / 0.5));
        retreat = 3.4 * back;
        const air = Math.min(1, u / 0.3);
        evadeHop = 0.9 * Math.sin(Math.PI * air);
        lean = -10 * DEG * Math.sin(Math.PI * air);
        if (!this.evade.landed && air >= 1) {
          this.evade.landed = true;
          landed = true;
        }
      }
    }

    // отдача от удара: пружина по положению и по наклону
    this.knockVel.addScaledVector(this.knock, -170 * dt).multiplyScalar(Math.max(0, 1 - 15 * dt));
    this.knock.addScaledVector(this.knockVel, dt);
    this.tiltVel += -150 * this.tilt * dt;
    this.tiltVel *= Math.max(0, 1 - 11 * dt);
    this.tilt += this.tiltVel * dt;

    this.root.position.copy(this.home).add(this.knock);
    const lift = Math.max(hop, evadeHop);
    this.setBodyPose(this.bodyOffset.x, this.bodyOffset.z + retreat, lift, -yaw * YAW_SCALE * DEG, -pitch * 0.6 * DEG + this.tilt * 0.35 - lean);
    this.contactShadow.position.x = this.body.position.x;
    this.contactShadow.position.z = this.body.position.z;
    this.contactShadow.material.opacity = 0.58 / (1 + 1.5 * lift);
    if (landed) this.arena.fx.dust(this.footPoint(0), 8, { speed: 3, size: 1.1 });

    // оружие и артефакты
    for (const [k, rig] of this.rigs) {
      this.idlePose(k, rig);
      const a = this.actions.get(k);
      const base = rig.slot.scale ?? SLOT_SCALE;
      let scale = 1, lift = 0;
      if (a?.kind === 'attack' && a.clip) {
        const u = (now - a.start) / a.dur;
        sampleWeapon(a.clip, u, restQ, restP, tmpQ, tmpP);
        // поправка высоты — чтобы остриё пришло в куб-цель; действует, пока боец у цели
        tmpP.y += a.aimY * Math.max(0, Math.min(1, sampleBody(a.clip, u, bodyPose).adv));
        rig.pose.quaternion.copy(tmpQ);
        rig.pose.position.copy(tmpP);
      } else {
        rig.pose.quaternion.copy(restQ);
        rig.pose.position.copy(restP);
        if (rig.slot.type === 'Artifact') {
          const active = this.activeArtifacts.get(k);
          const motion = sampleArtifactMotion(now, restP.y * base, active, a?.kind === 'artifact' ? a : undefined);
          const { bump } = motion;
          scale = motion.scale;
          lift = motion.lift;
          rig.pose.position.y = 0;
          rig.pose.quaternion.multiply(tmpQ.setFromAxisAngle(UP, motion.yaw * DEG));
          for (const mesh of rig.glowBlocks) {
            mesh.material.emissive.set(active ? ARTIFACT_GLOW[active.kind] : a?.color ?? 0x000000);
            mesh.material.emissiveIntensity = active ? 0.5 + 0.16 * Math.sin(now / 145 + k) + 0.35 * bump : 0.8 * bump;
          }
        }
      }
      rig.holder.scale.set((rig.slot.isLeftHand ? -base : base) * scale, base * scale, base * scale);
      rig.holder.position.set(rig.slot.pos[0], rig.slot.pos[1] + lift, rig.slot.pos[2]);
    }

    // вспышки кубов
    for (const [i, f] of this.flashes) {
      f.left -= dt * 1000;
      const mesh = this.meshes[i];
      if (f.left <= 0) {
        mesh.material.emissiveIntensity = 0;
        mesh.material.emissive.set(0x000000);
        this.flashes.delete(i);
      } else mesh.material.emissiveIntensity = 0.9 * (f.left / f.total);
    }

    if (this.hitCells.length) {
      const progress = (now - this.hitPatternStart) / this.hitPatternDuration;
      if (progress >= 1) this.clearHitPattern();
      else {
        const alpha = Math.min(1, (1 - progress) * 2);
        for (const { fill, outline } of this.hitCells) {
          fill.material.opacity = HIT_FILL_ALPHA * alpha;
          outline.material.opacity = HIT_OUTLINE_ALPHA * alpha;
        }
      }
    }

    this.root.updateMatrixWorld(true);
    this.updateStatuses(dt);
    for (const material of this.artifactBlockGlows?.materials.values() ?? []) material.uniforms.time.value = now / 1000;

    // шлейфы
    this.updateWeaponGlow(dt);
    for (const [k, rig] of this.rigs) {
      if (!rig.trail) continue;
      const a = this.actions.get(k);
      if (a?.kind === 'attack' && a.clip) {
        const u = (now - a.start) / a.dur;
        if (u >= a.clip.trail[0] && u <= a.clip.trail[1]) rig.trail.push(rig.pose.localToWorld(v1.copy(rig.tip)), rig.pose.localToWorld(v2.copy(rig.base)));
      }
      rig.trail.update(dt);
    }
  }

  dispose() {
    this.clearHitPattern();
    this.clearStatusContours();
    for (const block of this.statuses.keys()) this.clearStatus(block);
    this.contactShadow.geometry.dispose();
    this.contactShadow.material.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
    for (const shell of this.artifactBlockGlows?.shells.values() ?? []) shell.geometry.dispose();
    for (const material of this.artifactBlockGlows?.materials.values() ?? []) material.dispose();
    for (const rig of this.rigs.values()) {
      rig.trail?.dispose();
      for (const mesh of rig.blocks) mesh.material.dispose();
      rig.effects?.dispose();
    }
  }
}
