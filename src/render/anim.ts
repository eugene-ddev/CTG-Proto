// Анимации слотов снаряжения и тела персонажа — ключи перенесены из клиента
// (Assets/_CTG/Animations/Equipment/*.anim и Character/*.anim, кость Root).
// Время ключей — доля длительности клипа 0..1. Между ключами — плавная интерполяция по компонентам,
// как у эйлеровых кривых Unity.
import type { ArtifactEffect, BlockGeometry, EffectId, Vec3 } from '../data/types';
import { bounds, eulerMatrix, mmul, mul, prepareModel, type Mat3, type PlacedBlock } from './iso';

/** Повороты модели: перёд (+Z) смотрит вправо-вниз / влево-вниз по диагонали — бойцы вполоборота друг к другу. */
export const FACE_RIGHT = 180;
export const FACE_LEFT = 270;

export interface Pose {
  /** Эйлеры Root, градусы (Unity: Z, потом X, потом Y). */
  rot: Vec3;
  /** Смещение Root в пространстве слота. */
  pos: Vec3;
}

type Key = [t: number, rot: Vec3, pos: Vec3];

/** Base/Idle.anim — оружие покачивается в руке, период 1 с. */
export const IDLE_KEYS: Key[] = [
  [0, [21.798, -15.493, 6.653], [0, -0.35, 0]],
  [0.25, [20.732, -7.479, 9.564], [0, -0.06, 0]],
  [0.5, [21.517, -13.066, 7.549], [0, -0.38, 0]],
  [0.75, [20.89, -8.499, 9.202], [0, 0.03, 0]],
  [1, [21.798, -15.493, 6.653], [0, -0.35, 0]],
];
/** В клиенте клип 1 с; в прототипе медленнее — спокойнее смотрится в изометрии. */
export const IDLE_PERIOD_MS = 1600;

const IDLE0 = IDLE_KEYS[0];

/**
 * SwordAttack.anim: замах (0–0.5), удар поперёк перед собой (0.58 — попадание), затем возврат в покой
 * (в клиенте его делает переход аниматора).
 */
const SWING_KEYS: Key[] = [
  [0, IDLE0[1], IDLE0[2]],
  [0.18, [-7.193, 3.151, -36.107], [0, 0, 0]],
  [0.36, [-15.885, 9.767, -37.436], [0, 0, 0]],
  [0.5, [-7.193, 3.151, -36.107], [0, 0, 0]],
  [0.5833, [-0.563, -90.32, -87.544], [-2.76, 0, 3.63]],
  [0.6667, [-15.807, -128.85, -74.897], [-7.93, 0, 2.35]],
  [0.84, [-15.807, -128.85, -74.897], [-7.93, 0, 2.35]],
  [1, IDLE0[1], IDLE0[2]],
];

/** DaggerAttack.anim: подбросить, развернуть остриём вперёд и ткнуть. */
const THRUST_KEYS: Key[] = [
  [0, IDLE0[1], IDLE0[2]],
  [0.1667, [12.118, -16.791, -82.873], [0, 1.78, 0]],
  [0.3333, [12.118, -16.791, -82.873], [0, -0.97, 0]],
  [0.55, [12.118, -16.791, -82.873], [0, -0.86, 0]],
  [0.6167, [-15.639, -119.109, -85.254], [-8.02, 1.03, 1.57]],
  [0.8333, [-15.639, -119.109, -85.254], [-8.02, 1.03, 1.57]],
  [1, IDLE0[1], IDLE0[2]],
];

export type AttackStyle = 'swing' | 'thrust';

export const ATTACK_KEYS: Record<AttackStyle, Key[]> = { swing: SWING_KEYS, thrust: THRUST_KEYS };
/** Момент попадания (событие DispatchAttackHit), доля клипа. */
export const ATTACK_HIT: Record<AttackStyle, number> = { swing: 0.5833, thrust: 0.6167 };

// Пока всё оружие бьёт клипом меча (решение по прототипу); клип кинжала оставлен на будущее.
export const attackStyleOf = (_itemId?: string): AttackStyle => 'swing';

/** CharacterAttack.anim — выпад тела вперёд на 3 к моменту удара. */
export const LUNGE_KEYS: Array<[number, Vec3]> = [
  [0, [0, 0, 0]], [0.5333, [0, 0, 0]], [0.5833, [0, 0, 3]], [0.9167, [0, 0, 3]], [1, [0, 0, 0]],
];
/** CharacterEvade.anim — шаг в сторону. */
export const EVADE_KEYS: Array<[number, Vec3]> = [
  [0, [0, 0, 0]], [0.2, [-2, 0.5, 0]], [1, [0, 0, 0]],
];

const smooth = (u: number) => u * u * (3 - 2 * u);
const lerp3 = (a: Vec3, b: Vec3, u: number): Vec3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

function segment<T>(keys: Array<[number, ...T[]]>, t: number): [number, number, number] {
  const tt = Math.min(1, Math.max(0, t));
  let i = 0;
  while (i < keys.length - 2 && tt > keys[i + 1][0]) i++;
  const span = keys[i + 1][0] - keys[i][0];
  return [i, i + 1, span > 0 ? smooth((tt - keys[i][0]) / span) : 1];
}

export function samplePose(keys: Key[], t: number): Pose {
  const [a, b, u] = segment(keys as Array<[number, Vec3, Vec3]>, t);
  return { rot: lerp3(keys[a][1], keys[b][1], u), pos: lerp3(keys[a][2], keys[b][2], u) };
}

export function sampleOffset(keys: Array<[number, Vec3]>, t: number): Vec3 {
  const [a, b, u] = segment(keys, t);
  return lerp3(keys[a][1], keys[b][1], u);
}

/** Масштаб слота по умолчанию (в чертежах клиента scale 0.8). */
export const SLOT_SCALE = 0.8;

export const ARTIFACT_GLOW: Record<ArtifactEffect['kind'], number> = {
  shield: 0x69d9ff, damageBoost: 0xffbc4b, lifesteal: 0x62f4b4, reflect: 0xb5acff, inflict: 0xffffff,
};

export type ArtifactBlockGlow = 'shield' | 'reflect' | 'both';

export const REFLECTION_SWEEP_MS = 1200;

export const ARTIFACT_BLOCK_GLOW: Record<ArtifactBlockGlow, { edge: number; highlight: number }> = {
  shield: { edge: ARTIFACT_GLOW.shield, highlight: 0xc6f3ff },
  reflect: { edge: ARTIFACT_GLOW.reflect, highlight: 0xe7d5ff },
  both: { edge: ARTIFACT_GLOW.shield, highlight: ARTIFACT_GLOW.reflect },
};

export const EFFECT_TINT: Record<EffectId, number> = { burn: 0xff7a1a, poison: 0x62f03c, freeze: 0x7fd4ff, shield: 0x7fb8ff };

const ARTIFACT_TURN_MS = 2000;
export const ARTIFACT_RETURN_MS = 180;
const ACTIVE_ARTIFACT_SCALE = 1.3;
const ARTIFACT_APEX_LIFT = 1.6;
const ACTIVE_ARTIFACT_MIN_LIFT = 1.25;

export interface ActiveArtifact {
  kind: ArtifactEffect['kind'];
  spinStart: number;
}

const artifactMounts = new WeakMap<BlockGeometry[], { pivot: Vec3; center: Vec3 }>();

export function artifactMount(blocks: BlockGeometry[]) {
  let mount = artifactMounts.get(blocks);
  if (!mount && blocks.length) {
    const { min, center } = bounds(prepareModel(blocks));
    mount = { pivot: [center[0], min[1], center[2]], center };
    artifactMounts.set(blocks, mount);
  }
  return mount;
}

export function sampleArtifactMotion(now: number, idleLift: number, active?: ActiveArtifact, activation?: { start: number; dur: number }) {
  const elapsed = activation ? Math.max(0, now - activation.start) : 0;
  if (activation && elapsed < activation.dur) {
    const u = elapsed / activation.dur;
    const lift = idleLift + (ARTIFACT_APEX_LIFT - idleLift) * smooth(u);
    const growth = smooth(Math.min(1, 2 * u));
    return { yaw: 360 * u * u, lift, scale: 1 + (ACTIVE_ARTIFACT_SCALE - 1) * growth, bump: Math.sin(Math.PI * u) };
  }

  if (active) {
    const turns = (Math.max(0, now - active.spinStart) % ARTIFACT_TURN_MS) / ARTIFACT_TURN_MS;
    const dip = (1 - Math.cos(turns * 2 * Math.PI)) / 2;
    const lift = ARTIFACT_APEX_LIFT - (ARTIFACT_APEX_LIFT - ACTIVE_ARTIFACT_MIN_LIFT) * dip;
    return { yaw: 360 * turns, lift, scale: ACTIVE_ARTIFACT_SCALE, bump: 0 };
  }

  const remaining = activation ? 1 - smooth(Math.min(1, (elapsed - activation.dur) / ARTIFACT_RETURN_MS)) : 0;
  const lift = idleLift + (ARTIFACT_APEX_LIFT - idleLift) * remaining;
  return { yaw: 0, lift, scale: 1 + (ACTIVE_ARTIFACT_SCALE - 1) * remaining, bump: 0 };
}

/** Артефакты стоят ровно (без наклона оружия), только чуть покачиваются вверх-вниз. */
export const artifactPose = (bob: number): Pose => ({ rot: [0, 0, 0], pos: [0, bob, 0] });

export function idleItemPose(artifact: boolean, slot: number, elapsed?: number): Pose {
  const phase = elapsed === undefined ? 0 : (((elapsed / IDLE_PERIOD_MS + slot * 0.21) % 1) + 1) % 1;
  return artifact ? artifactPose(elapsed === undefined ? 0 : 0.15 * (1 + Math.sin(phase * Math.PI * 2))) : samplePose(IDLE_KEYS, phase);
}

/**
 * Блоки предмета в пространстве персонажа: слот (позиция, масштаб из чертежа, зеркало для левой руки)
 * ∘ поза Root ∘ модель предмета (масштаб корня префаба). Pivot задаётся в координатах модели.
 */
export function itemTransform(
  slotPos: Vec3, leftHand: boolean, pose: Pose,
  scales: { slot?: number; model?: number } = {}, extra: { scale?: number; lift?: number; pivot?: Vec3 } = {},
) {
  const k = (scales.slot ?? SLOT_SCALE) * (extra.scale ?? 1);
  const s: Mat3 = [[leftHand ? -k : k, 0, 0], [0, k, 0], [0, 0, k]];
  const mk = scales.model ?? 1;
  const r = eulerMatrix(pose.rot).map((row) => row.map((v) => v * mk)) as Mat3;
  const m = mmul(s, r);
  const off = mul(s, pose.pos);
  const pivot = extra.pivot ? mul(m, extra.pivot) : [0, 0, 0];
  const t: Vec3 = [slotPos[0] + off[0] - pivot[0], slotPos[1] + off[1] + (extra.lift ?? 0) - pivot[1], slotPos[2] + off[2] - pivot[2]];
  return { m, t };
}

export function placeItem(
  blocks: BlockGeometry[], slotPos: Vec3, leftHand: boolean, pose: Pose,
  scales?: { slot?: number; model?: number }, extra?: { scale?: number; lift?: number; pivot?: Vec3 },
): PlacedBlock[] {
  const xf = itemTransform(slotPos, leftHand, pose, scales, extra);
  return blocks.map((b) => ({ ...b, xf }));
}
