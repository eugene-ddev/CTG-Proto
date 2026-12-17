// Сцена 3D-боя на three.js: бойцы, плиточный пол, свет с тенями и камера.
// Рисует в свой canvas; Phaser показывает его как текстуру под интерфейсом (Battle3DLayer).
import {
  CanvasTexture, Color, MathUtils, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BattleGraphics } from '../game/battleGraphics';
import { ARENA_FLOOR_SIZE, ARENA_SKY_COLOR, arenaFloorSurface } from '../ui/arenaFloor';
import { Fighter3D, type Fighter3DOpts } from './Fighter3D';
import { Fx } from './fx';
import { applyWarmTavernLighting } from './warmLighting';

/** Расстояние между передними гранями бойцов, в кубах. */
const GAP = 6.5;
const FOV = 26;
const FRAMING_HALF_TAN = Math.tan(FOV * Math.PI / 360);
export const DEFAULT_ARENA_PITCH = 30;
const HIT_PAN_RISE_MS = 96;
const HIT_PAN_RETURN_MS = 280;
const IDLE_SWAY_PERIOD_S = 4.8;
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
  private readonly camRight = new Vector3(1, 0, 0);
  private readonly camUp = new Vector3(0, 1, 0);
  private readonly hitPanOffset = new Vector3();
  private readonly panOffset = new Vector3();
  private readonly hitPanScale: number;
  private readonly idleSwayScale: number;
  private hitPan?: { elapsed: number; from: Vector3; to: Vector3 };
  private lungePan = 0;
  private idleSwayAmount = 0;
  private cameraDistance = 30;
  private readonly kick = new Vector3();
  private readonly kickVel = new Vector3();
  private trauma = 0;
  private viewZoom = 1;
  private impactZoom = 0;
  private freeze = 0;
  private lag = 0;
  private clock = 0;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private viewportWidth: number;

  constructor(
    canvas: HTMLCanvasElement, private readonly width: number, private readonly height: number,
    graphics: Readonly<BattleGraphics>,
  ) {
    this.viewportWidth = width;
    this.hitPanScale = graphics.hitPanAmplitude / 100;
    this.idleSwayScale = graphics.idleSwayAmplitude / 100;
    this.renderer = new WebGLRenderer({
      canvas, antialias: graphics.antialias, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(graphics.resolution / 100);
    this.renderer.shadowMap.enabled = graphics.shadows;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(ARENA_SKY_COLOR[graphics.arenaTheme]);

    this.camera = new PerspectiveCamera(FOV, width / height, 0.5, 300);
    // модели — чуть ниже центра экрана: сверху шапка с полосками, снизу слоты
    this.setViewportWidth(width);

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

    const surface = new CanvasTexture(arenaFloorSurface(graphics.arenaTheme));
    surface.colorSpace = SRGBColorSpace;
    surface.anisotropy = 8;
    const floor = new Mesh(new PlaneGeometry(ARENA_FLOOR_SIZE, ARENA_FLOOR_SIZE), new MeshBasicMaterial({ map: surface }));
    floor.rotation.x = -Math.PI / 2;
    floor.rotateZ(Math.PI / 4);
    floor.position.z = 0.6;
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
      shadow.rotation.copy(floor.rotation);
      shadow.receiveShadow = true;
      this.scene.add(shadow);
      this.disposables.push(sun.shadow, shadow.material);
    }

    this.disposables.push(surface, floor.geometry, floor.material);

    this.fx = new Fx(this.scene);
  }

  addFighter(opts: Fighter3DOpts): Fighter3D {
    const fighter = new Fighter3D(this, opts);
    this.fighters.push(fighter);
    this.layout();
    return fighter;
  }

  setViewportWidth(width: number) {
    this.viewportWidth = width;
    this.renderer.setSize(width, this.height, false);
    this.camera.setViewOffset(width, this.height, 0, -20, width, this.height);
  }

  /** Расставить бойцов (игрок слева) и подобрать камеру, чтобы оба помещались. */
  private layout() {
    let extent = GAP / 2 + 4;
    for (const [i, f] of this.fighters.entries()) {
      const facing = i === 0 ? 1 : -1;
      f.place(-facing * (GAP / 2 + f.halfLength), facing);
      extent = Math.max(extent, GAP / 2 + f.halfLength * 2);
    }
    this.cameraDistance = Math.max(30, (extent + 2.5) / (FRAMING_HALF_TAN * this.width / this.height));
    this.setCameraView(0, 0, 1);
  }

  /** Поворот и наклон вокруг центра арены, угол в градусах. */
  setCameraView(yaw: number, tilt: number, zoom: number) {
    const pitch = (DEFAULT_ARENA_PITCH + tilt) * Math.PI / 180;
    const azimuth = yaw * Math.PI / 180;
    const distance = this.cameraDistance;
    const horizontal = Math.cos(pitch) * distance;
    this.camHome.set(Math.sin(azimuth) * horizontal, this.camLook.y + Math.sin(pitch) * distance, Math.cos(azimuth) * horizontal);
    this.camRight.set(Math.cos(azimuth), 0, -Math.sin(azimuth));
    this.camUp.copy(this.camHome).sub(this.camLook).normalize().cross(this.camRight);
    this.viewZoom = zoom;
    this.updateCameraZoom();
    this.updateCameraPose();
  }

  private updateCameraZoom() {
    const zoom = this.viewZoom / (1 - 0.045 * this.impactZoom);
    if (this.camera.zoom === zoom) return;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
  }

  /** Мировая точка → координаты экрана игры. */
  project(world: Vector3): { x: number; y: number } {
    const p = world.clone().project(this.camera);
    return { x: (p.x * this.viewportWidth + this.width) / 2, y: (-p.y * 0.5 + 0.5) * this.height };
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
    this.impactZoom = Math.min(1.4, this.impactZoom + amount);
  }

  /** Боковой сдвиг кадра к получившему удар бойцу. */
  panToHit(target: Vector3, strength: number) {
    if (this.hitPanScale === 0) return;
    const side = target.clone().sub(this.camLook).setY(0).normalize().dot(this.camRight);
    const distance = 1.14 * this.cameraDistance / 30 / Math.max(1, this.viewZoom) * this.hitPanScale;
    this.hitPan = {
      elapsed: 0,
      from: this.hitPanOffset.clone(),
      to: this.camRight.clone().multiplyScalar(side * distance * strength),
    };
  }

  private updatePan(ms: number, allowIdleSway: boolean) {
    const stride = this.fighters.reduce((sum, fighter) => sum + fighter.lungeAlong(this.camRight), 0);
    const target = MathUtils.clamp(stride * 0.11, -0.42, 0.42) / Math.max(1, this.viewZoom);
    this.lungePan = MathUtils.lerp(this.lungePan, target, 1 - Math.exp(-10 * ms / 1000));

    const atRest = allowIdleSway && !this.hitPan && this.trauma < 0.05 && Math.abs(this.lungePan) < 0.025
      && this.fighters.every((fighter) => !fighter.isAnimating);
    this.idleSwayAmount = MathUtils.clamp(this.idleSwayAmount + (atRest ? ms / 450 : -ms / 150), 0, 1);

    const hit = this.hitPan;
    if (!hit) return;
    hit.elapsed += ms;
    if (hit.elapsed <= HIT_PAN_RISE_MS) {
      this.hitPanOffset.lerpVectors(hit.from, hit.to, MathUtils.smoothstep(hit.elapsed, 0, HIT_PAN_RISE_MS));
    } else {
      const fade = 1 - MathUtils.smoothstep(hit.elapsed - HIT_PAN_RISE_MS, 0, HIT_PAN_RETURN_MS);
      this.hitPanOffset.copy(hit.to).multiplyScalar(fade);
      if (fade === 0) this.hitPan = undefined;
    }
  }

  private updateCameraPose() {
    const t = this.clock;
    const idleWeight = MathUtils.smoothstep(this.idleSwayAmount, 0, 1);
    const idleDistance = 0.26 * this.cameraDistance / 30 / this.viewZoom * idleWeight * this.idleSwayScale;
    const phase = t * (2 * Math.PI / IDLE_SWAY_PERIOD_S);
    // Вертикаль проходит два цикла за один боковой, образуя восьмёрку в плоскости кадра.
    const idleSide = Math.sin(phase) * idleDistance;
    const idleLift = Math.sin(2 * phase) * idleDistance * 0.38;
    this.panOffset.copy(this.hitPanOffset)
      .addScaledVector(this.camRight, this.lungePan + idleSide)
      .addScaledVector(this.camUp, idleLift);
    const power = this.trauma * this.trauma;
    const sx = (Math.sin(t * 91.7) + Math.sin(t * 57.3 + 1.3)) * 0.5 * power * 0.85;
    const sy = (Math.sin(t * 83.1 + 2.1) + Math.sin(t * 49.9 + 0.4)) * 0.5 * power * 0.7;
    this.camera.position.copy(this.camHome).add(this.panOffset).add(this.kick);
    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.lookAt(
      this.camLook.x + this.panOffset.x + this.kick.x * 0.5 + sx * 0.4,
      this.camLook.y + this.panOffset.y + sy * 0.4,
      this.camLook.z + this.panOffset.z,
    );
    this.camera.rotateZ(Math.sin(t * 71.3) * power * 0.012);
    this.camera.updateMatrixWorld(true);
  }

  update(dtMs: number, allowIdleSway = true) {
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

    // Сдвиг камеры продолжается во время стоп-кадра.
    this.updatePan(real, allowIdleSway);
    const rdt = real / 1000;
    this.kickVel.addScaledVector(this.kick, -120 * rdt).multiplyScalar(Math.max(0, 1 - 12 * rdt));
    this.kick.addScaledVector(this.kickVel, rdt);
    this.trauma = Math.max(0, this.trauma - 1.9 * rdt);
    this.impactZoom = Math.max(0, this.impactZoom - this.impactZoom * 7 * rdt - 0.2 * rdt);
    this.updateCameraZoom();
    this.updateCameraPose();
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
