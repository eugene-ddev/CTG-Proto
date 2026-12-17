import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { FONT } from './fonts';
import { text } from './text';
import { WOOD_COLOR, usesWoodTheme } from './theme';
import { TEX } from './textures';
import { resizeWoodSlice, woodButtonTexture, type ButtonVariant } from './woodTextures';

const WOOD_BUTTON_EDGES = [42, 42, 37, 44] as const;
const CARVED_BUTTON_EDGES = [62, 62, 40, 44] as const;
const WIDE_CARVED_BUTTON_EDGES = [82, 82, 38, 44] as const;
const LABEL_Y = -2;
const EDGE_SHINE_KEY = 'button-edge-shine';
const EDGE_SHINE_INSET = 8;
const EDGE_SHINE_OVERSHOOT = 5;
type ButtonIcon = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;

function buttonEdgeShine(scene: Phaser.Scene, width: number, height: number) {
  if (!scene.textures.exists(EDGE_SHINE_KEY)) {
    const texture = scene.textures.createCanvas(EDGE_SHINE_KEY, 96, 12)!;
    const ctx = texture.getContext();
    ctx.translate(48, 6);
    ctx.scale(48, 6);
    const shine = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shine.addColorStop(0, 'rgba(255, 249, 203, 0.98)');
    shine.addColorStop(0.38, 'rgba(255, 227, 144, 0.77)');
    shine.addColorStop(0.72, 'rgba(255, 185, 71, 0.32)');
    shine.addColorStop(1, 'rgba(255, 185, 71, 0)');
    ctx.fillStyle = shine;
    ctx.fillRect(-1, -1, 2, 2);
    texture.refresh();
  }
  const gleamWidth = width * 0.34;
  const top = scene.add.image(0, -height * 0.33, EDGE_SHINE_KEY).setDisplaySize(gleamWidth, 8);
  const bottom = scene.add.image(0, height * 0.33, EDGE_SHINE_KEY).setDisplaySize(gleamWidth, 7).setAlpha(0.76);
  return scene.add.container(0, 0, [top, bottom]).setSize(gleamWidth, height);
}

export interface ButtonOpts {
  /** brown — главное действие, beige — второстепенное. */
  variant?: ButtonVariant;
  width?: number;
  height?: number;
  size?: number;
  hoverScale?: number;
  /** Блик вдоль граней виден, пока кнопка доступна. */
  edgeShine?: boolean;
  /** Иконка рисуется вокруг (0, 0), центра фона кнопки. */
  icon?: ButtonIcon;
  onClick?: () => void;
}

/** Кнопка с нажатым состоянием. Центр в (x, y). */
export class Button extends Phaser.GameObjects.Container {
  private readonly normal: Phaser.GameObjects.NineSlice;
  private readonly pressed: Phaser.GameObjects.NineSlice;
  private readonly edgeShine?: Phaser.GameObjects.Container;
  private edgeShineTween?: Phaser.Tweens.Tween;
  private readonly label: Phaser.GameObjects.Text;
  private readonly labelSize: number;
  private readonly wood: boolean;
  private readonly icon?: ButtonIcon;
  private readonly iconScaleY: number;
  private readonly hoverScale: number;
  /** Зона нажатия — для подсказок поверх кнопки. */
  readonly hit: Phaser.GameObjects.Zone;
  private enabled = true;
  private onClick?: () => void;

  constructor(scene: Phaser.Scene, x: number, y: number, caption: string, opts: ButtonOpts = {}) {
    super(scene, x, y);
    const variant = opts.variant ?? 'brown';
    const w = opts.width ?? 220;
    const h = opts.height ?? 56;
    this.onClick = opts.onClick;
    this.wood = usesWoodTheme(scene);
    this.icon = opts.icon;
    this.iconScaleY = opts.icon?.scaleY ?? 1;
    this.hoverScale = opts.hoverScale ?? 1.04;

    const [normal, pressed] = this.textures(variant, w / h);
    const corner = this.wood ? 10 : 12;
    this.normal = scene.add.nineslice(0, 0, normal, undefined, w, h, corner, corner, 10, this.wood ? 12 : 14);
    this.pressed = scene.add.nineslice(0, 2, pressed, undefined, w, h - 4, corner, corner, 10, this.wood ? 12 : 10).setVisible(false);
    this.labelSize = opts.size ?? Math.round(h * (this.wood ? 0.34 : 0.5));
    this.label = text(scene, 0, LABEL_Y, '', {
      kind: this.wood ? 'body' : 'display',
      size: this.labelSize,
      weight: this.wood ? 700 : undefined,
    }).setOrigin(0.5);
    if (this.wood) this.label.setFontFamily(FONT.body);
    this.hit = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
    this.add([this.normal, this.pressed]);
    if (opts.edgeShine) {
      this.edgeShine = buttonEdgeShine(scene, w, h);
      this.add(this.edgeShine);
      this.once(Phaser.GameObjects.Events.DESTROY, () => this.edgeShineTween?.remove());
    }
    this.add(this.label);
    if (this.icon) this.add(this.icon.setPosition(this.normal.x, this.normal.y));
    this.add(this.hit);
    this.setSize(w, h);
    this.setCaption(caption);
    this.setVariant(variant);

    this.hit.on('pointerover', () => this.enabled && this.hover(true));
    this.hit.on('pointerout', () => {
      this.press(false);
      this.hover(false);
    });
    this.hit.on('pointerdown', () => this.enabled && this.press(true));
    this.hit.on('pointerup', () => {
      if (isDragRelease(this.scene)) return this.press(false);
      if (!this.enabled || !this.pressed.visible) return;
      this.press(false);
      this.onClick?.();
    });
    scene.add.existing(this);
    this.updateEdgeShine();
  }

  setCaption(caption: string) {
    const icon = caption.length === 1;
    const maxSize = this.wood ? this.height * (icon ? 0.57 : 0.34) : this.labelSize;
    const size = Math.max(1, Math.floor(Math.min(this.labelSize, maxSize)));
    this.label.setText(caption.toUpperCase()).setFontSize(size);
    const padding = icon ? this.width * 0.18 : Math.min(this.width * 0.21, this.height * 0.68);
    const available = Math.max(1, this.width - padding * 2);
    if (this.wood && this.label.width > available) this.label.setFontSize(Math.max(1, Math.floor(size * available / this.label.width)));
    return this;
  }

  setVariant(variant: ButtonVariant) {
    const [normal, pressed] = this.textures(variant, this.width / this.height);
    this.normal.setTexture(normal);
    this.pressed.setTexture(pressed);
    if (this.wood) {
      const edges = normal === 'btn-wood-wide' ? WIDE_CARVED_BUTTON_EDGES : normal === 'btn-wood' ? CARVED_BUTTON_EDGES : WOOD_BUTTON_EDGES;
      resizeWoodSlice(this.normal, this.width, this.height, edges, 0.52);
      resizeWoodSlice(this.pressed, this.width, this.height - 4, edges, 0.52).setTint(0xcfbca1);
      const lightLabel = variant === 'wood' || variant === 'danger';
      this.label.setColor(lightLabel ? WOOD_COLOR.light : WOOD_COLOR.ink)
        .setShadow(0, lightLabel ? 1 : 0, '#211309', lightLabel ? 1 : 0);
    }
    return this;
  }

  setOnClick(fn: () => void) {
    this.onClick = fn;
    return this;
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.setAlpha(enabled ? 1 : 0.45);
    if (this.hit.input) this.hit.input.cursor = enabled ? 'pointer' : 'default';
    this.updateEdgeShine();
    return this;
  }

  private updateEdgeShine() {
    const shine = this.edgeShine;
    if (!shine) return;
    shine.setVisible(this.enabled && !this.pressed.visible);
    if (!this.enabled) {
      this.edgeShineTween?.remove();
      this.edgeShineTween = undefined;
    } else if (!this.edgeShineTween) {
      const end = (this.width + shine.width) / 2 + EDGE_SHINE_OVERSHOOT;
      shine.setX(-end);
      this.clipEdgeShine(shine);
      this.edgeShineTween = this.scene.tweens.add({
        targets: shine, x: end, duration: 1450, ease: 'Sine.easeInOut', yoyo: true, repeat: -1,
        onUpdate: () => this.clipEdgeShine(shine),
      });
    }
  }

  private clipEdgeShine(shine: Phaser.GameObjects.Container) {
    const railEnd = this.width / 2 - EDGE_SHINE_INSET;
    const beamStart = shine.x - shine.width / 2;
    // Обрезаем оба блика в координатах исходной текстуры.
    for (const beam of shine.list as Phaser.GameObjects.Image[]) {
      const left = Math.max(0, (-railEnd - beamStart) / beam.scaleX);
      const right = Math.min(beam.width, (railEnd - beamStart) / beam.scaleX);
      beam.setVisible(right > left);
      if (beam.visible) beam.setCrop(left, 0, right - left, beam.height);
    }
  }

  private press(on: boolean) {
    this.normal.setVisible(!on);
    this.pressed.setVisible(on);
    this.edgeShine?.setVisible(!on && this.enabled);
    this.label.setY(on ? 0 : LABEL_Y);
    if (this.icon) {
      const background = on ? this.pressed : this.normal;
      const scaleY = background.displayHeight / this.normal.displayHeight;
      this.icon.setScale(this.icon.scaleX, this.iconScaleY * scaleY).setPosition(background.x, background.y);
    }
  }

  private textures(variant: ButtonVariant, aspect: number) {
    if (this.wood) {
      const key = woodButtonTexture(variant, aspect);
      return [key, key];
    }
    return variant === 'brown' ? [TEX.btnBrown, TEX.btnBrownPressed] : [TEX.btnBeige, TEX.btnBeigePressed];
  }

  private hover(on: boolean) {
    this.scene.tweens.add({ targets: this, scale: on ? this.hoverScale : 1, duration: 90 });
  }
}
