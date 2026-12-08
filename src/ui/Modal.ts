import Phaser from 'phaser';
import { Card, FRAMED_CARD_PADDING } from './Panel';
import { DEPTH, GAME_W, GAME_H } from './theme';
import { Tooltip } from './Tooltip';
import { isDragRelease } from './dragGuard';
import { closeIconButton, type CloseButtonStyle } from './CloseIconButton';

const SCREEN_MARGIN = 8;
const CLOSE_SIZE = 38;
const CLOSE_GAP = 8;

export interface ModalOpts {
  title?: string;
  /** Базовые размеры окна. Увеличенный отступ добавляется вокруг раскладки контента. */
  width?: number;
  height?: number;
  onClose?: () => void;
  /** false — закрыть можно только кнопками внутри: без крестика, клика мимо и ESC. */
  closable?: boolean;
  closeStyle?: CloseButtonStyle;
}

/** Модальное окно: затемнение, перехватывающее клики, и карточка по центру. ESC закрывает. */
export class Modal extends Phaser.GameObjects.Container {
  readonly card: Card;

  constructor(scene: Phaser.Scene, private readonly opts: ModalOpts) {
    super(scene, 0, 0);
    Tooltip.for(scene).hide(); // всплывашка под курсором не должна висеть поверх окна
    const paddingGrowth = (FRAMED_CARD_PADDING - 26) * 2;
    const w = (opts.width ?? 520) + paddingGrowth;
    const h = Math.min(GAME_H - 2 * SCREEN_MARGIN, (opts.height ?? 360) + paddingGrowth);
    const closable = opts.closable !== false;
    const minTop = SCREEN_MARGIN + (closable ? CLOSE_SIZE + CLOSE_GAP : 0);
    const scale = Math.min(1, (GAME_H - minTop - SCREEN_MARGIN) / h);
    const cardWidth = w * scale;
    const cardX = (GAME_W - cardWidth) / 2;
    const cardY = Math.max(minTop, (GAME_H - h * scale) / 2);
    const dim = scene.add.rectangle(0, 0, GAME_W, GAME_H, 0x000000, 0.6).setOrigin(0).setInteractive();
    // клик мимо окна закрывает его: нажатие и отпускание — оба на затемнении (не конец жеста)
    let downOnDim = false;
    dim.on('pointerdown', () => (downOnDim = true));
    dim.on('pointerout', () => (downOnDim = false));
    dim.on('pointerup', () => {
      if (closable && downOnDim && !isDragRelease(scene)) this.close();
      downOnDim = false;
    });
    this.card = new Card(scene, cardX, cardY, w, h, { title: opts.title }).setScale(scale);
    // само окно глотает клики, чтобы клик по пустому месту окна не считался кликом мимо
    this.card.addAt(scene.add.zone(0, 0, w, h).setOrigin(0).setInteractive(), 0);
    this.add([dim, this.card]);
    if (closable) {
      const x = cardX + cardWidth - CLOSE_SIZE / 2;
      const y = cardY - CLOSE_GAP - CLOSE_SIZE / 2;
      this.add(closeIconButton(scene, x, y, CLOSE_SIZE, opts.closeStyle ?? 'parchment', () => this.close(), 1));
    }
    this.setDepth(DEPTH.modal);

    const esc = closable ? scene.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC) : undefined;
    // снимать только свой обработчик: клавиша общая на сцену, у другого окна может быть свой
    const onEsc = (_key: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
      event.stopImmediatePropagation();
      this.close();
    };
    esc?.once('down', onEsc);
    this.once(Phaser.GameObjects.Events.DESTROY, () => esc?.off('down', onEsc));

    this.setAlpha(0);
    scene.tweens.add({ targets: this, alpha: 1, duration: 120 });
    scene.add.existing(this);
  }

  close() {
    if (!this.active) return;
    this.opts.onClose?.();
    this.destroy();
  }
}
