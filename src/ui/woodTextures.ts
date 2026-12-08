import type Phaser from 'phaser';
import { WOOD } from './theme';
import tableUrl from '../assets/ui-wood/bg-wood-table.jpg?url';

const artwork = import.meta.glob('../assets/ui-wood/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export const WOOD_TEX = {
  table: 'bg-wood-table',
  card: 'panel-wood-parchment',
  cardFrame: 'panel-wood-frame-overlay',
  paperTile: 'wood-paper-tile',
  slotPaper: 'wood-slot-paper',
  frame: 'wood-frame',
  framedParchment: 'wood-framed-parchment',
  parchment: 'wood-parchment',
  recess: 'wood-recess',
  slot: 'slot-wood-1',
  sideSlot: 'slot-wood-2',
  medallion: 'medallion-brass',
  victory: 'banner-victory-gold',
  versus: 'versus-blood-brush',
  leather: 'wood-leather',
} as const;

export type ButtonVariant = 'brown' | 'beige' | 'wood' | 'success' | 'danger';

export function preloadWoodTable(scene: Phaser.Scene) {
  if (!scene.textures.exists(WOOD_TEX.table)) scene.load.image(WOOD_TEX.table, tableUrl);
}

export function preloadWoodTextures(scene: Phaser.Scene) {
  for (const [path, url] of Object.entries(artwork)) {
    const key = path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'));
    if (!scene.textures.exists(key)) scene.load.image(key, url);
  }
}

export function woodButtonTexture(variant: ButtonVariant, aspect: number) {
  switch (variant) {
    case 'brown': return aspect >= 3.15 ? 'btn-gold-wide' : 'btn-gold';
    case 'wood': return aspect >= 3.15 ? 'btn-wood-wide' : 'btn-wood';
    case 'success': return 'btn-emerald';
    case 'beige': return 'wood-button-beige';
    case 'danger': return 'wood-button-danger';
  }
}

/** Размер бортика измеряется в пикселях оригинального арта. */
export function resizeWoodSlice(
  slice: Phaser.GameObjects.NineSlice, w: number, h: number, edges: readonly [number, number, number, number], maxScale: number,
) {
  const [left, right, top, bottom] = edges;
  const scale = Math.min(maxScale, w / (left + right + 10), h / (top + bottom + 10));
  slice.setSlices(w / scale, h / scale, left, right, top, bottom);
  return slice.setScale(scale);
}

export function woodCard(scene: Phaser.Scene, w: number, h: number, borderScale = 0.39) {
  const edges = [112, 112, 82, 81] as const;
  const frame = scene.add.nineslice(0, 0, WOOD_TEX.cardFrame, undefined, w, h, ...edges).setOrigin(0, 0);
  resizeWoodSlice(frame, w, h, edges, borderScale);
  const inset = frame.scaleX * 43;
  const paper = scene.add.tileSprite(inset, inset, w - inset * 2, h - inset * 2, WOOD_TEX.paperTile).setOrigin(0, 0);
  return scene.add.container(0, 0, [paper, frame]);
}

const MATERIAL_SIZE = 64;
const PANEL_BORDER = 12;
const MATERIAL_PANEL_SIZE = MATERIAL_SIZE + PANEL_BORDER * 2;
export const WOOD_FRAME_BORDER = 17;

/** Убирает широкие тени из исходника и сводит края для повторения фактуры. */
function materialTile(
  source: CanvasImageSource, crop: readonly [number, number, number, number],
  rgb: readonly [number, number, number], strength: number, width = MATERIAL_SIZE, height = MATERIAL_SIZE,
) {
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = height;
  const ctx = tile.getContext('2d')!;
  ctx.drawImage(source, ...crop, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  // Размытая копия с продолжением краёв, чтобы фильтр не смешивал фактуру с прозрачностью.
  const [sx, sy, sw, sh] = crop;
  const dx = 10 * sw / width;
  const dy = 10 * sh / height;
  ctx.clearRect(0, 0, width, height);
  ctx.filter = 'blur(6px)';
  ctx.drawImage(source, sx - dx, sy - dy, sw + dx * 2, sh + dy * 2, -10, -10, width + 20, height + 20);
  const blurred = ctx.getImageData(0, 0, width, height).data;
  const luma = (data: Uint8ClampedArray, i: number) => data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
  const grain = new Float32Array(width * height);
  for (let i = 0; i < grain.length; i++) grain[i] = luma(image.data, i * 4) - luma(blurred, i * 4);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const weight = (p: number, size: number) => Math.min(1, Math.min(p, size - 1 - p) / 12);
  const sample = (x: number, y: number) => grain[(y % height) * width + x % width];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const horizontal = (row: number) => mix(sample(x + width / 2, row), sample(x, row), weight(x, width));
      const value = strength * mix(horizontal(y + height / 2), horizontal(y), weight(y, height));
      const i = (y * width + x) * 4;
      rgb.forEach((base, channel) => { image.data[i + channel] = base + value; });
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return tile;
}

function materialPattern(ctx: CanvasRenderingContext2D, tile: HTMLCanvasElement, inset = PANEL_BORDER) {
  const pattern = ctx.createPattern(tile, 'repeat')!;
  pattern.setTransform(new DOMMatrix().translate(inset, inset));
  return pattern;
}

/** Рейки из основной панели, состыкованные под 45° без латунных уголков. */
function drawWoodRails(ctx: CanvasRenderingContext2D, card: HTMLImageElement, w: number, h: number, edge: number, radius: number) {
  type Rect = readonly [number, number, number, number];
  const rails: ReadonlyArray<{ source: Rect; dest: Rect; points: ReadonlyArray<readonly [number, number]> }> = [
    { source: [85, 12, 295, 31], dest: [0, 0, w, edge], points: [[0, 0], [w, 0], [w - edge, edge], [edge, edge]] },
    { source: [85, 276, 295, 29], dest: [0, h - edge, w, edge], points: [[edge, h - edge], [w - edge, h - edge], [w, h], [0, h]] },
    { source: [13, 86, 30, 144], dest: [0, 0, edge, h], points: [[0, 0], [edge, edge], [edge, h - edge], [0, h]] },
    { source: [423, 86, 30, 144], dest: [w - edge, 0, edge, h], points: [[w, 0], [w - edge, edge], [w - edge, h - edge], [w, h]] },
  ];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, radius);
  ctx.clip();
  for (const { source, dest, points } of rails) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(card, ...source, ...dest);
    ctx.restore();
  }
  ctx.restore();
}

function drawInsetShadow(ctx: CanvasRenderingContext2D, w: number, h: number, edge: number) {
  const right = w - edge;
  const bottom = h - edge;
  const depth = WOOD_FRAME_BORDER - edge;
  const bands = [
    { rect: [edge, edge, right - edge, depth], line: [0, edge, 0, edge + depth], alpha: 0.62 },
    { rect: [edge, bottom - depth, right - edge, depth], line: [0, bottom, 0, bottom - depth], alpha: 0.42 },
    { rect: [edge, edge, depth, bottom - edge], line: [edge, 0, edge + depth, 0], alpha: 0.48 },
    { rect: [right - depth, edge, depth, bottom - edge], line: [right, 0, right - depth, 0], alpha: 0.48 },
  ] as const;
  for (const { rect: [x, y, width, height], line: [x0, y0, x1, y1], alpha } of bands) {
    const shadow = ctx.createLinearGradient(x0, y0, x1, y1);
    shadow.addColorStop(0, `rgba(15,7,3,${alpha})`);
    shadow.addColorStop(1, 'rgba(15,7,3,0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(x, y, width, height);
  }
}

export function registerWoodTextures(scene: Phaser.Scene) {
  function texture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    if (scene.textures.exists(key)) return;
    const canvas = scene.textures.createCanvas(key, w, h);
    if (!canvas) return;
    draw(canvas.getContext());
    canvas.refresh();
  }

  const card = scene.textures.get(WOOD_TEX.card).getSourceImage() as HTMLImageElement;
  const paperTile = materialTile(card, [104, 85, 235, 137], [224, 185, 122], 0.85);
  const slotPaper = materialTile(card, [104, 85, 235, 137], [215, 181, 132], 0.95);
  const leather = materialTile(card, [103, 91, 158, 118], [128, 77, 47], 0.85);
  texture(WOOD_TEX.paperTile, MATERIAL_SIZE, MATERIAL_SIZE, (ctx) => ctx.drawImage(paperTile, 0, 0));
  texture(WOOD_TEX.slotPaper, MATERIAL_SIZE, MATERIAL_SIZE, (ctx) => ctx.drawImage(slotPaper, 0, 0));
  texture(WOOD_TEX.cardFrame, card.width, card.height, (ctx) => {
    ctx.drawImage(card, 0, 0);
    const frame = ctx.getImageData(0, 0, card.width, card.height);
    // Углы, рамка и тени по периметру лежат поверх бумаги одним слоем на всю панель.
    for (let y = 48; y < card.height - 48; y++) {
      for (let x = 48; x < card.width - 48; x++) {
        const distance = Math.min(x - 48, y - 48, card.width - 49 - x, card.height - 49 - y);
        const fade = Math.max(0, 1 - distance / 43);
        const i = (y * card.width + x) * 4;
        frame.data[i + 3] *= fade * fade;
      }
    }
    ctx.putImageData(frame, 0, 0);
  });
  const w = MATERIAL_PANEL_SIZE;
  const frameSize = MATERIAL_SIZE + WOOD_FRAME_BORDER * 2;
  for (const key of [WOOD_TEX.frame, WOOD_TEX.framedParchment]) {
    texture(key, frameSize, frameSize, (ctx) => {
      const fill = key === WOOD_TEX.frame ? WOOD.frame : materialPattern(ctx, paperTile, WOOD_FRAME_BORDER);
      rectangle(ctx, 0, 0, frameSize, frameSize, 9, fill);
      drawWoodRails(ctx, card, frameSize, frameSize, 9, 9);
      drawInsetShadow(ctx, frameSize, frameSize, 9);
    });
  }
  texture(WOOD_TEX.parchment, w, w, (ctx) => {
    rectangle(ctx, 1, 1, w - 2, w - 2, 4, materialPattern(ctx, paperTile), 'rgba(126,82,42,0.42)');
  });
  texture(WOOD_TEX.recess, w, w, (ctx) => {
    ctx.beginPath();
    ctx.roundRect(1, 1, w - 2, w - 2, 4);
    ctx.clip();
    ctx.fillStyle = materialPattern(ctx, paperTile);
    ctx.fillRect(0, 0, w, w);
    ctx.fillStyle = 'rgba(94,57,25,0.11)';
    ctx.fillRect(0, 0, w, w);
    const upperShadow = ctx.createLinearGradient(0, 1, 0, 10);
    upperShadow.addColorStop(0, 'rgba(87,48,20,0.50)');
    upperShadow.addColorStop(1, 'rgba(87,48,20,0)');
    ctx.fillStyle = upperShadow;
    ctx.fillRect(0, 1, w, 9);
    ctx.strokeStyle = 'rgba(253,223,171,0.58)';
    ctx.beginPath();
    ctx.moveTo(4, w - 1.5);
    ctx.lineTo(w - 4, w - 1.5);
    ctx.stroke();
  });
  texture(WOOD_TEX.leather, w, w, (ctx) => {
    rectangle(ctx, 0, 0, w, w, 10, '#29170e');
    rectangle(ctx, 2, 2, w - 4, w - 4, 8, materialPattern(ctx, leather), '#4f2a18');
    ctx.setLineDash([3, 2]);
    rectangle(ctx, 6, 6, w - 12, w - 12, 6, materialPattern(ctx, leather), '#d39a65');
    ctx.setLineDash([]);
  });
  const gold = scene.textures.get('btn-gold');
  const source = gold.getSourceImage() as HTMLImageElement;
  // Пергамент и опасное действие используют ту же фаску, что и золотая кнопка.
  for (const variant of ['beige', 'danger'] as const) {
    texture(woodButtonTexture(variant, 1), source.width, source.height, (ctx) => {
      ctx.drawImage(source, 0, 0);
      const pixels = ctx.getImageData(0, 0, source.width, source.height);
      const data = pixels.data;
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        const light = data[i] * 0.35 + data[i + 1] * 0.51 + data[i + 2] * 0.14;
        data[i] = variant === 'beige' ? 38 + light : 40 + light * 0.77;
        data[i + 1] = variant === 'beige' ? 26 + light * 0.95 : 10 + light * 0.27;
        data[i + 2] = variant === 'beige' ? 24 + light * 0.84 : 9 + light * 0.22;
      }
      ctx.putImageData(pixels, 0, 0);
    });
  }
}

function rectangle(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient | CanvasPattern, stroke?: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  paint(ctx, fill, stroke);
}

function paint(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient | CanvasPattern, stroke?: string) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
