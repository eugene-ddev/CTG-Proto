import Phaser from 'phaser';
import type { Vec3 } from '../data/types';
import { DEPTH } from './theme';

export function stunOrbitGraphics(scene: Phaser.Scene) {
  return scene.add.graphics().setDepth(DEPTH.ui - 1);
}

const TAU = Math.PI * 2;
const PERIOD_MS = 1950;
const TRAIL_GROWTH_MS = 650;
const TRAIL_ANGLE = TAU * 2 / 3;
const TRAIL_SEGMENTS = 48;
const ORBITS = [
  { radius: 2.1, height: -0.16, sway: 0.17, wavePhase: 0.2 },
  { radius: 2.32, height: -0.08, sway: 0.20, wavePhase: 0.95 },
  { radius: 2.55, height: 0, sway: 0.24, wavePhase: 1.9 },
  { radius: 2.78, height: 0.1, sway: 0.27, wavePhase: 2.8 },
  { radius: 3, height: 0.2, sway: 0.29, wavePhase: 3.7 },
];

export function drawStunOrbit(
  g: Phaser.GameObjects.Graphics,
  project: (point: Vec3) => { x: number; y: number },
  center: Vec3,
  elapsed: number,
) {
  const [cx, cy, cz] = center;
  const origin = project(center);
  const at = (orbit: (typeof ORBITS)[number], angle: number) => project([
    cx + orbit.radius * Math.cos(angle),
    cy + orbit.height + orbit.sway * Math.sin(2 * angle + orbit.wavePhase),
    cz + orbit.radius * Math.sin(angle),
  ]);
  const phase = (elapsed % PERIOD_MS) / PERIOD_MS * TAU;
  const trailGrowth = Math.min(1, elapsed / TRAIL_GROWTH_MS);
  const trailAngle = TRAIL_ANGLE * trailGrowth;
  const segments = Math.ceil(TRAIL_SEGMENTS * trailGrowth);
  const stars = ORBITS.map((orbit, i) => {
    const angle = phase + i * TAU / ORBITS.length;
    const point = at(orbit, angle);
    const front = Math.max(0, Math.min(1, 0.5 + (point.y - origin.y) / 72));
    return { orbit, angle, point, radius: 10 + 5 * front, alpha: 0.68 + 0.32 * front };
  }).sort((a, b) => a.point.y - b.point.y);

  for (const { orbit, angle, point, alpha } of stars) {
    let head = point;
    for (let i = 1; i <= segments; i++) {
      const tail = at(orbit, angle - trailAngle * i / segments);
      const strength = 1 - (i - 0.5) / segments;
      g.lineStyle(0.6 + 3.6 * strength, 0xffffff, 0.85 * alpha * strength).lineBetween(head.x, head.y, tail.x, tail.y);
      head = tail;
    }
  }

  for (const { angle, point: { x, y }, radius, alpha } of stars) {
    const spin = angle * 2 - Math.PI / 2;
    const points = Array.from({ length: 10 }, (_, i) => {
      const a = spin + i * TAU / 10;
      const r = i % 2 ? radius * 0.47 : radius;
      return new Phaser.Math.Vector2(x + Math.cos(a) * r, y + Math.sin(a) * r);
    });
    g.fillStyle(0xffbd42, 0.15 * alpha).fillCircle(x, y, radius * 1.45);
    g.fillStyle(0xffd15c, alpha).fillPoints(points, true);
    g.lineStyle(1.9, 0x754012, alpha).strokePoints(points, true);
    g.fillStyle(0xfff3bf, 0.85 * alpha).fillCircle(x, y - 1.5, radius * 0.23);
  }
}
