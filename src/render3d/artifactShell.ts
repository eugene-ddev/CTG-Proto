import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { adjacency, faceNeighbours } from '../core/build';
import type { BlockGeometry } from '../data/types';

const EPS = 1e-6;
export const ARTIFACT_SHELL_LIFT = 0.035;
const shellBounds = new Box3(
  new Vector3(-0.58, ARTIFACT_SHELL_LIFT - 0.6, -0.58),
  new Vector3(0.58, ARTIFACT_SHELL_LIFT + 0.6, 0.58),
);

type Rect = [left: number, bottom: number, right: number, top: number];

function subtractRect(rect: Rect, cut: Rect): Rect[] {
  const [left, bottom, right, top] = rect;
  const x0 = Math.max(left, cut[0]), y0 = Math.max(bottom, cut[1]);
  const x1 = Math.min(right, cut[2]), y1 = Math.min(top, cut[3]);
  if (x1 - x0 <= EPS || y1 - y0 <= EPS) return [rect];
  const pieces: Rect[] = [[left, bottom, x0, top], [x1, bottom, right, top], [x0, bottom, x1, y0], [x0, y1, x1, top]];
  return pieces.filter(([l, b, r, t]) => r - l > EPS && t - b > EPS);
}

function shellGeometry(index: number, bounds: ReadonlyMap<number, Box3>, transform: Matrix4) {
  const box = bounds.get(index)!;
  const positions: number[] = [];
  const point = new Vector3();
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const positive of [true, false]) {
      const face = (positive ? box.max : box.min).getComponent(axis);
      let rects: Rect[] = [[box.min.getComponent(u), box.min.getComponent(v), box.max.getComponent(u), box.max.getComponent(v)]];
      for (const [otherIndex, other] of bounds) {
        if (otherIndex === index) continue;
        const inner = (positive ? other.min : other.max).getComponent(axis);
        const outer = (positive ? other.max : other.min).getComponent(axis);
        const direction = positive ? 1 : -1;
        const covers = (inner - face) * direction <= EPS && (outer - face) * direction > EPS;
        const coplanar = Math.abs(outer - face) <= EPS && otherIndex < index;
        if (covers || coplanar) {
          const cut: Rect = [other.min.getComponent(u), other.min.getComponent(v), other.max.getComponent(u), other.max.getComponent(v)];
          rects = rects.flatMap((rect) => subtractRect(rect, cut));
        }
        if (!rects.length) break;
      }
      for (const [left, bottom, right, top] of rects) {
        const corners = [[left, bottom], [right, bottom], [right, top], [left, top]];
        for (const corner of positive ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
          const [x, y] = corners[corner];
          point.setComponent(axis, face).setComponent(u, x).setComponent(v, y);
          positions.push(point.x, point.y, point.z);
        }
      }
    }
  }
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry.applyMatrix4(transform.clone().invert());
}

/** Стыки лежат на границах клеток. На углах оставляем только внешние участки оболочек. */
export function artifactShellGeometries(blocks: BlockGeometry[], transforms: ReadonlyMap<number, Matrix4>) {
  const bounds = new Map<number, Box3>();
  const neighbours = adjacency(blocks);
  for (const [index, transform] of transforms) {
    // У деталей бойца повороты кратны 90°, поэтому оболочка остаётся параллельной осям сетки.
    const box = shellBounds.clone().applyMatrix4(transform);
    faceNeighbours(blocks, index, neighbours).forEach((other, face) => {
      if (!transforms.has(other)) return;
      // Направления faceNeighbours идут парами +/− по X, Y, Z.
      const axis = Math.floor(face / 2);
      const seam = (blocks[index].pos[axis] + blocks[other].pos[axis]) / 2;
      (face % 2 === 0 ? box.max : box.min).setComponent(axis, seam);
    });
    bounds.set(index, box);
  }
  return new Map(Array.from(transforms, ([index, transform]) => [index, shellGeometry(index, bounds, transform)]));
}
