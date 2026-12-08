import {
  InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  Quaternion, Raycaster, SphereGeometry, Vector2, Vector3, type BufferGeometry, type Scene,
} from 'three';
import type { BlockShape } from '../data/types';
import { iceShards, MAX_ICE_SHARDS_PER_FACE } from '../render/iceShards';
import type { ElementBand } from '../render/elementalContours';
import { elementContour } from './elementContour';

const MAX_DROPS = 192;
const PUDDLE_SECONDS = 0.8;
const UP = new Vector3(0, 1, 0);
const BLOCK_FACES = [UP, new Vector3(-1, 0, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 0, 1)];
const WEAPON_FACES = {
  cube: [...BLOCK_FACES, new Vector3(0, -1, 0)],
  triangle: [...BLOCK_FACES.slice(0, 4), new Vector3(0, -1, 1).normalize()],
};
interface Drop {
  x: number;
  y: number;
  z: number;
  radius: number;
  speed: number;
  landed: number;
}

export class ElementalFx {
  private readonly time = { value: 0 };
  private readonly crystalShape = new LatheGeometry([
    new Vector2(0.1, 0), new Vector2(0.17, 0.24), new Vector2(0.14, 0.71), new Vector2(0, 1),
  ], 5);
  private readonly crystalMaterial = new MeshStandardMaterial({
    color: 0xa9dffb, roughness: 0.21, metalness: 0.12, emissive: 0x174065, emissiveIntensity: 0.32, flatShading: true,
  });
  private readonly surfaceProbe = new Mesh<BufferGeometry>(this.crystalShape, this.crystalMaterial);
  private readonly surfaceRay = new Raycaster();
  private readonly probeRotation = new Quaternion();
  private readonly probeOrigin = new Vector3();
  private readonly probeDirection = new Vector3();
  private readonly dropShape = new SphereGeometry(1, 12, 8);
  private readonly dropMaterial = new MeshStandardMaterial({
    color: 0x71ab24, roughness: 0.27, metalness: 0.03, emissive: 0x437016, emissiveIntensity: 0.32,
  });
  private readonly drops = new InstancedMesh(this.dropShape, this.dropMaterial, MAX_DROPS * 3);
  private readonly particles: Drop[] = [];
  private readonly matrix = new Matrix4();

  constructor(scene: Scene, private readonly floorY = 0, private readonly floorRadius = Infinity) {
    this.drops.count = 0;
    this.drops.frustumCulled = false;
    scene.add(this.drops);
  }

  private surface(geometry: BufferGeometry, direction: Vector3, u: number, v: number, shape?: BlockShape) {
    this.surfaceProbe.geometry = geometry;
    this.probeRotation.setFromUnitVectors(UP, direction);
    // Центр треугольного торца смещён вверх и назад от центра блока.
    if (shape === 'triangle' && direction.x !== 0) {
      u = u * 0.56 - 0.18 * direction.x;
      v = v * 0.56 - 0.18;
    }
    this.probeOrigin.set(u, 0, v).applyQuaternion(this.probeRotation).addScaledVector(direction, 1.5);
    this.surfaceRay.set(this.probeOrigin, this.probeDirection.copy(direction).negate());
    return this.surfaceRay.intersectObject(this.surfaceProbe, false)[0];
  }

  contour(band: ElementBand, seed: number) {
    return elementContour(band, this.time, seed);
  }

  ice(block: Mesh<BufferGeometry>, seed: number, shape?: BlockShape): InstancedMesh {
    const faces = shape ? WEAPON_FACES[shape] : BLOCK_FACES;
    const cluster = new InstancedMesh(this.crystalShape, this.crystalMaterial, faces.length * MAX_ICE_SHARDS_PER_FACE);
    const transform = new Object3D();
    const alignment = new Quaternion();
    let count = 0;
    for (const [i, direction] of faces.entries()) {
      for (const shard of iceShards(seed, i)) {
        const surface = this.surface(block.geometry, direction, shard.u * 0.45, shard.v * 0.45, shape);
        const normal = (surface?.normal ?? surface?.face?.normal)?.normalize();
        if (!normal) continue;
        transform.position.copy(surface.point).addScaledVector(normal, -0.035);
        const height = shard.height * (i === 0 ? 1 : 0.86);
        transform.scale.set(shard.width, height, shard.width);
        transform.rotation.set(shard.tilt, shard.azimuth, 0, 'YXZ');
        transform.quaternion.premultiply(alignment.setFromUnitVectors(UP, normal));
        transform.updateMatrix();
        cluster.setMatrixAt(count++, transform.matrix);
      }
    }
    cluster.count = count;
    block.add(cluster);
    return cluster;
  }

  drip(at: Vector3) {
    if (this.particles.length >= MAX_DROPS) return;
    this.particles.push({
      x: at.x, y: Math.max(this.floorY + 0.17, at.y), z: at.z,
      radius: 0.055 + Math.random() * 0.032, speed: 0.25, landed: -1,
    });
  }

  update(dt: number) {
    this.time.value += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.landed >= 0) {
        p.landed += dt;
        if (p.landed >= PUDDLE_SECONDS) this.particles.splice(i, 1);
      } else {
        p.speed += 14 * dt;
        p.y -= p.speed * dt;
        if (p.y <= this.floorY + 0.025) {
          if (Math.hypot(p.x, p.z) > this.floorRadius) {
            this.particles.splice(i, 1);
            continue;
          }
          p.y = this.floorY + 0.025;
          p.landed = 0;
        }
      }
    }

    let n = 0;
    for (const p of this.particles) {
      if (p.landed < 0) {
        this.matrix.makeScale(p.radius, p.radius * (1.35 + Math.min(1.8, p.speed * 0.35)), p.radius).setPosition(p.x, p.y, p.z);
        this.drops.setMatrixAt(n++, this.matrix);
        continue;
      }
      const fade = Math.min(1, (1 - p.landed / PUDDLE_SECONDS) * 2.4);
      const spread = p.radius * (1.45 + Math.min(1, p.landed * 12) * 1.7) * fade;
      this.matrix.makeScale(spread, 0.014 * fade, spread * 0.81).setPosition(p.x, p.y, p.z);
      this.drops.setMatrixAt(n++, this.matrix);
      if (p.landed < 0.24) {
        const t = p.landed / 0.24;
        const reach = p.radius * (1.6 + t * 3);
        const up = Math.sin(t * Math.PI) * p.radius * 1.2;
        const size = p.radius * 0.55 * (1 - t);
        this.matrix.makeScale(size, size * 0.8, size).setPosition(p.x - reach, p.y + up, p.z + reach * 0.42);
        this.drops.setMatrixAt(n++, this.matrix);
        this.matrix.setPosition(p.x + reach * 0.85, p.y + up * 0.62, p.z - reach * 0.48);
        this.drops.setMatrixAt(n++, this.matrix);
      }
    }
    this.drops.count = n;
    if (n) this.drops.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.drops.removeFromParent();
    this.drops.dispose();
    this.dropShape.dispose();
    this.dropMaterial.dispose();
    this.crystalShape.dispose();
    this.crystalMaterial.dispose();
  }
}
