import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { roundSelectionGlow } from './SelectionGlow';
import { WOOD_TEX } from './woodTextures';

export type RoundButtonStyle = 'bezel' | 'castBrass' | 'rivetedWood';

const SIZE = 112;
const center = SIZE / 2;

function buttonTexture(scene: Phaser.Scene, style: RoundButtonStyle) {
  const key = `round-button-${style}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, SIZE, SIZE)!;
  const ctx = texture.getContext();
  const wood = style === 'rivetedWood';
  const cast = style === 'castBrass';
  const disk = (radius: number, x = center, y = center) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  };

  const rim = ctx.createLinearGradient(22, 8, 84, 104);
  const rimColors = wood ? ['#b8946b', '#735338', '#493021', '#866247'] : ['#f3d49a', '#a47845', '#d2a167', '#714825'];
  rimColors.forEach((color, i) => rim.addColorStop(i / 3, color));
  disk(50, center, center + 3);
  ctx.fillStyle = '#21130d';
  ctx.fill();
  disk(50);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.strokeStyle = wood ? '#ab8055' : '#dbb076';
  ctx.lineWidth = 2;
  ctx.stroke();

  const radius = cast ? 40 : wood ? 36 : 37;
  const face = ctx.createRadialGradient(48, 39, 3, center, center, radius);
  const faceColors = cast ? ['#f6d8a1', '#d1a063', '#9c672f'] : ['#694b36', '#4b3225', '#35231a'];
  faceColors.forEach((color, i) => face.addColorStop(i / 2, color));
  disk(radius);
  ctx.fillStyle = face;
  ctx.fill();
  if (wood) {
    ctx.save();
    ctx.clip();
    const grain = scene.textures.get(WOOD_TEX.table).getSourceImage() as HTMLImageElement;
    ctx.globalAlpha = 0.42;
    ctx.drawImage(grain, center - 130, center - 73, 260, 146);
    ctx.restore();
  }
  ctx.strokeStyle = cast ? '#f5cb90' : '#53341f';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  if (wood) {
    for (const x of [13, SIZE - 13]) {
      disk(3.1, x, center);
      ctx.fillStyle = '#d1a165';
      ctx.fill();
      disk(1.2, x - 0.6, center - 0.7);
      ctx.fillStyle = '#f9dc9e';
      ctx.fill();
    }
  }
  texture.refresh();
  return key;
}

export class RoundIconButton extends Phaser.GameObjects.Container {
  readonly hit: Phaser.GameObjects.Zone;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: {
    style: RoundButtonStyle;
    size: number;
    icon: Phaser.GameObjects.GameObject;
    selected?: boolean;
    onClick: () => void;
    onHold?: () => void;
  }) {
    super(scene, x, y);
    const { size, style } = opts;
    const glow = roundSelectionGlow(scene, size).setVisible(!!opts.selected);
    const face = scene.add.image(0, 0, buttonTexture(scene, style)).setDisplaySize(size, size);
    this.hit = scene.add.zone(0, 0, size, size).setInteractive(new Phaser.Geom.Circle(size / 2, size / 2, size / 2), Phaser.Geom.Circle.Contains);
    if (this.hit.input) this.hit.input.cursor = 'pointer';
    let press: ReturnType<typeof setTimeout> | undefined;
    let pointerId: number | undefined;
    let held = false;
    const cancel = () => {
      clearTimeout(press);
      press = undefined;
      pointerId = undefined;
      face.setY(0);
    };
    this.hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (pointerId !== undefined || !p.leftButtonDown()) return;
      pointerId = p.id;
      held = false;
      face.setY(1);
      if (opts.onHold) press = setTimeout(() => { held = true; opts.onHold?.(); }, 500);
    });
    this.hit.on('pointerover', () => glow.setVisible(true));
    this.hit.on('pointerout', () => { cancel(); glow.setVisible(!!opts.selected); });
    this.hit.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (pointerId !== p.id) return;
      cancel();
      if (!held && !isDragRelease(scene)) opts.onClick();
    });
    this.once(Phaser.GameObjects.Events.DESTROY, cancel);
    this.add([glow, face, opts.icon, this.hit]);
    this.setSize(size, size);
    scene.add.existing(this);
  }
}
