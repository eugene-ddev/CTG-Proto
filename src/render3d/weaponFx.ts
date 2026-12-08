import { Raycaster, Vector3, type BufferGeometry, type InstancedMesh, type Intersection, type Mesh, type Object3D } from 'three';
import { randomSeed } from '../core/rng';
import type { BlockGeometry, EffectId } from '../data/types';
import { FIRE_MOTE_COLORS, SINGLE_BURN_PARTICLE_SCALE, WEAPON_POISON_DRIP_MS, weaponElements, weaponFireParticleScale, type ElementEffect, type FireSource } from '../render/weaponElements';
import { weaponElementBands } from '../render/elementalContours';
import { blockGeometry } from './blocks';
import { disposeElementContour, type ElementContourMesh } from './elementContour';
import type { Fx } from './fx';

const UP = new Vector3(0, 1, 0);
const DRIP_EDGES = [[-0.42, 0.49], [0.03, 0.58], [0.43, 0.45]];
const FROST_FACES = [[1, 1], [0, -1], [0, 1], [2, -1], [2, 1]];
const WEAPON_FIRE_INTERVAL_MS = 185;
const point = new Vector3();
const centre = new Vector3();
const worldScale = new Vector3();
const down = new Vector3(0, -1, 0);
const topRay = new Raycaster();
const topHits: Intersection[] = [];

function sparkOrigin(mesh: Mesh<BufferGeometry>, angle: number, scale: number) {
  const radius = scale * (0.33 + Math.random() * 0.13);
  const dx = Math.cos(angle), dz = Math.sin(angle);
  // Центр клина смещён к верхней и задней граням. Через него луч проходит и при развороте оружия.
  const wedge = mesh.geometry === blockGeometry('triangle');
  centre.set(0, wedge ? 1 / 6 : 0, wedge ? -1 / 6 : 0).applyMatrix4(mesh.matrixWorld);
  point.set(centre.x + dx * radius, centre.y + 1.4 * scale, centre.z + dz * radius);
  topRay.set(point, down);
  topHits.length = 0;
  topRay.intersectObject(mesh, false, topHits);
  if (!topHits.length) {
    topRay.set(point.set(centre.x, point.y, centre.z), down);
    topRay.intersectObject(mesh, false, topHits);
  }
  const hit = topHits[0];
  if (hit) point.copy(hit.point);
  else point.y = centre.y + scale * 0.55;
  topHits.length = 0;
  point.x += dx * scale * 0.10;
  point.z += dz * scale * 0.10;
  point.y += scale * 0.14;
  return point;
}

export interface PoisonEmitter {
  nextDrip: number;
  dripEdge: number;
}

export function emitPoisonDrip(fx: Fx, at: Vector3, emitter: PoisonEmitter, scale: number, now: number, interval = 260): boolean {
  if (now < emitter.nextDrip) return false;
  const [x, z] = DRIP_EDGES[emitter.dripEdge % DRIP_EDGES.length];
  emitter.dripEdge = (emitter.dripEdge + 1) % DRIP_EDGES.length;
  emitter.nextDrip = now + interval + Math.random() * 270;
  fx.elemental.drip(point.set(at.x + (x + (Math.random() - 0.5) * 0.12) * scale, at.y - 0.24 * scale, at.z + z * scale));
  return true;
}

export function emitElementMotes(fx: Fx, mesh: Mesh<BufferGeometry>, effect: ElementEffect, source: FireSource = 'group') {
  const scale = worldScale.setFromMatrixScale(mesh.matrixWorld).x;
  switch (effect) {
    case 'burn': {
      const phase = Math.random() * Math.PI * 2;
      const compact = source === 'block';
      const count = compact ? 1 : FIRE_MOTE_COLORS.length;
      const firstColor = compact ? Math.floor(Math.random() * FIRE_MOTE_COLORS.length) : 0;
      for (let i = 0; i < count; i++) {
        const color = FIRE_MOTE_COLORS[(firstColor + i) % FIRE_MOTE_COLORS.length];
        const angle = phase + i * Math.PI * 2 / FIRE_MOTE_COLORS.length;
        const size = source === 'weapon' ? weaponFireParticleScale(Math.random()) : compact ? SINGLE_BURN_PARTICLE_SCALE : 1;
        const at = sparkOrigin(mesh, angle, scale);
        if (i === 0 && Math.random() < 0.14) fx.smoke(at, scale * (compact ? size : 1));
        fx.sparksAt(at, color, 1, {
          dir: UP, speed: 2.8, cone: 0.42, grav: -0.10, life: compact ? [0.41, 0.69] : [0.53, 0.94],
          len: 0.96 * size, width: 1.65 * size, bounce: 0,
        });
      }
      break;
    }
    case 'poison':
      fx.poisonMotes(centre.setFromMatrixPosition(mesh.matrixWorld), 1, scale);
      break;
    case 'freeze': {
      const [axis, sign] = FROST_FACES[Math.floor(Math.random() * FROST_FACES.length)];
      const start = point.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .setComponent(axis, sign * 0.57).applyMatrix4(mesh.matrixWorld);
      if (Math.random() < 0.8) fx.sparksAt(start, 0xbdefff, 1, { dir: UP, speed: 1.35, cone: 0.85, grav: 0.025, life: [0.35, 0.75], len: 0.48 });
      break;
    }
  }
}

interface WeaponElement extends PoisonEmitter {
  mesh: Mesh<BufferGeometry>;
  effect: Exclude<ElementEffect, 'burn'>;
}

/** Стихии оружия для боя и превью. */
export class WeaponFx {
  private readonly mounts: WeaponElement[] = [];
  private readonly surfaceEffects: InstancedMesh[] = [];
  private readonly contours: ElementContourMesh[];
  private readonly fireSources: { mesh: Mesh<BufferGeometry>; next: number }[] = [];

  constructor(private readonly fx: Fx, parent: Object3D, blocks: readonly BlockGeometry[], meshes: readonly Mesh<BufferGeometry>[], effects: readonly EffectId[], now: number) {
    const iceSeed = randomSeed();
    for (const [i, mount] of weaponElements(blocks, effects)) {
      const mesh = meshes[i];
      if (mount.ice) this.surfaceEffects.push(fx.elemental.ice(mesh, iceSeed + i, blocks[i].shape));
      for (const effect of mount.effects) {
        if (effect === 'burn') {
          this.fireSources.push({ mesh, next: now + 35 });
          continue;
        }
        this.mounts.push({
          mesh, effect, nextDrip: now + 70 + (i * 139) % 460, dripEdge: i % DRIP_EDGES.length,
        });
      }
    }
    this.contours = weaponElementBands(blocks, effects).map((band, i) => fx.elemental.contour(band, Math.random() * 6 + i));
    for (const contour of this.contours) parent.add(contour);
    for (const [i, source] of this.fireSources.entries()) {
      source.next += i * WEAPON_FIRE_INTERVAL_MS / this.fireSources.length;
    }
  }

  emit(now: number) {
    for (const source of this.fireSources) {
      if (now < source.next) continue;
      source.next = now + WEAPON_FIRE_INTERVAL_MS + Math.random() * 95;
      emitElementMotes(this.fx, source.mesh, 'burn', 'weapon');
    }
    for (const element of this.mounts) {
      const { mesh, effect } = element;
      if (effect === 'poison') {
        const at = centre.setFromMatrixPosition(mesh.matrixWorld);
        const scale = worldScale.setFromMatrixScale(mesh.matrixWorld).x;
        if (!emitPoisonDrip(this.fx, at, element, scale, now, WEAPON_POISON_DRIP_MS)) continue;
      }
      emitElementMotes(this.fx, mesh, effect);
    }
  }

  dispose() {
    for (const effect of this.surfaceEffects) {
      effect.removeFromParent();
      effect.dispose();
    }
    for (const contour of this.contours) disposeElementContour(contour);
  }
}
