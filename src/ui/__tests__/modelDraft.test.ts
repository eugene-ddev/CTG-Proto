import { describe, expect, it } from 'vitest';
import type { BlockGeometry, Vec3 } from '../../data/types';
import { eulerMatrix, mmul, prepareModel, rx, ry } from '../../render/iso';
import { adjacentPart, rotateModelPart } from '../modelDraft';

const cube: BlockGeometry = { shape: 'cube', pos: [1, 2, 3], rot: [0, 0, 0] };

describe('редактор модели', () => {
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
