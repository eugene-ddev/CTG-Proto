import type { BlockGeometry, BlockShape, CharacterBlueprintSlot, Vec3 } from '../data/types';
import { eulerMatrix, mmul, quatMatrix, rx, ry } from '../render/iso';

const AXES = [0, 1, 2] as const;
export type ModelAxis = (typeof AXES)[number];
const QUARTER_TURNS = [rx(90), ry(90), [[0, -1, 0], [1, 0, 0], [0, 0, 1]] as ReturnType<typeof rx>];
const EPS = 1e-4;

export type ModelSlot = CharacterBlueprintSlot & { type: 'Hand' | 'Artifact' };

export interface ModelDraftData {
  blocks: BlockGeometry[];
  slots?: ModelSlot[];
}

function isVector(value: unknown, length: number): boolean {
  return Array.isArray(value) && value.length === length && value.every(Number.isFinite);
}

function isModelPart(value: unknown): value is BlockGeometry {
  if (!value || typeof value !== 'object') return false;
  const b = value as Partial<BlockGeometry>;
  return (b.shape === 'cube' || b.shape === 'triangle') && isVector(b.pos, 3) && isVector(b.rot, 3)
    && (b.quat === undefined || isVector(b.quat, 4))
    && (b.color === undefined || typeof b.color === 'string')
    && (b.scale === undefined || (Number.isFinite(b.scale) && b.scale > 0))
    && (b.opacity === undefined || (Number.isFinite(b.opacity) && b.opacity >= 0 && b.opacity <= 1));
}

export function isModelSlot(value: unknown): value is ModelSlot {
  if (!value || typeof value !== 'object') return false;
  const slot = value as Partial<ModelSlot>;
  return (slot.type === 'Hand' || slot.type === 'Artifact') && isVector(slot.pos, 3)
    && typeof slot.isLeftHand === 'boolean'
    && (slot.scale === undefined || (Number.isFinite(slot.scale) && slot.scale > 0));
}

export function decodeModelDraft(raw: string): ModelDraftData | undefined {
  const data: unknown = JSON.parse(raw);
  if (Array.isArray(data)) return data.every(isModelPart) ? { blocks: data } : undefined;
  if (!data || typeof data !== 'object') return;
  const { blocks, slots } = data as Partial<ModelDraftData>;
  if (Array.isArray(blocks) && blocks.every(isModelPart)) {
    return { blocks, slots: Array.isArray(slots) && slots.every(isModelSlot) ? slots : undefined };
  }
}

export function modelInputNumber(value: string): number | undefined {
  const normalized = value.trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : undefined;
}

/** У нового сегмента целая грань обращена к детали, от которой ведётся сборка. */
const SEGMENT_ROTATIONS: Record<string, Vec3> = {
  '-1,0,0': [0, -90, 0],
  '1,0,0': [0, 90, 0],
  '0,-1,0': [0, 0, 0],
  '0,1,0': [180, 0, 0],
  '0,0,-1': [0, 180, 0],
  '0,0,1': [0, 0, 0],
};

/** Наклонная грань не задаёт соседнюю клетку. Занятые клетки тоже недоступны. */
export function adjacentPart(blocks: BlockGeometry[], index: number, normal: Vec3, shape: BlockShape): BlockGeometry | undefined {
  const axis = normal.map(Math.round);
  if (axis.reduce((sum, n) => sum + Math.abs(n), 0) !== 1 || normal.some((n, i) => Math.abs(n - axis[i]) > EPS)) return;
  const pos: Vec3 = [
    blocks[index].pos[0] + axis[0],
    blocks[index].pos[1] + axis[1],
    blocks[index].pos[2] + axis[2],
  ];
  if (blocks.some((b) => AXES.every((i) => Math.abs(b.pos[i] - pos[i]) < 1 - EPS))) return;
  const rot = shape === 'triangle' ? SEGMENT_ROTATIONS[axis.join(',')] : [0, 0, 0] as Vec3;
  return { shape, pos, rot };
}

/** Поворот вокруг оси модели. Эйлеры хранятся в порядке ZXY, как в чертежах. */
export function rotateModelPart(block: BlockGeometry, axis: ModelAxis): BlockGeometry {
  const m = mmul(QUARTER_TURNS[axis], block.quat ? quatMatrix(block.quat) : eulerMatrix(block.rot));
  const toDeg = (radians: number) => (Math.round(radians * 180 / Math.PI * 1e6) / 1e6 + 360) % 360;
  const x = Math.asin(Math.max(-1, Math.min(1, -m[1][2])));
  const upright = Math.abs(m[1][2]) < 1 - 1e-10;
  const y = upright ? Math.atan2(m[0][2], m[2][2]) : Math.atan2(-m[2][0], m[0][0]);
  const z = upright ? Math.atan2(m[1][0], m[1][1]) : 0;
  const { quat: _quat, ...geometry } = block;
  return { ...geometry, rot: [x, y, z].map(toDeg) as Vec3 };
}
