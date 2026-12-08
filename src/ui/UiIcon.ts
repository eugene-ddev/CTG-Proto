import type Phaser from 'phaser';

// Силуэты в координатах 48 × 48. Круг и дерево из референса остаются оформлением кнопки.
const paths = {
  right: 'M12 9 Q12 4 17 7 L39 20 Q46 24 39 28 L17 41 Q12 44 12 39 Z',
  close: 'M9 5 Q11 3 14 6 L24 16 L34 6 Q37 3 39 5 L43 9 Q45 11 42 14 L32 24 L42 34 Q45 37 43 39 L39 43 Q37 45 34 42 L24 32 L14 42 Q11 45 9 43 L5 39 Q3 37 6 34 L16 24 L6 14 Q3 11 5 9 Z',
  settings: 'M21 5 H27 Q29 5 29 7 V11 L31 12 L34 9 Q36 7 38 9 L40 11 Q42 13 40 15 L37 18 L38 19 H42 Q44 19 44 21 V27 Q44 29 42 29 H38 L37 31 L40 34 Q42 36 40 38 L38 40 Q36 42 34 40 L31 37 L29 38 V42 Q29 44 27 44 H21 Q19 44 19 42 V38 L17 37 L14 40 Q12 42 10 40 L8 38 Q6 36 8 34 L11 31 L10 29 H6 Q4 29 4 27 V21 Q4 19 6 19 H10 L11 17 L8 14 Q6 12 8 10 L10 8 Q12 6 14 8 L17 11 L19 10 V7 Q19 5 21 5 Z M24 16 A8 8 0 1 1 24 32 A8 8 0 1 1 24 16 Z',
  list: 'M8 6 H12 A3 3 0 0 1 15 9 V13 A3 3 0 0 1 12 16 H8 A3 3 0 0 1 5 13 V9 A3 3 0 0 1 8 6 Z M23 6 H40 A3 3 0 0 1 43 9 V13 A3 3 0 0 1 40 16 H23 A3 3 0 0 1 20 13 V9 A3 3 0 0 1 23 6 Z M8 19 H12 A3 3 0 0 1 15 22 V26 A3 3 0 0 1 12 29 H8 A3 3 0 0 1 5 26 V22 A3 3 0 0 1 8 19 Z M23 19 H40 A3 3 0 0 1 43 22 V26 A3 3 0 0 1 40 29 H23 A3 3 0 0 1 20 26 V22 A3 3 0 0 1 23 19 Z M8 32 H12 A3 3 0 0 1 15 35 V39 A3 3 0 0 1 12 42 H8 A3 3 0 0 1 5 39 V35 A3 3 0 0 1 8 32 Z M23 32 H40 A3 3 0 0 1 43 35 V39 A3 3 0 0 1 40 42 H23 A3 3 0 0 1 20 39 V35 A3 3 0 0 1 23 32 Z',
  info: 'M24 4 A5 5 0 1 1 24 14 A5 5 0 1 1 24 4 Z M24 17 A5 5 0 0 1 29 22 V39 A5 5 0 0 1 19 39 V22 A5 5 0 0 1 24 17 Z',
  check: 'M5 22 L9 18 Q12 15 15 18 L20 23 L34 7 Q37 4 40 7 L44 11 Q46 13 43 16 L23 39 Q20 42 17 39 L5 29 Q1 26 5 22 Z',
  plus: 'M21 6 H27 Q30 6 30 9 V18 H39 Q42 18 42 21 V27 Q42 30 39 30 H30 V39 Q30 42 27 42 H21 Q18 42 18 39 V30 H9 Q6 30 6 27 V21 Q6 18 9 18 H18 V9 Q18 6 21 6 Z',
  minus: 'M9 18 H39 Q42 18 42 21 V27 Q42 30 39 30 H9 Q6 30 6 27 V21 Q6 18 9 18 Z',
  expand: 'M9 5 H19 Q21 5 21 8 V11 Q21 13 19 13 H13 V19 Q13 21 11 21 H8 Q5 21 5 19 V9 Q5 5 9 5 Z',
  collapse: 'M18 5 Q21 5 21 8 V17 Q21 21 17 21 H8 Q5 21 5 18 V15 Q5 13 8 13 H13 V8 Q13 5 15 5 Z',
  character: 'M8 20 C8 11 14 5 24 5 C34 5 40 11 40 20 L42 24 Q43 27 41 29 L39 40 Q38 43 35 43 H13 Q10 43 9 40 L7 29 Q5 27 6 24 Z M12 24 L13 29 L21 31 V26 Z M36 24 L27 26 V31 L35 29 Z',
  blueprint: 'M13 5 H37 Q41 5 41 10 V34 H18 Q12 34 12 40 H9 Q6 40 6 37 V12 Q6 5 13 5 Z M15 12 V26 H33 V12 Z M19 16 H29 V22 H19 Z M19 38 H41 V40 Q41 44 37 44 H18 Q15 44 15 41 Q15 38 19 38 Z',
  rating: 'M13 6 H35 Q38 6 38 9 H43 Q45 9 45 12 C45 23 40 27 33 27 Q31 31 28 32 V36 H34 Q37 36 37 39 V42 H11 V39 Q11 36 14 36 H20 V32 Q17 31 15 27 C8 27 3 23 3 12 Q3 9 5 9 H10 Q10 6 13 6 Z M8 14 Q8 21 13 22 L11 14 Z M40 14 H37 L35 22 Q40 21 40 14 Z',
  journal: 'M13 5 H36 Q41 5 41 10 V38 Q41 43 36 43 H13 Q8 43 8 38 V10 Q8 5 13 5 Z M16 11 V37 H19 V11 Z M24 14 V18 H35 V14 Z M24 22 V26 H35 V22 Z M24 30 V34 H32 V30 Z',
} as const;

export type UiIconName = keyof typeof paths | 'left';
export type UiIconTone = 'light' | 'dark';

const PALETTES = {
  light: { top: '#fffaf0', bottom: '#ecd09b', outline: '#452713' },
  dark: { top: '#694329', bottom: '#3e2416', outline: '#2b190e' },
} as const;

const SIZE = 48;
const SCALE = 2;

export function uiIconTexture(scene: Phaser.Scene, name: UiIconName, tone: UiIconTone) {
  const key = `ui-icon-${name}-${tone}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, SIZE * SCALE, SIZE * SCALE)!;
  const ctx = texture.getContext();
  ctx.scale(SCALE, SCALE);
  const path = new Path2D(paths[name === 'left' ? 'right' : name]);
  const { top, bottom, outline } = PALETTES[tone];
  const fill = ctx.createLinearGradient(0, 5, 0, 43);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);
  ctx.fillStyle = fill;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';

  if (name === 'left') {
    ctx.translate(SIZE, 0);
    ctx.scale(-1, 1);
  }
  const count = name === 'expand' || name === 'collapse' ? 4 : 1;
  for (let i = 0; i < count; i++) {
    ctx.stroke(path);
    ctx.fill(path, 'evenodd');
    ctx.translate(SIZE, 0);
    ctx.rotate(Math.PI / 2);
  }
  texture.refresh();
  return key;
}

/** Пиктограмма на прозрачном фоне, центр в (0, 0). */
export function uiIcon(scene: Phaser.Scene, name: UiIconName, tone: UiIconTone, size: number) {
  return scene.add.image(0, 0, uiIconTexture(scene, name, tone)).setDisplaySize(size, size);
}
