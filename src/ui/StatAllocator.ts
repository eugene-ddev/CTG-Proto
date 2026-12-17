import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { STATS, type Stat } from '../data/types';
import { STAT_LABEL } from '../data/labels';
import { emptyCounts, totalCount, type StatCounts } from '../core/stats';
import { Button } from './Button';
import { statCube } from './StatCube';
import { text } from './text';
import { STAT_COLOR, WOOD_STAT_COLOR, surfacePalette, usesWoodTheme, type ContentSurface } from './theme';
import { uiIcon } from './UiIcon';

export interface StatAllocatorOpts {
  surface?: ContentSurface;
  /** Сколько кубов распределить — число блоков чертежа. */
  total: number;
  initial: StatCounts;
  /** Ниже этого значения ползунок не опускается (уже поставленные кубы характеристики). */
  minOf?: (s: Stat) => number;
  canPickBrush?: (s: Stat) => boolean;
  onChange?: (counts: StatCounts) => void;
  onBrush?: (s: Stat | null) => void;
}

const ROW_H = 32;

/**
 * Распределение кубов персонажа по 6 характеристикам: ползунок, −/+ и число на строку.
 * Клик по названию выбирает цвет вручную (повторный клик — снова «авто»).
 * Левый верхний угол в (x, y), ширина w.
 */
export class StatAllocator extends Phaser.GameObjects.Container {
  private counts: StatCounts;
  /** Цвет, выбранный вручную; null — «авто», цвет берётся из ползунков. */
  private brush: Stat | null = null;
  private readonly rows = new Map<Stat, {
    bg: Phaser.GameObjects.Rectangle;
    fill: Phaser.GameObjects.Graphics;
    knob: Phaser.GameObjects.Graphics;
    value: Phaser.GameObjects.Text;
    minus: Button;
    plus: Button;
  }>();
  private readonly header: Phaser.GameObjects.Text;
  private readonly trackX: number;
  private readonly trackW: number;
  private readonly palette: ReturnType<typeof surfacePalette>;
  private readonly colors: Record<Stat, number>;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, private readonly opts: StatAllocatorOpts) {
    super(scene, x, y);
    const wood = usesWoodTheme(scene);
    this.colors = wood ? WOOD_STAT_COLOR : STAT_COLOR;
    this.palette = surfacePalette(scene, opts.surface);
    this.counts = { ...emptyCounts(), ...opts.initial };
    this.header = text(scene, 0, 0, '', { size: 12, color: this.palette.inkQuiet, letterSpacing: 1 });
    this.add(this.header);

    this.trackX = wood ? 151 : 124;
    this.trackW = w - this.trackX - 64;
    STATS.forEach((s, i) => {
      const ry = 22 + i * ROW_H;
      const bg = scene.add.rectangle(-4, ry - 3, w + 8, ROW_H - 2, 0xffffff, 0).setOrigin(0).setStrokeStyle(2, 0x4a2a12, 0);
      const pick = scene.add.zone(-4, ry - 3, this.trackX - 31, ROW_H - 2).setOrigin(0).setInteractive({ useHandCursor: true });
      pick.on('pointerup', () => !isDragRelease(this.scene) && this.setBrush(this.brush === s ? null : s));
      const sw = statCube(scene, 9, ry + 13, 16, s, opts.surface);
      const label = text(scene, 22, ry + 13, STAT_LABEL[s], { size: 12, color: this.palette.ink }).setOrigin(0, 0.5);
      const minus = this.stepButton(this.trackX - 21, ry + 13, 'minus', () => this.set(s, this.counts[s] - 1));
      const track = scene.add.graphics();
      track.fillStyle(0x4a2f20).fillRoundedRect(this.trackX - 7, ry + 7, this.trackW + 14, 12, 6);
      track.lineStyle(1, 0x9c6c3d).strokeRoundedRect(this.trackX - 7, ry + 7, this.trackW + 14, 12, 6);
      const fill = scene.add.graphics({ x: this.trackX, y: ry + 10 });
      const knob = scene.add.graphics({ x: this.trackX, y: ry + 13 });
      knob.fillStyle(0x3f291b).fillRoundedRect(-7, -10, 14, 20, 4);
      knob.fillStyle(0xd6ae6e).fillRoundedRect(-5, -8, 10, 16, 3);
      knob.fillStyle(0x6c482c).fillRoundedRect(-1, -4, 2, 8, 1);
      const hit = scene.add.zone(this.trackX - 6, ry, this.trackW + 12, 26).setOrigin(0).setInteractive({ useHandCursor: true, draggable: true });
      const fromPointer = (p: Phaser.Input.Pointer) => {
        const world = scene.cameras.main.getWorldPoint(p.x, p.y);
        const local = this.getWorldTransformMatrix().applyInverse(world.x, world.y);
        const k = Phaser.Math.Clamp((local.x - this.trackX) / this.trackW, 0, 1);
        this.set(s, Math.round(k * opts.total));
      };
      hit.on('pointerdown', fromPointer);
      hit.on('drag', (p: Phaser.Input.Pointer) => fromPointer(p));
      const plus = this.stepButton(this.trackX + this.trackW + 20, ry + 13, 'plus', () => this.set(s, this.counts[s] + 1));
      const value = text(scene, w - 11, ry + 13, '0', { size: 13, weight: 700, color: this.palette.ink }).setOrigin(0.5);
      this.add([bg, pick, sw, label, track, fill, knob, hit, minus, plus, value]);
      this.rows.set(s, { bg, fill, knob, value, minus, plus });
    });
    this.setSize(w, 22 + STATS.length * ROW_H);
    this.refresh();
    scene.add.existing(this);
  }

  get value(): StatCounts {
    return { ...this.counts };
  }

  get currentBrush(): Stat | null {
    return this.brush;
  }

  get remaining() {
    return this.opts.total - totalCount(this.counts);
  }

  setBrush(s: Stat | null) {
    if (s && this.opts.canPickBrush && !this.opts.canPickBrush(s)) return;
    this.brush = s;
    this.refresh();
    this.opts.onBrush?.(s);
  }

  /** Подставить значения снаружи (без onChange). */
  setCounts(c: StatCounts) {
    this.counts = { ...c };
    this.refresh();
    return this;
  }

  /** Поставить значение характеристики с учётом остатка бюджета и минимума. */
  set(s: Stat, v: number) {
    const min = this.opts.minOf?.(s) ?? 0;
    const max = this.counts[s] + this.remaining;
    const next = Phaser.Math.Clamp(Math.round(v), min, max);
    if (next === this.counts[s]) return;
    this.counts = { ...this.counts, [s]: next };
    this.refresh();
    this.opts.onChange?.(this.value);
  }

  refresh() {
    const left = this.remaining;
    this.header.setText(left > 0 ? `ХАРАКТЕРИСТИКИ · РАСПРЕДЕЛИ ЕЩЁ ${left}` : 'ХАРАКТЕРИСТИКИ · ВСЁ РАСПРЕДЕЛЕНО');
    this.header.setColor(left > 0 ? this.palette.lose : this.palette.inkQuiet);
    for (const s of STATS) {
      const r = this.rows.get(s)!;
      const k = this.opts.total ? this.counts[s] / this.opts.total : 0;
      const filled = this.trackW * k;
      r.fill.clear();
      if (filled > 0) r.fill.fillStyle(this.colors[s]).fillRoundedRect(0, 0, filled, 6, 3);
      r.knob.x = this.trackX + filled;
      r.value.setText(String(this.counts[s]));
      r.minus.setEnabled(this.counts[s] > (this.opts.minOf?.(s) ?? 0));
      r.plus.setEnabled(left > 0);
      const on = s === this.brush;
      r.bg.setStrokeStyle(1, 0x906135, on ? 0.8 : 0).setFillStyle(0xffffff, on ? 0.25 : 0);
    }
  }

  private stepButton(x: number, y: number, name: 'plus' | 'minus', onClick: () => void) {
    const icon = uiIcon(this.scene, name, 'dark', 12);
    return new Button(this.scene, x, y, '', { variant: 'beige', width: 27, height: 26, icon, onClick });
  }
}
