import { expect, it } from 'vitest';
import type { BlockGeometry, Vec3 } from '../../data/types';
import { projectPoint } from '../iso';
import { placementImpulseGeometry } from '../placementImpulse';

const cube = (pos: Vec3, scale = 1): BlockGeometry => ({ shape: 'cube', pos, rot: [0, 0, 0], scale });
const UNIT_PX = 36;

function expectProjection(point: { x: number; y: number }, modelPoint: Vec3, yaw: number) {
  const expected = projectPoint(modelPoint, yaw);
  expect(point.x).toBeCloseTo(expected.x * UNIT_PX);
  expect(point.y).toBeCloseTo(expected.y * UNIT_PX);
}

it('показывает один импульс под кубом без установленных соседей', () => {
  const [impulse, extra] = placementImpulseGeometry(cube([2, 1, -3], 0.55), [], UNIT_PX, 180);
  expectProjection(impulse.center, [0, -0.275, 0], 180);
  expect(extra).toBeUndefined();
});

it('показывает боковой импульс в плоскости общей грани', () => {
  const [impulse, extra] = placementImpulseGeometry(cube([2, 1, -3]), [cube([3, 1, -3])], UNIT_PX, 135);
  expectProjection(impulse.center, [0.5, 0, 0], 135);
  expectProjection(impulse.corners[0], [0, -0.5, -0.5], 135);
  expect(extra).toBeUndefined();
});

it('создаёт отдельный импульс для каждого установленного соседа', () => {
  const block = cube([1, 2, 3]);
  const neighbours = [cube([1, 1, 3]), cube([0, 2, 3]), cube([1, 2, 4])];
  const impulses = placementImpulseGeometry(block, neighbours, UNIT_PX, 203);
  expect(impulses).toHaveLength(3);
  expectProjection(impulses[0].center, [0, -0.5, 0], 203);
  expectProjection(impulses[1].center, [-0.5, 0, 0], 203);
  expectProjection(impulses[2].center, [0, 0, 0.5], 203);
});
