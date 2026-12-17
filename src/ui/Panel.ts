import Phaser from 'phaser';
import { isDragRelease } from './dragGuard';
import { panelHeading } from './PanelHeading';
import { TEX } from './textures';
import { text } from './text';
import { surfacePalette, usesWoodTheme, type ContentSurface } from './theme';
import { uiIcon } from './UiIcon';
import { WOOD_FRAME_BORDER, WOOD_TEX, resizeWoodSlice, woodCard } from './woodTextures';

export type PanelVariant = 'beige' | 'light' | 'brown' | 'framedParchment' | 'insetBeige' | 'insetLight' | 'insetBrown' | 'leather';

const KEY: Record<PanelVariant, string> = {
  beige: TEX.panelBeige,
  light: TEX.panelLight,
  brown: TEX.panelBrown,
  framedParchment: TEX.panelBeige,
  insetBeige: TEX.insetBeige,
  insetLight: TEX.insetLight,
  insetBrown: TEX.insetBrown,
  leather: TEX.panelBrown,
};

const WOOD_KEY: Record<PanelVariant, string> = {
  beige: WOOD_TEX.parchment,
  light: WOOD_TEX.parchment,
  brown: WOOD_TEX.frame,
  framedParchment: WOOD_TEX.framedParchment,
  insetBeige: WOOD_TEX.recess,
  insetLight: WOOD_TEX.recess,
  insetBrown: WOOD_TEX.frame,
  leather: WOOD_TEX.leather,
};

/** Панель с повторяющейся серединой и краями, левый верхний угол в (x, y). */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, variant: PanelVariant = 'beige') {
  const key = (usesWoodTheme(scene) ? WOOD_KEY : KEY)[variant];
  if (key === WOOD_TEX.frame || key === WOOD_TEX.framedParchment) {
    const edge = WOOD_FRAME_BORDER;
    const edges = [edge, edge, edge, edge] as const;
    return resizeWoodSlice(scene.add.nineslice(x, y, key, undefined, w, h, ...edges, true, true).setOrigin(0), w, h, edges, 1);
  }
  return scene.add.nineslice(x, y, key, undefined, w, h, 12, 12, 12, 12, true, true).setOrigin(0, 0);
}

export interface CardOpts {
  title?: string;
  padding?: number;
  /** framed — коричневая рамка + светлый пергамент внутри (карточки «Билд оппонента»). */
  variant?: 'framed' | 'framedParchment' | 'beige' | 'light';
  /** Отключает подложку. Без явного padding содержимое занимает всю ширину. */
  transparent?: boolean;
  /** Подпись справа от заголовка, как «7 СЛОТОВ» или «КУБ · 48». */
  aside?: string;
  /** Пояснение, доступное через кнопку информации рядом с заголовком. */
  info?: string;
  /** Кнопка «назад» слева от заголовка (стрелка и разделитель). */
  onBack?: () => void;
}

export const FRAMED_CARD_PADDING = 44;

/** Невидимая поверхность, ограничивающая клики областью панели. */
export function panelHitArea(scene: Phaser.Scene, width: number, height: number) {
  return scene.add.zone(0, 0, width, height).setOrigin(0).setInteractive();
}

export function debugPanel(scene: Phaser.Scene, x: number, y: number, width: number, height: number) {
  const bg = scene.add.rectangle(0, 0, width, height, 0x101114, 0.92).setOrigin(0).setStrokeStyle(1, 0x5a5a5e).setInteractive();
  return scene.add.container(x, y, [bg]);
}

/**
 * Карточка-контейнер. Контент добавляется в `content` в локальных координатах:
 * (0, 0) — левый верхний угол области под заголовком.
 */
export class Card extends Phaser.GameObjects.Container {
  readonly content: Phaser.GameObjects.Container;
  readonly innerW: number;
  readonly innerH: number;
  readonly surface: ContentSurface;
  private asideText?: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, opts: CardOpts = {}) {
    super(scene, x, y);
    const variant = opts.variant ?? 'framed';
    const wood = usesWoodTheme(scene);
    const pad = opts.padding ?? (opts.transparent ? 0 : variant === 'framed' ? FRAMED_CARD_PADDING : 18);
    this.surface = opts.transparent ? 'arena' : 'parchment';
    if (!opts.transparent) {
      if (variant === 'framed' && wood) {
        this.add(woodCard(scene, w, h));
      } else if (variant === 'framed') {
        this.add(panel(scene, 0, 0, w, h, 'brown'));
        // подложка цвета светлой панели: на части видеокарт между двумя треугольниками середины 9-slice остаётся
        // волосяная щель по диагонали, и сквозь неё просвечивала коричневая рамка — тонкая линия в центре карточки.
        // Подложка меньше панели и смещена, чтобы её собственная диагональ не совпала с диагональю панели.
        this.add(scene.add.rectangle(30, 30, Math.max(1, w - 70), Math.max(1, h - 90), 0xece3ce).setOrigin(0));
        this.add(panel(scene, 8, 8, w - 16, h - 16, 'light'));
      } else {
        this.add(panel(scene, 0, 0, w, h, variant));
      }
    }

    let top = pad;
    if (opts.title) {
      const palette = surfacePalette(scene, this.surface);
      let tx = pad;
      if (opts.onBack) {
        const back = opts.onBack;
        // большая стрелка назад, за ней вертикальный разделитель, потом заголовок
        const arrow = uiIcon(scene, 'left', palette.iconTone, 28).setPosition(pad + 14, pad + 11).setInteractive({ useHandCursor: true });
        arrow.on('pointerover', () => arrow.setAlpha(0.8)).on('pointerout', () => arrow.setAlpha(1)).on('pointerup', () => !isDragRelease(scene) && back());
        const sep = scene.add.rectangle(pad + 36, pad + 11, 2, 24, palette.divider, 0.55);
        this.add([arrow, sep]);
        tx = pad + 48;
      }
      if (opts.aside) {
        this.asideText = text(scene, w - pad, pad + 2, opts.aside.toUpperCase(), { size: 13, color: palette.inkQuiet, letterSpacing: 1 }).setOrigin(1, 0);
        this.add(this.asideText);
      }
      const align = opts.onBack || opts.aside ? 'left' : 'center';
      this.add(panelHeading(scene, align === 'left' ? tx : w / 2, pad + 11, opts.title, {
        align, width: w - pad - tx - (this.asideText ? this.asideText.width + 12 : 0), info: opts.info, surface: this.surface,
      }));
      top += 34;
      this.add(dottedLine(scene, pad, top, w - pad, palette.divider));
      top += 12;
    }

    this.innerW = w - pad * 2;
    this.innerH = h - top - pad;
    this.content = scene.add.container(pad, top);
    this.add(this.content);
    scene.add.existing(this);
  }

  setAside(value: string) {
    this.asideText?.setText(value.toUpperCase());
    return this;
  }
}

/** Пунктирный разделитель, как на экране паузы. */
export function dottedLine(scene: Phaser.Scene, x1: number, y: number, x2: number, color = 0x6b4a2a) {
  const g = scene.add.graphics();
  g.fillStyle(color, 0.7);
  for (let x = x1; x < x2; x += 4) g.fillRect(x, y, 2, 1);
  return g;
}
