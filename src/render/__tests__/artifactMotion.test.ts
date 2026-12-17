import { expect, it } from 'vitest';
import type { BlockGeometry, Vec3 } from '../../data/types';
import { ARTIFACT_RETURN_MS, artifactMount, placeItem, sampleArtifactMotion, type ActiveArtifact } from '../anim';
import { bounds, mul, prepareModel } from '../iso';

it('удерживает низ смещённой модели в слоте при повороте и увеличении', () => {
  const blocks: BlockGeometry[] = [
    { shape: 'triangle', pos: [2, -3, 1], rot: [0, 0, 180], scale: 2 },
    { shape: 'cube', pos: [3, -1, 1], rot: [0, 0, 0] },
  ];
  const slot: Vec3 = [4, 5, 6];
  const { pivot } = artifactMount(blocks)!;
  expect(pivot[1]).toBeCloseTo(-4);
  const placed = placeItem(blocks, slot, false, { rot: [0, 135, 0], pos: [0, 0, 0] },
    { slot: 0.8, model: 0.6 }, { pivot, lift: 0.5, scale: 1.3 });
  const { m, t } = placed[0].xf!;
  const offset = mul(m, pivot);
  expect(offset[0] + t[0]).toBeCloseTo(slot[0]);
  expect(offset[2] + t[2]).toBeCloseTo(slot[2]);
  expect(bounds(prepareModel(placed)).min[1]).toBeCloseTo(slot[1] + 0.5);
});

it('постепенно ускоряет оборот и начинает парение с верхней точки взлёта', () => {
  const activation = { start: 100, dur: 800 };
  const active: ActiveArtifact = { kind: 'reflect', spinStart: 900 };
  const middle = sampleArtifactMotion(500, 0, active, activation);
  expect(middle.scale).toBeCloseTo(1.3);
  expect(sampleArtifactMotion(300, 0, active, activation).yaw).toBe(22.5);
  expect(middle.yaw).toBe(90);
  expect(sampleArtifactMotion(700, 0, active, activation).yaw).toBe(202.5);
  const end = sampleArtifactMotion(899.9, 0, active, activation);
  expect(end.yaw).toBeCloseTo(359.91);
  const start = sampleArtifactMotion(900, 0, active);
  const half = sampleArtifactMotion(1900, 0, active);
  expect(start).toMatchObject({ yaw: 0, scale: 1.3, lift: 1.6 });
  expect(end.lift).toBeGreaterThan(middle.lift);
  expect(end.lift).toBeCloseTo(start.lift);
  expect(half.yaw).toBe(180);
  expect(half.lift).toBeCloseTo(1.25);
  expect(sampleArtifactMotion(2900, 0, active)).toEqual(start);
});

it('возвращает одноразовый артефакт в исходную позу после активации', () => {
  const activation = { start: 100, dur: 123 };
  const end = activation.start + activation.dur;
  expect(sampleArtifactMotion(end, 0.15, undefined, activation)).toMatchObject({ yaw: 0, lift: 1.6, scale: 1.3 });
  const descending = sampleArtifactMotion(end + ARTIFACT_RETURN_MS / 2, 0.15, undefined, activation);
  expect(descending.lift).toBeCloseTo((1.6 + 0.15) / 2);
  expect(sampleArtifactMotion(end + ARTIFACT_RETURN_MS, 0.15, undefined, activation)).toMatchObject({ yaw: 0, lift: 0.15, scale: 1 });
});
