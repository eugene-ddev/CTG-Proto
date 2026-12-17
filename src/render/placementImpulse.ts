import type Phaser from 'phaser';
import type { BlockGeometry, Vec3 } from '../data/types';
import { prepareModel, projectPoint } from './iso';

const DURATION_MS = 185;
const FACE_CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
const STROKES = [[3.2, 0xe7b56d, 0.27], [1.35, 0xffdc9e, 0.97]];

interface Point {
  x: number;
  y: number;
}

type Segment = [Point, Point];

function sideOf(a: Point, b: Point, p: Point) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

function silhouette(points: Point[]) {
  const sorted = points.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (ordered: Point[]) => {
    const chain: Point[] = [];
    for (const point of ordered) {
      while (chain.length >= 2 && sideOf(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop();
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Вырезаем часть контура, перекрытую кубом перед плоскостью стыка. */
function visibleSegments(from: Point, to: Point, occluder: Point[]): Segment[] {
  let enter = 0;
  let exit = 1;
  for (let i = 0; i < occluder.length; i++) {
    const a = occluder[i];
    const b = occluder[(i + 1) % occluder.length];
    const start = sideOf(a, b, from);
    const end = sideOf(a, b, to);
    if (start < 0 && end < 0) return [[from, to]];
    if (start < 0) enter = Math.max(enter, start / (start - end));
    else if (end < 0) exit = Math.min(exit, start / (start - end));
    if (enter >= exit) return [[from, to]];
  }
  const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  const visible: Segment[] = [];
  if (enter > 0) visible.push([from, at(enter)]);
  if (exit < 1) visible.push([at(exit), to]);
  return visible;
}

export function placementImpulseGeometry(block: BlockGeometry, neighbours: readonly BlockGeometry[], unitPx: number, yaw: number) {
  const scale = block.scale ?? 1;
  const project = (point: Vec3) => {
    const { x, y } = projectPoint(point, yaw);
    return { x: x * unitPx, y: y * unitPx };
  };
  const contacts = neighbours.length ? neighbours : [undefined];
  return contacts.map((neighbour) => {
    const delta: Vec3 = neighbour
      ? [neighbour.pos[0] - block.pos[0], neighbour.pos[1] - block.pos[1], neighbour.pos[2] - block.pos[2]]
      : [0, -1, 0];
    const axis = delta.findIndex((component) => Math.abs(component) > 0.05);
    const offset: Vec3 = [0, 0, 0];
    offset[axis] = Math.sign(delta[axis]) * scale / 2;
    const center = project(offset);
    const side = Math.min(scale, neighbour?.scale ?? scale);
    const corners = FACE_CORNERS.map(([u, v]) => {
      const point: Vec3 = [0, 0, 0];
      point[(axis + 1) % 3] = u * side;
      point[(axis + 2) % 3] = v * side;
      return project(point);
    });
    const front = neighbour && projectPoint(offset, yaw).depth < 0 ? neighbour : block;
    const cover = prepareModel([front])[0].verts.map(([x, y, z]) =>
      project([x - block.pos[0], y - block.pos[1], z - block.pos[2]]));
    return { center, corners, cover: silhouette(cover) };
  });
}

export function playPlacementImpulse(layer: Phaser.GameObjects.Container, center: Point, block: BlockGeometry,
  neighbours: readonly BlockGeometry[], unitPx: number, yaw: number, strength = 1) {
  const { scene } = layer;
  const contacts = placementImpulseGeometry(block, neighbours, unitPx, yaw);
  const g = scene.add.graphics({ x: center.x, y: center.y });
  layer.add(g);
  const draw = () => {
    g.clear();
    const radius = 1.03 + 1.25 * strength * (1 - g.alpha);
    const segments = contacts.flatMap(({ center, corners, cover }) => {
      const ring = corners.map(({ x, y }) => ({ x: center.x + x * radius, y: center.y + y * radius }));
      return ring.flatMap((from, i) => visibleSegments(from, ring[(i + 1) % ring.length], cover));
    });
    for (const [width, color, alpha] of STROKES) {
      g.lineStyle(width * strength, color, alpha).beginPath();
      for (const [from, to] of segments) g.moveTo(from.x, from.y).lineTo(to.x, to.y);
      g.strokePath();
    }
  };
  draw();
  const tween = scene.tweens.add({
    targets: g, alpha: 0, duration: DURATION_MS,
    onUpdate: draw,
    onComplete: () => g.destroy(),
  });
  g.once('destroy', () => {
    if (tween.isPlaying()) tween.stop();
  });
}

