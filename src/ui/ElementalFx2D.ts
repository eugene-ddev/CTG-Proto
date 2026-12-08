import type Phaser from 'phaser';
import { EFFECT_TINT } from '../render/anim';
import { iceShards } from '../render/iceShards';
import { FIRE_MOTE_COLORS, FIRE_SMOKE_COLOR, SINGLE_BURN_PARTICLE_SCALE, weaponFireParticleScale, type FireSource } from '../render/weaponElements';
import { FIRE_HAZE_COLORS, SINGLE_BURN_OPACITY, type CloudEffect } from '../render/elementalContours';

type Graphics = Phaser.GameObjects.Graphics;

const CONTOUR_LAYERS = {
  freeze: [[1, 0x55abdc, 0.13], [0.85, 0x76c4ed, 0.19], [0.64, 0xb5e7ff, 0.24], [0.29, 0xe6faff, 0.23]],
  poison: [[1, 0x338b29, 0.16], [0.86, 0x54a530, 0.19], [0.63, 0x80cc41, 0.25], [0.31, 0xb4f565, 0.25]],
  burn: [
    [1, FIRE_HAZE_COLORS.red, 0.10], [0.88, 0xee4e14, 0.11],
    [0.75, 0xf65e15, 0.12], [0.62, FIRE_HAZE_COLORS.orange, 0.14],
    [0.49, 0xff9a27, 0.15], [0.36, 0xffb93a, 0.15], [0.22, FIRE_HAZE_COLORS.hot, 0.15],
  ],
} as const;

export function drawElementContour(g: Graphics, rows: Float32Array, x: number, y: number, px: number, phase: number, effect: CloudEffect, source: FireSource) {
  const opacity = source === 'block' ? SINGLE_BURN_OPACITY : 1;
  const steps = rows.length / 4 - 1;
  for (const [width, color, alpha] of CONTOUR_LAYERS[effect]) {
    g.fillStyle(color, alpha * opacity).beginPath();
    for (let i = 0; i <= 2 * steps + 1; i++) {
      const left = i <= steps;
      const step = left ? i : 2 * steps + 1 - i;
      const row = step * 4;
      const drift = (1 - width) * Math.sin(step / steps * 9.6 - phase * 0.24) * 0.22;
      const t = (1 + (left ? -width : width)) * 0.5 + drift;
      const sx = x + (rows[row] + (rows[row + 2] - rows[row]) * t) * px;
      const sy = y + (rows[row + 1] + (rows[row + 3] - rows[row + 1]) * t) * px;
      if (i === 0) g.moveTo(sx, sy);
      else g.lineTo(sx, sy);
    }
    g.closePath().fillPath();
  }
  if (effect === 'burn') {
    drawFireMotes(g, rows, x, y, px, phase, source);
    return;
  }
  const row = Math.round(steps * 0.63) * 4;
  drawElementMotes(g, x + (rows[row] + rows[row + 2]) * px * 0.5, y + (rows[row + 1] + rows[row + 3]) * px * 0.5, px * 0.80, phase, effect);
}

function fireSizeForCycle(index: number, cycle: number) {
  const sample = Math.sin(index * 12.9898 + cycle * 78.233) * 43758.5453;
  return weaponFireParticleScale(sample - Math.floor(sample));
}

/** Верхняя точка проекции дымки на заданной экранной вертикали. */
function contourTop(rows: Float32Array, x: number, fallback: number) {
  let top = fallback;
  for (let side = 0; side <= 2; side += 2) {
    for (let i = side; i < rows.length - 4; i += 4) {
      const start = rows[i], end = rows[i + 4];
      if (x < Math.min(start, end) || x > Math.max(start, end)) continue;
      const y = start === end ? Math.min(rows[i + 1], rows[i + 5])
        : rows[i + 1] + (rows[i + 5] - rows[i + 1]) * (x - start) / (end - start);
      top = Math.min(top, y);
    }
  }
  return top;
}

function fireOrigin(rows: Float32Array, along: number, across: number) {
  const steps = rows.length / 4 - 1;
  const row = Math.round(steps * (0.18 + 0.62 * along)) * 4;
  const x = rows[row] + (rows[row + 2] - rows[row]) * across;
  const y = rows[row + 1] + (rows[row + 3] - rows[row + 1]) * across;
  return { x, y: contourTop(rows, x, y) };
}

function drawFireSmoke(g: Graphics, rows: Float32Array, x: number, y: number, px: number, phase: number, count: number) {
  for (let i = 0; i < count; i++) {
    const clock = phase * (0.072 + (i % 3) * 0.009) + i * 0.618;
    const cycle = Math.floor(clock);
    const t = clock - cycle;
    const side = i % 2 === 0 ? 1 : -1;
    const across = 0.5 + side * (0.24 + 0.10 * Math.sin(cycle * 4.3 + i));
    const origin = fireOrigin(rows, (i + 0.5) / count, across);
    const sx = x + px * (origin.x + 0.22 * side * t);
    const sy = y + px * (origin.y - 0.17 - 0.68 * t);
    const size = px * (0.40 + 0.42 * t);
    const opacity = Math.min(1, t * 7) * (1 - t) ** 1.4;
    g.fillStyle(FIRE_SMOKE_COLOR, opacity * 0.22).fillEllipse(sx, sy, size, size * 0.76);
    g.fillStyle(FIRE_SMOKE_COLOR, opacity * 0.26).fillEllipse(sx, sy, size * 0.63, size * 0.53);
  }
}

function drawFireMotes(g: Graphics, rows: Float32Array, x: number, y: number, px: number, phase: number, source: FireSource) {
  const last = rows.length - 4;
  const length = Math.hypot(rows[last] - rows[0], rows[last + 1] - rows[1]);
  const count = source === 'weapon' ? Math.min(30, 7 + Math.ceil(length * 3.2))
    : source === 'block' ? 4 : Math.min(20, 5 + Math.ceil(length * 1.8));
  drawFireSmoke(g, rows, x, y, px, phase, Math.ceil(count / 6));
  for (let i = 0; i < count; i++) {
    const age = phase * (0.10 + (i % 3) * 0.014) + i * 0.618;
    const cycle = Math.floor(age);
    const t = age - cycle;
    const side = (i + cycle) % 2 === 0 ? 1 : -1;
    const across = 0.5 + side * (0.27 + 0.16 * Math.sin(cycle * 2.4 + i));
    const origin = fireOrigin(rows, (i + 0.5) / count, across);
    const dx = origin.x + side * t * (0.15 + 0.30 * across);
    const dy = origin.y - 0.04 - t * (0.72 + 0.61 * across);
    const color = FIRE_MOTE_COLORS[(i + cycle) % FIRE_MOTE_COLORS.length];
    const variety = source === 'weapon' ? fireSizeForCycle(i, cycle) : source === 'block' ? SINGLE_BURN_PARTICLE_SCALE : 1;
    const size = px * variety * (0.175 - 0.078 * t);
    g.fillStyle(color, Math.min(1, t * 9) * (1 - t) ** 0.7).fillEllipse(x + dx * px, y + dy * px, size, size * 1.55);
  }
}

export function drawIceCrystals(g: Graphics, face: readonly { x: number; y: number }[], normal: readonly [number, number], px: number, seed: number, faceIndex: number) {
  const cx = face.reduce((sum, p) => sum + p.x, 0) / face.length;
  const cy = face.reduce((sum, p) => sum + p.y, 0) / face.length;
  const span = Math.max(0.25, Math.hypot(...normal));
  const [nx, ny] = normal;
  for (const shard of iceShards(seed, faceIndex)) {
    const angle = Math.atan2(shard.v, shard.u);
    const reach = Math.hypot(shard.u, shard.v);
    const edge = (angle / (2 * Math.PI) + 1) % 1 * face.length;
    const vertex = Math.floor(edge);
    const start = face[vertex % face.length], end = face[(vertex + 1) % face.length];
    const baseX = cx + (start.x + (end.x - start.x) * (edge - vertex) - cx) * reach;
    const baseY = cy + (start.y + (end.y - start.y) * (edge - vertex) - cy) * reach;
    const tilt = shard.tilt * Math.cos(shard.azimuth);
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    const dx = nx * cos - ny * sin, dy = nx * sin + ny * cos;
    const width = px * shard.width * 0.10 / span;
    const height = px * shard.height;
    const wx = -dy * width, wy = dx * width;
    const tipX = baseX + dx * height;
    const tipY = baseY + dy * height;
    const sx = baseX + (tipX - baseX) * 0.7;
    const sy = baseY + (tipY - baseY) * 0.7;
    g.fillStyle(0x509dbf, 0.96).beginPath().moveTo(baseX + wx, baseY + wy).lineTo(sx + wx, sy + wy)
      .lineTo(tipX, tipY).lineTo(sx - wx, sy - wy).lineTo(baseX - wx, baseY - wy).closePath().fillPath();
    g.fillStyle(0xa8e0fa, 0.98).beginPath().moveTo(baseX - wx, baseY - wy).lineTo(sx - wx, sy - wy)
      .lineTo(tipX, tipY).lineTo(sx, sy).lineTo(baseX, baseY).closePath().fillPath();
    g.fillStyle(0xe7faff, 0.92).fillTriangle(tipX, tipY, sx - wx, sy - wy, sx, sy);
    g.lineStyle(1, 0xeafaff, 0.75).lineBetween(tipX, tipY, sx, sy);
  }
}

const FROST_MOTES = [[-0.27, -0.31], [0.19, -0.22], [-0.42, 0.05], [0.38, 0.11], [0.02, 0.32]];

function drawElementMotes(g: Graphics, x: number, y: number, px: number, phase: number, effect: Exclude<CloudEffect, 'burn'>) {
  const color = EFFECT_TINT[effect];
  if (effect === 'freeze') {
    FROST_MOTES.forEach(([dx, dy], i) => {
      const t = (phase * 0.11 + i / FROST_MOTES.length) % 1;
      g.fillStyle(color, 0.85 * Math.sin(Math.PI * t))
        .fillCircle(x + px * dx * (1 + 0.45 * t), y + px * (dy * (1 + 0.32 * t) - 0.1 * t), px * 0.037);
    });
    return;
  }
  for (let i = 0; i < 3; i++) {
    const age = phase * 0.095 + i / 3;
    const t = age % 1;
    const side = (i + Math.floor(age)) % 2 === 0 ? 1 : -1;
    const dx = side * (0.22 + t * 0.55);
    const dy = (i - 1) * 0.16 + t * 0.61;
    g.fillStyle(color, 0.88 * Math.sin(Math.PI * t)).fillCircle(x + dx * px, y + dy * px, px * (0.027 + 0.026 * (1 - t)));
  }
}

interface Drop {
  x: number;
  y: number;
  floor: number;
  start: number;
  fall: number;
  radius: number;
}

export class PoisonDrips2D {
  private readonly emitters = new Map<number, { next: number; edge: number }>();
  private readonly drops: Drop[] = [];

  get active() { return this.emitters.size > 0 || this.drops.length > 0; }

  start(block: number, now: number) {
    if (!this.emitters.has(block)) this.emitters.set(block, { next: now + 60 + (block * 139) % 460, edge: block % 3 });
  }

  stop(block: number) { this.emitters.delete(block); }

  emit(block: number, x: number, y: number, floor: number, px: number, now: number, interval = 260) {
    const emitter = this.emitters.get(block);
    if (!emitter || now < emitter.next) return;
    const edge = emitter.edge - 1;
    emitter.edge = (emitter.edge + 1) % 3;
    emitter.next = now + interval + Math.random() * 270;
    x += px * (edge * 0.33 + (Math.random() - 0.5) * 0.05);
    y -= Math.abs(edge) * px * 0.10;
    this.drops.push({ x, y, floor, start: now, fall: Math.sqrt((floor - y) / px) * 355, radius: px * (0.055 + Math.random() * 0.025) });
  }

  draw(g: Graphics, now: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const { x, y, floor, start, fall, radius } = this.drops[i];
      const t = (now - start) / fall;
      if (t < 1) {
        const dy = y + (floor - y) * t * t;
        g.fillStyle(0x80bd2b, 0.95).fillEllipse(x, dy, radius * 2, radius * (2.6 + t * 2));
        g.fillStyle(0xdfed93, 0.75).fillEllipse(x - radius * 0.34, dy - radius * 0.4, radius * 0.6, radius * 1.18);
        continue;
      }
      const landed = (now - start - fall) / 800;
      if (landed >= 1) {
        this.drops.splice(i, 1);
        continue;
      }
      const fade = Math.min(1, (1 - landed) * 2.4);
      const w = radius * (2.9 + Math.min(1, landed * 10) * 3.4);
      g.fillStyle(0x417522, fade * 0.88).fillEllipse(x, floor, w, w * 0.48);
      g.fillStyle(0x91c53b, fade * 0.75).fillEllipse(x - w * 0.06, floor - w * 0.07, w * 0.68, w * 0.27);
      if (landed < 0.3) {
        const offset = radius * (1.4 + landed * 11);
        g.fillStyle(0xa8c94a, 1 - landed / 0.3).fillCircle(x - offset, floor - radius * 0.8, radius * 0.45)
          .fillCircle(x + offset * 0.86, floor + radius * 0.45, radius * 0.33);
      }
    }
  }
}
