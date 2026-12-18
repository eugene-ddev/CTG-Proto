import { describe, expect, it } from 'vitest';
import type { BlockGeometry, Vec3 } from '../../data/types';
import { eulerMatrix, mmul, prepareModel, rx, ry } from '../../render/iso';
import { adjacentPart, decodeModelDraft, modelInputNumber, rotateModelPart, type ModelSlot } from '../modelDraft';

const cube: BlockGeometry = { shape: 'cube', pos: [1, 2, 3], rot: [0, 0, 0] };

describe('редактор модели', () => {
  it('читает черновики без точек и сохраняет координаты, зеркальность и масштаб', () => {
    const slots: ModelSlot[] = [
      { type: 'Hand', pos: [-2.5, 0, 1.75], isLeftHand: true, scale: 0.65 },
      { type: 'Artifact', pos: [0, 4.5, -1.25], isLeftHand: false, scale: 1.1 },
    ];
    expect(decodeModelDraft(JSON.stringify([cube]))).toEqual({ blocks: [cube] });
    expect(decodeModelDraft(JSON.stringify({ blocks: [cube], slots }))).toEqual({ blocks: [cube], slots });
    expect(decodeModelDraft(JSON.stringify({ blocks: [cube], slots: [] }))).toEqual({ blocks: [cube], slots: [] });
    expect(decodeModelDraft(JSON.stringify({ blocks: [cube], slots: [{ ...slots[0], scale: 0 }] }))?.slots).toBeUndefined();
  });

  it('принимает ручные координаты с точкой или запятой и знаком', () => {
    expect([' -2,75 ', '+.5', '0', '1.25'].map(modelInputNumber)).toEqual([-2.75, 0.5, 0, 1.25]);
    expect(['', '-', '1..2', 'Infinity', '0x10'].map(modelInputNumber)).toEqual(Array(5).fill(undefined));
  });

  it('ставит сегмент целой гранью к исходной детали с любой стороны', () => {
    const directions: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const axis of directions) {
      const part = adjacentPart([cube], 0, axis, 'triangle')!;
      expect(part.pos).toEqual(cube.pos.map((v, i) => v + axis[i]));
      expect(prepareModel([part])[0].normals.some((n, i) => (i === 2 || i === 3)
        && n.every((v, j) => Math.abs(v + axis[j]) < 1e-6))).toBe(true);
    }
  });

  it('отклоняет наклонную грань и занятую клетку', () => {
    const side: Vec3 = [1, 0, 0];
    const placed = adjacentPart([cube], 0, side, 'cube')!;
    expect(placed).toEqual({ ...cube, pos: [2, 2, 3] });
    expect(adjacentPart([cube, placed], 0, side, 'triangle')).toBeUndefined();
    expect(adjacentPart([cube], 0, [0, Math.SQRT1_2, Math.SQRT1_2], 'cube')).toBeUndefined();
  });

  it('композирует четверть-обороты в системе координат модели', () => {
    const segment: BlockGeometry = { ...cube, shape: 'triangle', rot: [90, 90, 0] };
    const turned = rotateModelPart(rotateModelPart(segment, 0), 1);
    const expected = mmul(ry(90), mmul(rx(90), eulerMatrix(segment.rot)));
    eulerMatrix(turned.rot).forEach((row, i) => row.forEach((value, j) => expect(value).toBeCloseTo(expected[i][j])));
    expect(turned.pos).toEqual(segment.pos);
    expect(turned.rot.every((angle) => angle % 90 === 0)).toBe(true);
  });

  it('учитывает кватернион исходного сегмента', () => {
    const segment: BlockGeometry = { ...cube, shape: 'triangle', quat: [0, Math.SQRT1_2, 0, Math.SQRT1_2] };
    const turned = rotateModelPart(segment, 1);
    expect(turned.quat).toBeUndefined();
    expect(turned.rot).toEqual([0, 180, 0]);
    expect(segment.quat).toBeDefined();
  });
});
