import type Phaser from 'phaser';
import { Button } from './Button';
import { Modal } from './Modal';
import { ScrollArea } from './ScrollArea';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';

export function battleLog(scene: Phaser.Scene, lines: readonly string[], onClose?: () => void) {
  const m = new Modal(scene, { title: 'Лог боя', width: 720, height: 520, onClose });
  const { content, innerW, innerH } = m.card;
  const log = new ScrollArea(scene, 0, 0, innerW - 15, innerH - 58);
  content.add(log);
  log.layout(log.addLines(0, 0, lines.join('\n'), { size: 15, wrap: log.w, lineGap: 3 }));
  log.scrollTo(Infinity);
  content.add(new Button(scene, innerW / 2, innerH - 20, 'Закрыть', {
    variant: 'beige', width: 184, height: 44, size: 17, onClick: () => m.close(),
  }));
}

interface PauseOpts {
  summary: string;
  speed: string;
  mode: string;
  onSpeed: () => string;
  onMode: () => string;
  onSurrender: () => void;
  onLeave: () => void;
  onClose?: () => void;
}

export function battlePause(scene: Phaser.Scene, opts: PauseOpts) {
  const m = new Modal(scene, { title: 'Пауза', width: 440, height: 426, onClose: opts.onClose });
  const { content, innerW: w } = m.card;
  const speed = new Button(scene, w / 2, 116, opts.speed, { variant: 'beige', width: w, height: 46, size: 20 });
  speed.setOnClick(() => speed.setCaption(opts.onSpeed()));
  const mode = new Button(scene, w / 2, 284, opts.mode, { variant: 'beige', width: w, height: 46, size: 20 });
  mode.setOnClick(() => mode.setCaption(opts.onMode()));
  content.add([
    text(scene, w / 2, 0, opts.summary, { kind: 'mono', size: 13, color: COLOR.inkQuiet }).setOrigin(0.5, 0),
    new Button(scene, w / 2, 56, 'Продолжить', { width: w, height: 52, onClick: () => m.close() }),
    speed,
    new Button(scene, w / 2, 172, 'Сдаться', {
      variant: 'danger', width: w, height: 46, size: 20,
      onClick: () => { m.destroy(); opts.onSurrender(); },
    }),
    new Button(scene, w / 2, 228, 'Выйти с арены', {
      variant: 'beige', width: w, height: 46, size: 20,
      onClick: () => { m.destroy(); opts.onLeave(); },
    }),
    mode,
    text(scene, w / 2, 322, 'ESC — меню', { size: 12, color: COLOR.inkQuiet }).setOrigin(0.5, 0),
  ]);
}
