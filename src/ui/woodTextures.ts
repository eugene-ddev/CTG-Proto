import type Phaser from 'phaser';
import { WOOD } from './theme';
import tableUrl from '../assets/ui-wood/bg-wood-table.jpg?url';

const artwork = import.meta.glob('../assets/ui-wood/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export const WOOD_TEX = {
  table: 'bg-wood-table',
  card: 'panel-wood-parchment',
  frame: 'wood-frame',
  parchment: 'wood-parchment',
  recess: 'wood-recess',
  slot: 'slot-wood-1',
  sideSlot: 'slot-wood-2',
  medallion: 'medallion-brass',
  victory: 'banner-victory-gold',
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
  const slice = scene.add.nineslice(0, 0, WOOD_TEX.card, undefined, w, h, ...edges).setOrigin(0, 0);
  return resizeWoodSlice(slice, w, h, edges, borderScale);
}

export function registerWoodTextures(scene: Phaser.Scene) {
  function texture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    if (scene.textures.exists(key)) return;
    const canvas = scene.textures.createCanvas(key, w, h);
    if (!canvas) return;
    draw(canvas.getContext());
    canvas.refresh();
  }

  texture(WOOD_TEX.frame, 80, 80, (ctx) => {
    rectangle(ctx, 0, 0, 80, 80, 11, WOOD.bevel);
    rectangle(ctx, 1.5, 1.5, 77, 75, 9, WOOD.frame, '#977046');
    rectangle(ctx, 5, 5, 70, 68, 7, '#4a3324', '#20140e');
    for (const x of [8, 72]) {
      for (const y of [8, 70]) {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = WOOD.brassLight;
        ctx.fill();
      }
    }
  });
  texture(WOOD_TEX.parchment, 64, 64, (ctx) => {
    rectangle(ctx, 0.75, 0.75, 62.5, 62.5, 5, WOOD.parchment, '#af8d5d');
    rectangle(ctx, 3, 3, 58, 58, 4, WOOD.parchment, '#f8ebd0');
  });
  texture(WOOD_TEX.recess, 64, 64, (ctx) => {
    rectangle(ctx, 1, 1, 62, 62, 7, '#b39268', '#a17b52');
    rectangle(ctx, 3, 4, 58, 56, 5, WOOD.parchmentShade, '#eddcbb');
  });
  texture(WOOD_TEX.leather, 80, 80, (ctx) => {
    rectangle(ctx, 0, 0, 80, 80, 10, '#29170e');
    rectangle(ctx, 2, 2, 76, 76, 8, '#704328', '#4f2a18');
    ctx.setLineDash([3, 2]);
    rectangle(ctx, 6, 6, 68, 68, 6, '#865536', '#d39a65');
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

function rectangle(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, stroke?: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  paint(ctx, fill, stroke);
}

function paint(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, stroke?: string) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
