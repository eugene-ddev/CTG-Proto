import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { panel } from './Panel';
import { rectangularGlowTexture, rectangularSelectionGlow } from './SelectionGlow';
import { text } from './text';
import { COLOR, WOOD_COLOR, usesWoodTheme } from './theme';
import { WOOD_TEX } from './woodTextures';
import { attachTooltip, type TooltipContent } from './Tooltip';
import { getItem, hasItem } from '../data/catalog';
import type { Item, Stat } from '../data/types';
import { STAT_SHORT } from '../data/labels';
import { statCube } from './StatCube';
import { uiIcon } from './UiIcon';

export interface SlotOpts {
  size?: number;
  /** Подпись в слоте сверху: «РУКА», «АРТЕФАКТ». */
  label?: string;
  /** Подпись под иконкой: «РЖАВЫЙ МОЛОТ». */
  caption?: string;
  alternate?: boolean;
  tint?: number;
  tooltip?: () => TooltipContent | null;
  onClick?: () => void;
}

/** Слот снаряжения/инвентаря. Центр в (x, y). Пустой слот показывает «+». */
export class Slot extends Phaser.GameObjects.Container {
  readonly size: number;
  private readonly frame: Phaser.GameObjects.Graphics;
  private readonly glow: Phaser.GameObjects.NineSlice;
  private readonly lastBackground: Phaser.GameObjects.GameObject;
  private readonly plus: Phaser.GameObjects.Image;
  /** Зона нажатия — для перетаскивания и проверки «под курсором». */
  readonly hit: Phaser.GameObjects.Zone;
  private readonly captionText?: Phaser.GameObjects.Text;
  private readonly itemWell?: Phaser.GameObjects.TileSprite;
  private icon?: Phaser.GameObjects.GameObject;
  private countText?: Phaser.GameObjects.Text;
  private gemPips?: Phaser.GameObjects.Container;
  private hovered = false;
  private readonly clickable: boolean;
  private enabled = true;
  private selected = false;
  private dropTarget = false;
  /** Отпускание после перетаскивания — не клик. */
  suppressClick = false;
  private accent?: number;
  private check?: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: SlotOpts = {}) {
    super(scene, x, y);
    const s = (this.size = opts.size ?? 72);
    this.clickable = Boolean(opts.onClick);
    const half = s / 2;
    const wood = usesWoodTheme(scene);
    const palette = wood ? WOOD_COLOR : COLOR;
    this.glow = rectangularSelectionGlow(scene, 0, 0, s, s);
    this.add(this.glow);
    if (wood) {
      const base = scene.add.image(0, 0, opts.alternate ? WOOD_TEX.sideSlot : WOOD_TEX.slot).setDisplaySize(s, s);
      if (opts.tint !== undefined) base.setTint(opts.tint);
      this.add(base);
      const inset = s * 0.135;
      this.itemWell = scene.add.tileSprite(-half + inset, -half + inset, s - 2 * inset, s - 2 * inset, WOOD_TEX.slotPaper)
        .setOrigin(0, 0).setVisible(false);
      if (opts.tint !== undefined) this.itemWell.setTint(opts.tint);
      this.lastBackground = this.itemWell;
    } else {
      this.lastBackground = panel(scene, -half, -half, s, s, 'beige');
    }
    this.add(this.lastBackground);
    if (opts.label) {
      const label = text(scene, 0, -half + 6, opts.label.toUpperCase(), { size: 10, color: wood ? palette.light : palette.inkQuiet, letterSpacing: 1 }).setOrigin(0.5, 0);
      if (wood) label.setStroke('#271509', 2);
      this.add(label);
    }
    this.plus = uiIcon(scene, 'plus', wood ? 'light' : 'dark', Math.round(s * 0.28)).setY(opts.label ? 4 : 0);
    this.add(this.plus);
    if (opts.caption) {
      this.captionText = text(scene, 0, half - 6, opts.caption.toUpperCase(), { size: 9, color: wood ? palette.light : COLOR.inkQuiet }).setOrigin(0.5, 1);
      if (wood) this.captionText.setStroke('#271509', 2);
      this.add(this.captionText);
    }
    this.frame = scene.add.graphics();
    this.add(this.frame);
    this.hit = scene.add.zone(0, 0, s, s).setInteractive({ useHandCursor: this.clickable });
    this.add(this.hit);

    this.hit.on('pointerover', () => this.highlight(true));
    this.hit.on('pointerout', () => this.highlight(false));
    if (opts.onClick) this.hit.on('pointerup', () => {
      if (isDragRelease(this.scene)) return;
      if (this.enabled && !this.suppressClick) opts.onClick!();
      this.suppressClick = false;
    });
    if (opts.tooltip) attachTooltip(this.hit, opts.tooltip);
    this.setSize(s, s);
    scene.add.existing(this);
  }

  /** Положить в слот объект-иконку (спрайт, превью модели). null — очистить. */
  setContent(icon: Phaser.GameObjects.GameObject | null, count?: number) {
    this.icon?.destroy();
    this.countText?.destroy();
    this.gemPips?.destroy();
    this.icon = undefined;
    this.countText = undefined;
    this.gemPips = undefined;
    this.plus.setVisible(!icon);
    this.itemWell?.setVisible(!!icon);
    if (icon) {
      this.addAt(icon, this.getIndex(this.lastBackground) + 1);
      this.icon = icon;
      if (count && count > 1) {
        const h = this.size / 2;
        this.countText = text(this.scene, -h + 6, h - 6, String(count), { kind: 'mono', size: 12, weight: 700 }).setOrigin(0, 1);
        if (this.itemWell) this.countText.setColor(WOOD_COLOR.light).setStroke('#271509', 2);
        this.add(this.countText);
      }
    }
    return this;
  }

  /** Отметка при массовом выборе предметов в инвентаре. */
  setPicked(on: boolean) {
    if (on && !this.check) {
      this.check = uiIcon(this.scene, 'check', 'dark', 13).setPosition(this.size / 2 - 5, -this.size / 2 + 5).setOrigin(1, 0);
      this.add(this.check);
    }
    this.check?.setVisible(on);
    return this.setSelected(on);
  }

  /**
   * Ячейки камней оружия — точками в правом нижнем углу: вставленный камень — его цветом, пустая ячейка — контуром.
   * Уровень цифрой не пишется: он виден по модели оружия.
   */
  setItemGems(item: Item | null | undefined) {
    this.gemPips?.destroy();
    this.gemPips = undefined;
    if (!item || item.kind !== 'weapon' || item.gemSlots <= 0) return this;
    const gems = item.gems ?? [];
    const small = this.size < 52;
    const r = small ? 3 : 4;
    const gap = small ? 2 : 3;
    const pad = 3;
    const n = item.gemSlots;
    const bw = n * 2 * r + (n - 1) * gap + pad * 2;
    const bh = 2 * r + pad * 2;
    const h = this.size / 2;
    const pips = this.scene.add.graphics();
    pips.fillStyle(0x4a2a12, 0.92).fillRoundedRect(-bw, -bh, bw, bh, 3);
    for (let k = 0; k < n; k++) {
      const cx = -bw + pad + r + k * (2 * r + gap);
      const gem = gems[k] && hasItem(gems[k]) ? getItem(gems[k]) : null;
      if (gem && gem.kind === 'gem') pips.fillStyle(parseInt(gem.tint.slice(1), 16), 1).fillCircle(cx, -bh / 2, r).lineStyle(1, 0xffffff, 0.7).strokeCircle(cx, -bh / 2, r);
      else pips.lineStyle(1, 0xffffff, 0.55).strokeCircle(cx, -bh / 2, r - 0.5);
    }
    this.gemPips = this.scene.add.container(h - 3, h - 3, [pips]);
    this.add(this.gemPips);
    return this;
  }

  /** Выбранный слот сохраняет такое же свечение, как при наведении. */
  setSelected(on: boolean) {
    this.selected = on;
    this.drawFrame();
    return this;
  }

  /** Заблокировать выбор, сохранив подсказку. */
  setEnabled(on: boolean) {
    if (this.enabled === on) return this;
    this.enabled = on;
    if (this.hit.input) this.hit.input.cursor = on && this.clickable ? 'pointer' : '';
    this.setAlpha(on ? 1 : 0.48);
    this.drawFrame();
    return this;
  }

  /** Цветовой акцент состояния слота. */
  setAccent(color: number | null) {
    this.accent = color ?? undefined;
    this.drawFrame();
    return this;
  }

  /** Зелёное свечение показывает, что сюда можно положить предмет. */
  setDropTarget(on: boolean) {
    this.dropTarget = on;
    this.drawFrame();
    return this;
  }

  private highlight(on: boolean) {
    this.hovered = on;
    this.drawFrame();
  }

  private drawFrame() {
    const h = this.size / 2;
    this.frame.clear();
    const gold = this.accent === COLOR.highlight || this.accent === WOOD_COLOR.highlight;
    const visible = this.enabled && (this.dropTarget || this.selected || this.hovered || gold);
    if (visible) {
      const key = rectangularGlowTexture(this.scene, this.dropTarget ? 'green' : 'gold');
      if (this.glow.texture.key !== key) this.glow.setTexture(key);
    }
    this.glow.setVisible(visible);
    if (this.accent !== undefined && !gold && !this.dropTarget) {
      this.frame.lineStyle(3, this.accent, 1).strokeRoundedRect(-h + 1, -h + 1, this.size - 2, this.size - 2, 6);
    }
  }
}

export const BLOCK_CHIP_PADDING = 17;

/** Тёмная плашка приоритета атаки блоков. Центр в (x, y). */
export class BlockChip extends Phaser.GameObjects.Container {
  private readonly grip: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number, stat: Stat, w: number, h: number, count: number) {
    super(scene, x, y);
    const left = -w / 2;
    const cubeSize = 21;
    const cubeX = left + BLOCK_CHIP_PADDING + cubeSize / 2;
    const nameX = cubeX + cubeSize / 2 + 9;
    this.grip = scene.add.graphics();
    this.add([
      panel(scene, left, -h / 2, w, h, 'insetBrown'),
      statCube(scene, cubeX, 0, cubeSize, stat),
      text(scene, nameX, -7, STAT_SHORT[stat], { size: 15, weight: 700, color: WOOD_COLOR.light }).setOrigin(0, 0.5),
      text(scene, nameX, 11, count ? `${count} куб.` : 'нет кубов', { size: 11, color: WOOD_COLOR.lightQuiet }).setOrigin(0, 0.5),
      this.grip,
    ]);
    if (count === 0) this.setAlpha(0.62);
    this.setSize(w, h);
    scene.add.existing(this);
  }

  setGrabbed(on: boolean) {
    this.grip.clear();
    if (on) this.grip.lineStyle(2, WOOD_COLOR.highlight).strokeRoundedRect(-this.width / 2 + 2, -this.height / 2 + 2, this.width - 4, this.height - 4, 6);
  }
}
