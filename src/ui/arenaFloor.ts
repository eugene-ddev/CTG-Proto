import type { ArenaTheme } from '../game/battleGraphics';

export const ARENA_SKY_COLOR = { dark: 0x000000, light: 0xffffff } as const;
export const ARENA_FLOOR_SIZE = 105;
export const ARENA_FLOOR_CELLS = 72;

/** Переопределения цвета отдельных плит по ключу «столбец,ряд», начиная с нуля. */
const TILE_COLORS: Readonly<Record<string, string>> = {};
const surfaces = new Map<ArenaTheme, HTMLCanvasElement>();

/** Небольшой стабильный разброс оттенков плит. */
function arenaTileVariation(column: number, row: number): number {
  const hash = Math.imul(column + 41, 1777) ^ Math.imul(row + 53, 409);
  return (hash & 15) / 3;
}

function arenaTileColor(level: number, light = 1): string {
  const red = Math.round(level * light);
  const green = Math.round((level + 1) * light);
  const blue = Math.round((level + 3) * light);
  return `rgb(${red}, ${green}, ${blue})`;
}

function lightArenaTileColor(variation: number, visibility: number): string {
  const level = Math.round(255 - (46 + variation * 1.7) * visibility);
  return `rgb(${level}, ${level + Math.round(2 * visibility)}, ${level + Math.round(5 * visibility)})`;
}

/** Общий вид пола сверху. Внешние ряды плит растворяются в цвете скайбокса. */
export function arenaFloorSurface(theme: ArenaTheme): HTMLCanvasElement {
  const cached = surfaces.get(theme);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  const size = 2048;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // Сохраняем прежний масштаб 35 / 24 мировых единиц на плиту.
  const cells = ARENA_FLOOR_CELLS;
  const step = size / cells;
  const center = cells / 2;
  const seam = step * 0.0375;
  const bevel = step * 0.027;
  const lightTheme = theme === 'light';
  const falloffX = lightTheme ? 14 : 10;
  const falloffY = lightTheme ? 15 : 11;
  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      const x = column * step;
      const y = row * step;
      const edge = Math.min(column + 0.5, row + 0.5, cells - column - 0.5, cells - row - 0.5);
      const fade = Math.min(1, Math.max(0, (edge - 0.7) / 14));
      const distance = ((column - center) / falloffX) ** 2 + ((row - center) / falloffY) ** 2;
      const light = Math.exp(-distance);
      const variation = arenaTileVariation(column, row);
      const visibility = (0.09 + 0.91 * light) * fade;
      ctx.fillStyle = lightTheme
        ? lightArenaTileColor(variation, visibility)
        : arenaTileColor(3 + 46 * light + variation * (0.25 + 0.75 * light), fade);
      ctx.fillRect(x, y, step + 1, step + 1);
      const painted = TILE_COLORS[`${column},${row}`];
      if (painted) {
        ctx.globalAlpha = fade;
        ctx.fillStyle = painted;
        ctx.fillRect(x, y, step, step);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = lightTheme ? `rgba(99,106,118,${visibility * 0.34})` : 'rgba(0,0,0,0.5)';
      ctx.fillRect(x, y, seam, step);
      ctx.fillRect(x, y, step, seam);
      ctx.fillStyle = lightTheme ? `rgba(255,255,255,${visibility * 0.64})` : `rgba(140,150,164,${0.18 * light * fade})`;
      ctx.fillRect(x + seam, y + seam, bevel, step - seam);
      ctx.fillRect(x + seam, y + seam, step - seam, bevel);
    }
  }
  surfaces.set(theme, canvas);
  return canvas;
}
