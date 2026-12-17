// Общий рендерер 3D-превью моделей (главная, «Персонаж», сборка, «Новый противник»).
// Один WebGL-контекст на все превью: каждое рисуется в угол общего canvas и копируется в свою текстуру Phaser.
// У 3D-боя свой рендерер (Arena3D) — контекстов всего два.
import {
  type Camera, DirectionalLight, HemisphereLight, type Matrix4, NoToneMapping, OrthographicCamera, PCFShadowMap,
  PMREMGenerator, type Scene, type Texture, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BlockGeometry, Vec3 } from '../data/types';
import { PITCH_DEG, eulerMatrix, quatMatrix, type Mat3 } from '../render/iso';
import { applyWarmTavernLighting } from './warmLighting';

const YAW = Math.PI / 4;
const PITCH = PITCH_DEG * Math.PI / 180;
const CAM_UP = new Vector3(Math.sin(YAW) * Math.sin(PITCH), Math.cos(PITCH), -Math.cos(YAW) * Math.sin(PITCH));
const CAM_FORWARD = new Vector3(Math.sin(YAW) * Math.cos(PITCH), -Math.sin(PITCH), -Math.cos(YAW) * Math.cos(PITCH));
const LIGHT_DIR = new Vector3(-0.35, 1, 0.55).normalize();

export function previewCamera(width: number, height: number, px: number, offsetY: number) {
  const camera = new OrthographicCamera(-width / 2 / px, width / 2 / px, (height / 2 + offsetY) / px, (-height / 2 + offsetY) / px, 0.1, 400);
  camera.position.copy(CAM_FORWARD).multiplyScalar(-150);
  camera.up.copy(CAM_UP);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

export function lightPreview(scene: Scene, warm: boolean) {
  scene.environmentIntensity = warm ? 0.35 * 0.75 : 0.35;
  if (!warm) scene.add(new HemisphereLight(0xf2f0ff, 0x5a4c3c, 1.6));
  const sun = warm ? applyWarmTavernLighting(scene) : new DirectionalLight(0xfff4e2, 2.2);
  sun.position.copy(LIGHT_DIR).multiplyScalar(40);
  scene.add(sun, sun.target);
  return sun;
}

export function setFromMat3(out: Matrix4, m: Mat3, t: Vec3) {
  out.set(m[0][0], m[0][1], m[0][2], t[0], m[1][0], m[1][1], m[1][2], t[1], m[2][0], m[2][1], m[2][2], t[2], 0, 0, 0, 1);
}

export function setBlockMatrix(out: Matrix4, block: BlockGeometry, scale = block.scale ?? 1) {
  const rotation = block.quat ? quatMatrix(block.quat) : eulerMatrix(block.rot);
  setFromMat3(out, rotation.map((row) => row.map((value) => value * scale)) as Mat3, block.pos);
}

let renderer: WebGLRenderer | undefined;
let env: Texture | undefined;
let currentAntialias: boolean | undefined;

function ensure(w: number, h: number, antialias: boolean): WebGLRenderer {
  if (!renderer || currentAntialias !== antialias) {
    env?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = new WebGLRenderer({ antialias, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    currentAntialias = antialias;
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.toneMapping = NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
  }
  // canvas растёт до самого большого превью и не сжимается — без пересоздания буфера на каждый кадр
  const size = renderer.getSize(tmp);
  if (size.x < w || size.y < h) renderer.setSize(Math.max(size.x, w), Math.max(size.y, h), false);
  return renderer;
}
const tmp = new Vector2();

/** Отражения окружения для материалов блоков (как в 3D-бою). */
export function previewEnvironment(): Texture | null {
  return env ?? null;
}

/** Нарисовать сцену размером w×h px и скопировать кадр в ctx (прозрачный фон). */
export function renderPreview(scene: Scene, camera: Camera, w: number, h: number, ctx: CanvasRenderingContext2D, antialias: boolean) {
  const r = ensure(w, h, antialias);
  if (env) scene.environment = env;
  const canvas = r.domElement;
  const H = canvas.height;
  // область внизу-слева буфера WebGL — это верхний левый угол картинки canvas
  r.setScissorTest(true);
  r.setViewport(0, H - h, w, h);
  r.setScissor(0, H - h, w, h);
  r.clear();
  r.render(scene, camera);
  r.setScissorTest(false);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h, 0, 0, w, h);
}
