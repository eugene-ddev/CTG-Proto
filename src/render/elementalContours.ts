import type { BlockGeometry, EffectId, Vec3 } from '../data/types';
import { adjacency } from '../core/build';
import { bounds, prepareModel } from './iso';
import { isWeaponSteel } from './weaponElements';

const CLOUD_EFFECTS = ['freeze', 'poison', 'burn'] as const;
export type CloudEffect = typeof CLOUD_EFFECTS[number];
export const CONTOUR_STEPS = 40;
export const FIRE_CONTOUR_STEPS = 80;
export const SINGLE_BURN_OPACITY = 0.68;
export const FIRE_HAZE_COLORS = { red: 0xe33b12, orange: 0xff7c18, hot: 0xffdb4d } as const;
const RIM_DRIFT: Record<CloudEffect, number> = { freeze: 1.6, poison: 2.5, burn: 3.2 };

export interface ElementBand {
  effect: CloudEffect;
  vertices: Vec3[];
  centre: Vec3;
  compact: boolean;
}

type Prepared = ReturnType<typeof prepareModel>;

function elementBand(group: Prepared, effect: CloudEffect, compact = false): ElementBand {
  return { effect, vertices: group.flatMap(({ verts }) => verts), centre: bounds(group).center, compact };
}

/** У разнесённых по древку стальных частей отдельные контуры. */
export function weaponElementBands(blocks: readonly BlockGeometry[], effects: readonly EffectId[]): ElementBand[] {
  const clouds = CLOUD_EFFECTS.filter((effect) => effects.includes(effect));
  if (!clouds.length) return [];
  const sections = prepareModel(blocks.filter(isWeaponSteel)).map((block) => ({ block, ...bounds([block]) }))
    .sort((a, b) => a.min[1] - b.min[1]);
  const groups: Prepared[] = [];
  let end = -Infinity;
  for (const { block, min, max } of sections) {
    if (min[1] > end + 0.30) groups.push([]);
    groups[groups.length - 1].push(block);
    end = Math.max(end, max[1]);
  }
  return clouds.flatMap((effect) => groups.map((group) => elementBand(group, effect)));
}

export interface StatusBand {
  band: ElementBand;
  indices: number[];
}

/** Собираем компоненты по соседям с тем же эффектом, отдельно для каждой стихии. */
export function statusElementBands(blocks: BlockGeometry[], effectsOf: (index: number) => ReadonlySet<EffectId> | undefined): StatusBand[] {
  const neighbours = adjacency(blocks);
  return CLOUD_EFFECTS.flatMap((effect) => {
    const remaining = new Set(blocks.flatMap((_, i) => effectsOf(i)?.has(effect) ? [i] : []));
    const groups: StatusBand[] = [];
    for (const first of remaining) {
      remaining.delete(first);
      const indices = [first];
      for (const index of indices) {
        for (const next of neighbours[index]) {
          if (remaining.delete(next)) indices.push(next);
        }
      }
      const compact = effect === 'burn' && indices.length === 1;
      groups.push({ indices, band: elementBand(prepareModel(indices.map((i) => blocks[i])), effect, compact) });
    }
    return groups;
  });
}

interface Point { x: number; y: number }

function hull(points: Point[]): Point[] {
  const sorted = points.sort((a, b) => a.y - b.y || a.x - b.x);
  const half = (order: Point[]) => {
    const edge: Point[] = [];
    for (const p of order) {
      while (edge.length >= 2) {
        const [a, b] = [edge[edge.length - 2], edge[edge.length - 1]];
        if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break;
        edge.pop();
      }
      edge.push(p);
    }
    edge.pop();
    return edge;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

function cloudRim(y: number, time: number, seed: number, effect: CloudEffect) {
  const drift = time * RIM_DRIFT[effect];
  return 0.44 + 0.13 * Math.sin(y * 4.1 - drift + seed)
    + 0.07 * Math.sin(y * 7.6 - drift * 1.36 + seed * 2.7);
}

/** Пары краёв от основания к кончику в спроецированных единицах блока. */
export function elementOutline(out: Float32Array, points: readonly Point[], axis: Point, effect: CloudEffect, time: number, seed: number, compact = false) {
  const length = Math.hypot(axis.x, axis.y);
  const dx = length > 0.06 ? axis.x / length : 0;
  const dy = length > 0.06 ? axis.y / length : -1;
  const edge = hull(points.map(({ x, y }) => ({ x: -dy * x + dx * y, y: dx * x + dy * y })));
  const bottom = edge[0].y;
  const top = edge.reduce((end, p) => Math.max(end, p.y), bottom);
  const span = top - bottom;
  const inset = Math.min(0.13, span * 0.22);
  const margin = compact ? 0.53 : 1;
  const root = bottom - 0.38 * margin;
  const extension = (0.47 + 0.06 * Math.sin(time * 2.4 + seed)) * margin;
  const steps = out.length / 4 - 1;
  for (let i = 0; i <= steps; i++) {
    const y = root + (top + extension - root) * i / steps;
    const cut = Math.max(bottom + inset, Math.min(top - inset, y));
    let left = Infinity, right = -Infinity;
    for (let j = 0; j < edge.length; j++) {
      const a = edge[j], b = edge[(j + 1) % edge.length];
      if (a.y === b.y || cut < Math.min(a.y, b.y) || cut > Math.max(a.y, b.y)) continue;
      const x = a.x + (b.x - a.x) * (cut - a.y) / (b.y - a.y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    const tip = extension > 0 ? Math.max(0, (y - top) / extension) : 0;
    const width = (right - left) * 0.5;
    const centre = (left + right) * 0.5;
    const cap = Math.max(tip, (bottom - y) / (bottom - root), 0);
    const taper = Math.sqrt(Math.max(0, 1 - cap * cap));
    left = centre - (width + cloudRim(y, time, seed, effect) * margin) * taper;
    right = centre + (width + cloudRim(y, time, seed + 1.81, effect) * margin) * taper;
    const row = i * 4;
    out[row] = -dy * left + dx * y;
    out[row + 1] = dx * left + dy * y;
    out[row + 2] = -dy * right + dx * y;
    out[row + 3] = dx * right + dy * y;
  }
}
