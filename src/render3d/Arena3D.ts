// Сцена 3D-боя на three.js: бойцы, деревянный пол, свет с тенями и камера.
// Рисует в свой canvas; Phaser показывает его как текстуру под интерфейсом (Battle3DLayer).
import {
  Color, Fog, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, RingGeometry, Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BattleGraphics } from '../game/battleGraphics';
import { Fighter3D, type Fighter3DOpts } from './Fighter3D';
import { Fx } from './fx';
import { applyWarmTavernLighting, woodSurfaceTexture } from './warmLighting';

const BG = 0x19120e;
/** Расстояние между передними гранями бойцов, в кубах. */
const GAP = 6.5;
const FOV = 26;
export const DEFAULT_ARENA_PITCH = 30;
/** Сила отражений окружения на блоках. */
const ENV_INTENSITY = 0.35;

export interface HitInfo {
  /** Куда бил атакующий (мир). */
  dir: Vector3;
  weight: number;
  impact: 'cut' | 'pierce' | 'crush' | 'punch';
  /** Цвет стихии оружия (камень): искры и шлейф этого цвета. */
  tint?: number;
}

export class Arena3D {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly fx: Fx;
  readonly gap = GAP;
  /** Время сцены, мс: замирает на стоп-кадре удара и затем догоняет реальное. */
  now = 0;
  /** Последний удар — по нему цель выбирает силу и направление эффектов. */
  lastHit?: HitInfo;
  private readonly renderer: WebGLRenderer;
  private readonly fighters: Fighter3D[] = [];
  private readonly camHome = new Vector3();
  private readonly camLook = new Vector3(0, 1.2, 0);
  private cameraDistance = 30;
  private readonly kick = new Vector3();
  private readonly kickVel = new Vector3();
  private trauma = 0;
  private zoom = 0;
  private freeze = 0;
  private lag = 0;
  private clock = 0;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(
    canvas: HTMLCanvasElement, private readonly width: number, private readonly height: number,
    wood: HTMLImageElement, graphics: Readonly<BattleGraphics>,
  ) {
    this.renderer = new WebGLRenderer({
      canvas, antialias: graphics.antialias, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(graphics.resolution / 100);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = graphics.shadows;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(BG);
    this.scene.fog = new Fog(BG, 48, 120);

    this.camera = new PerspectiveCamera(FOV, width / height, 0.5, 300);
    // модели — чуть ниже центра экрана: сверху шапка с полосками, снизу слоты
    this.camera.setViewOffset(width, height, 0, -20, width, height);

    // отражения для материалов блоков (URP Lit в клиенте отражает окружение; гладкость 0.7–1)
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = ENV_INTENSITY;
    this.disposables.push(env);

    const sun = applyWarmTavernLighting(this.scene);
    sun.position.set(-14, 26, 18);
    this.scene.add(sun, sun.target);

    const surface = woodSurfaceTexture(wood);
    const floor = new Mesh(new PlaneGeometry(92, 52), new MeshBasicMaterial({ color: 0xa89b90, map: surface }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -4);
    this.scene.add(floor);
    if (graphics.shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.03;
      Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 18, bottom: -18, near: 1, far: 90 });
      const shadow = new Mesh(floor.geometry, new ShadowMaterial({ opacity: 0.42, depthWrite: false }));
      shadow.position.copy(floor.position);
      shadow.position.y = 0.002;
      shadow.rotation.x = -Math.PI / 2;
      shadow.receiveShadow = true;
      this.scene.add(shadow);
      this.disposables.push(sun.shadow, shadow.material);
    }

    const ringMat = new MeshBasicMaterial({ color: 0xe2ad50, transparent: true, opacity: 0.30, depthWrite: false });
    const ring = new Mesh(new RingGeometry(GAP / 2 - 0.12, GAP / 2, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.scene.add(ring);
    this.disposables.push(surface, floor.geometry, floor.material, ring.geometry, ringMat);

    this.fx = new Fx(this.scene);
  }

  addFighter(opts: Fighter3DOpts): Fighter3D {
    const fighter = new Fighter3D(this, opts);
    this.fighters.push(fighter);
    this.layout();
    return fighter;
  }

  /** Расставить бойцов (игрок слева) и подобрать камеру, чтобы оба помещались. */
  private layout() {
    let extent = GAP / 2 + 4;
    for (const [i, f] of this.fighters.entries()) {
      const facing = i === 0 ? 1 : -1;
      f.place(-facing * (GAP / 2 + f.halfLength), facing);
      extent = Math.max(extent, GAP / 2 + f.halfLength * 2);
    }
    const halfTan = Math.tan((FOV * Math.PI) / 360) * (this.width / this.height);
    this.cameraDistance = Math.max(30, (extent + 2.5) / halfTan);
    this.setCameraView(0, 0, 1);
  }

  /** Поворот и наклон вокруг центра арены, угол в градусах. */
  setCameraView(yaw: number, tilt: number, zoom: number) {
    const pitch = (DEFAULT_ARENA_PITCH + tilt) * Math.PI / 180;
    const azimuth = yaw * Math.PI / 180;
    const horizontal = Math.cos(pitch) * this.cameraDistance;
    this.camHome.set(Math.sin(azimuth) * horizontal, this.camLook.y + Math.sin(pitch) * this.cameraDistance, Math.cos(azimuth) * horizontal);
    if (this.camera.zoom !== zoom) {
      this.camera.zoom = zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(this.camHome);
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld(true);
  }

  /** Мировая точка → координаты экрана игры. */
  project(world: Vector3): { x: number; y: number } {
    const p = world.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height };
  }

  /** Тряска камеры: amount 0..1 копится, dir — толчок вдоль удара. */
  shake(amount: number, dir?: Vector3) {
    this.trauma = Math.min(1, this.trauma + amount);
    if (dir) this.kickVel.addScaledVector(dir, 9 * amount);
  }

  /** Стоп-кадр удара: сцена замирает на ms, затем догоняет. */
  hitStop(ms: number) {
    this.freeze = Math.max(this.freeze, Math.min(110, ms));
  }

  /** Короткий наезд камеры (крит). */
  punchZoom(amount: number) {
    this.zoom = Math.min(1.4, this.zoom + amount);
  }

  update(dtMs: number) {
    const real = Math.min(50, Math.max(0, dtMs));
    let sim = real;
    if (this.freeze > 0) {
      const used = Math.min(real, this.freeze);
      this.freeze -= used;
      this.lag += used;
      sim = real - used;
    } else if (this.lag > 0) {
      const extra = Math.min(this.lag, real);
      this.lag -= extra;
      sim = real + extra;
    }
    this.now += sim;
    this.clock += real / 1000;
    const dt = sim / 1000;
    for (const f of this.fighters) f.update(dt);
    this.fx.update(this.freeze > 0 ? (real / 1000) * 0.12 : dt);

    // Камера покоится между ударами.
    const rdt = real / 1000;
    this.kickVel.addScaledVector(this.kick, -120 * rdt).multiplyScalar(Math.max(0, 1 - 12 * rdt));
    this.kick.addScaledVector(this.kickVel, rdt);
    this.trauma = Math.max(0, this.trauma - 1.9 * rdt);
    this.zoom = Math.max(0, this.zoom - this.zoom * 7 * rdt - 0.2 * rdt);
    const t = this.clock;
    const power = this.trauma * this.trauma;
    const sx = (Math.sin(t * 91.7) + Math.sin(t * 57.3 + 1.3)) * 0.5 * power * 0.85;
    const sy = (Math.sin(t * 83.1 + 2.1) + Math.sin(t * 49.9 + 0.4)) * 0.5 * power * 0.7;
    this.camera.position.copy(this.camHome).add(this.kick);
    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.position.addScaledVector(this.camHome, -0.045 * this.zoom);
    this.camera.lookAt(this.camLook.x + this.kick.x * 0.5 + sx * 0.4, this.camLook.y + sy * 0.4, this.camLook.z);
    this.camera.rotateZ(Math.sin(t * 71.3) * power * 0.012);
    this.camera.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const f of this.fighters) f.dispose();
    this.fx.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
