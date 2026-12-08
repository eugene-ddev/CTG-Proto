import type Phaser from 'phaser';

const CORE_RGB = [255, 221, 151];
const HALO_RGB = [238, 164, 76];
const GOLD_CORE = `rgba(${CORE_RGB.join(',')},1)`;
const GOLD_EDGE = 'rgba(255,214,129,0.87)';
const GOLD_HALO = `rgba(${HALO_RGB.join(',')},0.48)`;
const GOLD_CLEAR = 'rgba(233,149,62,0)';
const ROUND_KEY = 'round-button-glow';
const RECT_KEY = 'rectangular-control-glow';
const GREEN_RECT_KEY = 'rectangular-control-glow-green';
const PAD = 8;
const CORNER = 13;

export function roundSelectionGlow(scene: Phaser.Scene, size: number) {
  if (!scene.textures.exists(ROUND_KEY)) {
    const side = 112;
    const middle = side / 2;
    const texture = scene.textures.createCanvas(ROUND_KEY, side, side)!;
    const ctx = texture.getContext();
    const glow = ctx.createRadialGradient(middle, middle, 0, middle, middle, middle);
    glow.addColorStop(0, GOLD_CORE);
    glow.addColorStop(0.7, GOLD_EDGE);
    glow.addColorStop(0.83, GOLD_HALO);
    glow.addColorStop(1, GOLD_CLEAR);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, side, side);
    texture.refresh();
  }
  return scene.add.image(0, 0, ROUND_KEY).setDisplaySize(size * 1.22, size * 1.22).setVisible(false);
}

export function rectangularGlowTexture(scene: Phaser.Scene, tone: 'gold' | 'green' = 'gold') {
  const key = tone === 'green' ? GREEN_RECT_KEY : RECT_KEY;
  if (!scene.textures.exists(key)) {
    const core = tone === 'green' ? [163, 247, 132] : CORE_RGB;
    const halo = tone === 'green' ? [66, 167, 47] : HALO_RGB;
    const side = 40;
    const radius = 4;
    const flat = side / 2 - PAD - radius;
    const texture = scene.textures.createCanvas(key, side, side)!;
    const ctx = texture.getContext();
    const pixels = ctx.createImageData(side, side);
    for (let py = 0; py < side; py++) {
      for (let px = 0; px < side; px++) {
        const dx = Math.abs(px + 0.5 - side / 2) - flat;
        const dy = Math.abs(py + 0.5 - side / 2) - flat;
        const distance = Math.hypot(Math.max(0, dx), Math.max(0, dy)) + Math.min(0, Math.max(dx, dy)) - radius;
        const fade = Math.max(0, Math.min(1, distance / PAD));
        const i = (py * side + px) * 4;
        core.forEach((value, k) => { pixels.data[i + k] = value + (halo[k] - value) * fade; });
        pixels.data[i + 3] = 224 * (1 - fade) ** 1.8;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    texture.refresh();
  }
  return key;
}

/** Мягкий ореол вокруг прямоугольного контрола. Nine-slice сохраняет ширину свечения. */
export function rectangularSelectionGlow(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
  return scene.add.nineslice(x, y, rectangularGlowTexture(scene), undefined, w + PAD * 2, h + PAD * 2, CORNER, CORNER, CORNER, CORNER)
    .setVisible(false);
}
