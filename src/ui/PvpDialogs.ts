import type Phaser from 'phaser';
import { Button } from './Button';
import { Modal } from './Modal';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';

export const PVP_LOSS_WARNING = 'При поражении или досрочном выходе ты потеряешь рейтинг, бойца и всё его имущество.';

export function pvpEntryDialog(scene: Phaser.Scene, onConfirm: () => void) {
  const modal = new Modal(scene, { title: 'Войти на арену с игроками?', width: 540, height: 236 });
  const { content, innerW, innerH } = modal.card;
  content.add([
    text(scene, innerW / 2, 8, `${PVP_LOSS_WARNING}\nСнаряжение и всё содержимое рюкзака пропадут.`, {
      size: 17, align: 'center', wrap: innerW,
    }).setOrigin(0.5, 0),
    new Button(scene, innerW / 2 - 110, innerH - 25, 'Отмена', {
      variant: 'beige', width: 200, height: 48, size: 19, onClick: () => modal.close(),
    }),
    new Button(scene, innerW / 2 + 110, innerH - 25, 'Войти', {
      variant: 'danger', width: 200, height: 48, size: 19, onClick: () => { modal.close(); onConfirm(); },
    }),
  ]);
}

export function pvpExitDialog(scene: Phaser.Scene, onConfirm: () => Promise<boolean>) {
  const modal = new Modal(scene, { title: 'Выйти с арены?', width: 540, height: 268, closable: false });
  const { content, innerW, innerH } = modal.card;
  const status = text(scene, innerW / 2, innerH - 66, '', { size: 15, align: 'center', wrap: innerW }).setOrigin(0.5);
  const cancel = new Button(scene, innerW / 2 - 110, innerH - 25, 'Остаться', {
    variant: 'beige', width: 200, height: 48, size: 19, onClick: () => modal.close(),
  });
  const confirm = new Button(scene, innerW / 2 + 110, innerH - 25, 'Выйти', {
    variant: 'danger', width: 200, height: 48, size: 19, onClick: async () => {
      cancel.setEnabled(false);
      confirm.setEnabled(false);
      status.setColor(COLOR.inkQuiet).setText('Выходим с арены…');
      const ok = await onConfirm();
      if (!modal.active) return;
      if (ok) return modal.close();
      status.setColor(COLOR.lose).setText('Не удалось выйти с арены. Попробуй ещё раз.');
      cancel.setEnabled(true);
      confirm.setEnabled(true);
    },
  });
  content.add([
    text(scene, innerW / 2, 8, 'Досрочный выход снизит рейтинг. Ты потеряешь бойца, его снаряжение и всё содержимое рюкзака.', {
      size: 17, align: 'center', wrap: innerW,
    }).setOrigin(0.5, 0),
    status, cancel, confirm,
  ]);
}
