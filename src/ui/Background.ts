import type Phaser from 'phaser';
import type { ArenaTheme } from '../game/battleGraphics';
import { ARENA_FLOOR_CELLS, ARENA_SKY_COLOR, arenaFloorSurface } from './arenaFloor';
import { GAME_W, GAME_H } from './theme';

const ARENA_BACKGROUND = { dark: 'arena-background', light: 'arena-background-light' } as const;
const TILE_HALF_W = 47;
const TILE_HALF_H = TILE_HALF_W / 2;

/** Изометрическая проекция того же пола, который лежит на плоскости в 3D. */
export function arenaBackgroundTexture(scene: Phaser.Scene, theme: ArenaTheme = 'dark', viewportWidth?: number): string {
  const width = viewportWidth ?? GAME_W;
  const key = ARENA_BACKGROUND[theme] + (viewportWidth === undefined ? '' : '-viewport');
  const cached = scene.textures.exists(key) ? scene.textures.get(key) as Phaser.Textures.CanvasTexture : undefined;
  if (cached?.width === width) return key;
  const texture = cached?.setSize(width, GAME_H) ?? scene.textures.createCanvas(key, width, GAME_H)!;
  const floor = document.createElement('canvas');
  floor.width = width;
  floor.height = GAME_H;
  const ctx = floor.getContext('2d')!;
  const surface = arenaFloorSurface(theme);
  const pixelsPerTile = surface.width / ARENA_FLOOR_CELLS;
  const dx = TILE_HALF_W / pixelsPerTile;
  const dy = TILE_HALF_H / pixelsPerTile;
  ctx.setTransform(dx, -dy, dx, dy, width / 2 - surface.width * dx, 448);
  ctx.drawImage(surface, 0, 0);
  ctx.resetTransform();

  ctx.globalCompositeOperation = 'destination-in';
  const farFade = ctx.createLinearGradient(0, 145, 0, 488);
  farFade.addColorStop(0, 'transparent');
  farFade.addColorStop(0.26, 'rgba(0,0,0,0.07)');
  farFade.addColorStop(0.62, 'rgba(0,0,0,0.64)');
  farFade.addColorStop(1, '#000');
  ctx.fillStyle = farFade;
  ctx.fillRect(0, 0, width, GAME_H);
  const sideFade = ctx.createLinearGradient(0, 0, width, 0);
  sideFade.addColorStop(0, 'rgba(0,0,0,0.53)');
  sideFade.addColorStop(0.23, '#000');
  sideFade.addColorStop(0.77, '#000');
  sideFade.addColorStop(1, 'rgba(0,0,0,0.53)');
  ctx.fillStyle = sideFade;
  ctx.fillRect(0, 0, width, GAME_H);

  texture.context.fillStyle = `#${ARENA_SKY_COLOR[theme].toString(16).padStart(6, '0')}`;
  texture.context.fillRect(0, 0, width, GAME_H);
  texture.context.drawImage(floor, 0, 0);
  texture.refresh();
  return key;
}
