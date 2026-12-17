import Phaser from 'phaser';
import { Group, Matrix4, Mesh, Scene, Vector3 } from 'three';
import { battleGraphics } from '../game/battleGraphics';
import { webglAvailable } from '../render3d/Battle3DLayer';
import { blockGeometry, blockMaterial, prepareBlockMaps } from '../render3d/blocks';
import { lightPreview, previewCamera, renderPreview, setBlockMatrix } from '../render3d/preview';
import { usesWoodTheme } from './theme';
import { fitModel, hexToNum, NEUTRAL_BLOCK, VoxelView, type VoxelViewOpts } from './VoxelView';

type IconOptions = Pick<VoxelViewOpts, 'blocks' | 'width' | 'height' | 'maxBlockPx' | 'yaw' | 'colorOf' | 'neutral' | 'pattern'>;
type BakedOptions = Omit<IconOptions, 'colorOf' | 'neutral'> & { colors: number[]; warm: boolean };
type Entry = { texture: Phaser.Textures.CanvasTexture; users: number };

const RESOLUTION = 160;
const CACHE_LIMIT = 256;
const caches = new WeakMap<Phaser.Textures.TextureManager, Map<string, Entry>>();
let hasWebGl: boolean | undefined;
let nextId = 0;

function trimCache(cache: Map<string, Entry>, textures: Phaser.Textures.TextureManager) {
  for (const [key, entry] of cache) {
    if (cache.size <= CACHE_LIMIT) break;
    if (entry.users) continue;
    cache.delete(key);
    textures.remove(entry.texture);
  }
}

function bake(texture: Phaser.Textures.CanvasTexture, opts: BakedOptions) {
  const { pivot, px, offsetY } = fitModel(opts);
  const camera = previewCamera(texture.width, texture.height, px, offsetY);
  const scene = new Scene();
  lightPreview(scene, opts.warm);

  const mirror = new Group();
  mirror.scale.z = -1; // координаты моделей Unity
  const turn = new Group();
  turn.rotation.y = (opts.yaw ?? 0) * Math.PI / 180;
  const model = new Group();
  model.position.set(-pivot[0], -pivot[1], -pivot[2]);
  turn.add(model);
  mirror.add(turn);
  scene.add(mirror);
  scene.updateMatrixWorld(true);

  // Вписываем выступы реальных мешей в рамку UI с запасом в один пиксель.
  const viewProjection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const projected = new Matrix4();
  const point = new Vector3();
  const limitX = 1 - 2 / texture.width;
  const limitY = 1 - 2 / texture.height;
  let extent = 1;

  const materials = new Map<string, ReturnType<typeof blockMaterial>>();
  for (const [i, block] of opts.blocks.entries()) {
    const opacity = block.opacity ?? 1;
    const magic = block.cubeMaterial === 'magic';
    const key = `${block.shape}/${opts.colors[i]}/${opacity}/${magic}`;
    let material = materials.get(key);
    if (!material) {
      material = blockMaterial(block.shape, opts.colors[i], opacity, opts.pattern);
      material.depthWrite = opacity >= 1;
      if (magic) {
        material.emissive.set(0x4868ff);
        material.emissiveIntensity = 0.45;
      }
      materials.set(key, material);
    }
    const mesh = new Mesh(blockGeometry(block.shape), material);
    mesh.matrixAutoUpdate = false;
    setBlockMatrix(mesh.matrix, block);
    model.add(mesh);
    mesh.updateMatrixWorld(true);
    projected.multiplyMatrices(viewProjection, mesh.matrixWorld);
    const positions = mesh.geometry.getAttribute('position');
    for (let j = 0; j < positions.count; j++) {
      point.fromBufferAttribute(positions, j).applyMatrix4(projected);
      extent = Math.max(extent, Math.abs(point.x) / limitX, Math.abs(point.y) / limitY);
    }
  }

  camera.zoom = 1 / extent;
  camera.updateProjectionMatrix();
  try {
    renderPreview(scene, camera, texture.width, texture.height, texture.context, battleGraphics().antialias);
    texture.refresh();
  } finally {
    for (const material of materials.values()) material.dispose();
  }
}

/** Статическая модель. Пропорциональные размеры используют один кадр из общего кэша Phaser. */
export function voxelIcon(scene: Phaser.Scene, x: number, y: number, opts: IconOptions) {
  if (!(hasWebGl ??= webglAvailable()) || !opts.blocks.length) return new VoxelView(scene, x, y, opts);

  const maxSize = Math.max(opts.width, opts.height);
  const scale = RESOLUTION / maxSize;
  const frame: BakedOptions = {
    blocks: opts.blocks, width: Math.round(opts.width / maxSize * RESOLUTION), height: Math.round(opts.height / maxSize * RESOLUTION),
    maxBlockPx: (opts.maxBlockPx ?? 40) / maxSize * RESOLUTION, yaw: opts.yaw ?? 0, pattern: opts.pattern, warm: usesWoodTheme(scene),
    colors: opts.blocks.map((block, i) => opts.colorOf?.(i) ?? (opts.neutral || !block.color ? NEUTRAL_BLOCK : hexToNum(block.color))),
  };
  const key = JSON.stringify([
    frame.width, frame.height, frame.maxBlockPx, frame.yaw, frame.pattern, frame.warm,
    frame.blocks.map((block, i) => [block.shape, block.pos, block.quat ?? block.rot, block.scale ?? 1, block.opacity ?? 1, block.cubeMaterial === 'magic', frame.colors[i]]),
  ]);
  const textures = scene.textures;
  let cache = caches.get(textures);
  if (!cache) {
    cache = new Map();
    caches.set(textures, cache);
  }

  let entry = cache.get(key);
  if (entry) {
    cache.delete(key); // отодвигаем недавно использованную текстуру в конец
  } else {
    const texture = textures.createCanvas(`voxel-icon-${++nextId}`, frame.width, frame.height)!;
    entry = { texture, users: 0 };
    void prepareBlockMaps().then(() => {
      if (texture.key && textures.exists(texture.key)) bake(texture, frame);
    });
  }
  cache.set(key, entry);
  entry.users++;
  const image = scene.add.image(x, y, entry.texture).setScale(1 / scale);
  image.once(Phaser.GameObjects.Events.DESTROY, () => {
    entry.users--;
    trimCache(cache, textures);
  });
  trimCache(cache, textures);
  return image;
}
