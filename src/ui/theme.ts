import type Phaser from 'phaser';
import { battleGraphics, type ArenaTheme } from '../game/battleGraphics';

export const GAME_TITLE = 'CUBER ARENA';
export const GAME_W = 1280;
export const GAME_H = 720;
export const TAB_PANEL_TOP = 122;
export const SCREEN_BOTTOM_MARGIN = 32;
export const SCREEN_CONTENT_BOTTOM = GAME_H - SCREEN_BOTTOM_MARGIN;

/** Цвета сняты со скринов Unity-клиента. */
export const COLOR = {
  title: '#f2b312', // «НОВЫЙ ПРОТИВНИК»
  ink: '#4a2a12', // тёмно-коричневый текст на пергаменте
  inkQuiet: '#8a6a48',
  light: '#e6e2d8', // светлый текст на тёмном фоне
  lightQuiet: '#a9a7a2',
  win: '#3fa535',
  lose: '#b5302c',
  pause: '#1e7be0',

  slotDark: 0x3c3c3e,
  slotDarkBorder: 0x4c4c4f,
  highlight: 0xf2b312,

  // полоски ресурсов (экран паузы)
  hp: 0xc80a0a,
  stamina: 0x00cc14,
  mana: 0x1478c8,
} as const;

/** Цвета блоков по характеристике — как BlockTypeColor в клиенте. */
export const STAT_COLOR = {
  Armor: 0x3a3a3a,
  Strength: 0xd01c1c,
  Dexterity: 0xf2c014,
  Intelligence: 0x1e74d0,
  Stamina: 0x22d022,
  Luck: 0xf07818,
} as const;

export const DEPTH = {
  ui: 10,
  modal: 500,
  tooltip: 1000,
} as const;
export const WOOD = {
  table: '#241a14',
  deep: '#19120e',
  frame: '#3a281e',
  bevel: '#1f140e',
  brass: '#c89b54',
  brassLight: '#e6c37a',
  parchment: '#e0b97a',
  parchmentShade: '#dccaa5',
} as const;

export const WOOD_COLOR = {
  ...COLOR,
  title: '#ffcf4d',
  ink: '#332216',
  inkQuiet: '#6e543e',
  light: '#fff3d6',
  lightQuiet: '#dbc4a2',
  win: '#2b7537',
  lose: '#a62c22',
  slotDark: 0x3a281e,
  slotDarkBorder: 0x9d7443,
  highlight: 0xffcf4d,
} as const;

export const ARENA_FOREGROUND = {
  dark: { text: WOOD_COLOR.light, quiet: WOOD_COLOR.lightQuiet, active: WOOD_COLOR.title, error: '#ff8a7a', divider: 0xe6e2d8 },
  light: { text: '#25282d', quiet: '#494c52', active: '#784911', error: WOOD_COLOR.lose, divider: 0x494c52 },
} as const;

export type ContentSurface = 'parchment' | 'arena';

const ARENA_THEME_KEY = 'screenArenaTheme';

export function setScreenArenaTheme(scene: Phaser.Scene, theme?: ArenaTheme) {
  scene.data.set(ARENA_THEME_KEY, theme);
}

export function screenArenaTheme(scene: Phaser.Scene): ArenaTheme {
  return scene.data?.get(ARENA_THEME_KEY) ?? battleGraphics().arenaTheme;
}

export function surfacePalette(scene: Phaser.Scene, surface: ContentSurface = 'parchment') {
  const dark = surface === 'arena' && screenArenaTheme(scene) === 'dark';
  const base = usesWoodTheme(scene) ? WOOD_COLOR : COLOR;
  return {
    dark,
    ink: dark ? ARENA_FOREGROUND.dark.text : base.ink,
    inkQuiet: dark ? ARENA_FOREGROUND.dark.quiet : base.inkQuiet,
    win: dark ? '#9add9b' : base.win,
    lose: dark ? ARENA_FOREGROUND.dark.error : base.lose,
    divider: dark ? 0xb69877 : 0x6b4a2a,
    iconTone: dark ? 'light' as const : 'dark' as const,
  };
}

export const WOOD_STAT_COLOR = {
  Armor: 0x3a3d42,
  Strength: 0xe03a3a,
  Dexterity: 0xf2c924,
  Intelligence: 0x2e7be8,
  Stamina: 0x34c759,
  Luck: 0xf27e24,
} as const;

const WOOD_THEME_KEY = 'woodTheme';

export function setWoodTheme(scene: Phaser.Scene, enabled: boolean) {
  scene.data.set(WOOD_THEME_KEY, enabled);
}

export function usesWoodTheme(scene: Phaser.Scene) {
  return scene.data?.get(WOOD_THEME_KEY) === true;
}
