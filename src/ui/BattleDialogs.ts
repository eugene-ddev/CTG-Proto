import type Phaser from 'phaser';
import { BATTLE_SPEED_INDICES, type BattleSpeedIndex } from './BattleSpeedPicker';
import { Button } from './Button';
import { Modal } from './Modal';
import { ScrollArea } from './ScrollArea';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';

export function battleLog(scene: Phaser.Scene, lines: readonly string[], onClose?: () => void, highlighted?: ReadonlySet<number>) {
  const m = new Modal(scene, { title: 'Лог боя', width: 720, height: 520, onClose });
  const { content, innerW, innerH } = m.card;
  const log = new ScrollArea(scene, 0, 0, innerW - 15, innerH - 58);
  content.add(log);
  const style = { size: 15, wrap: log.w, lineGap: 3 };
  if (highlighted?.size) {
    let y = 0;
    lines.forEach((line, i) => {
      y += log.addLines(0, y, line, highlighted.has(i) ? { ...style, weight: 700, color: COLOR.win } : style);
    });
    log.layout(y);
  } else log.layout(log.addLines(0, 0, lines.join('\n'), style));
  log.scrollTo(Infinity);
  content.add(new Button(scene, innerW / 2, innerH - 20, 'Закрыть', {
    variant: 'beige', width: 184, height: 44, size: 17, onClick: () => m.close(),
  }));
}

interface PauseOpts {
  summary: string;
  speed: BattleSpeedIndex;
  onSpeed?: (speed: BattleSpeedIndex) => void;
  onSurrender: () => void;
  onLeave: () => void;
  onClose?: () => void;
}

export function battlePause(scene: Phaser.Scene, opts: PauseOpts) {
  const m = new Modal(scene, { title: 'Пауза', width: 440, height: 370, onClose: opts.onClose });
  const { content, innerW: w } = m.card;
  let speed = opts.speed;
  const speedButton = new Button(scene, w / 2, 116, `Скорость ×${speed + 1}`, { variant: 'beige', width: w, height: 46, size: 20 });
  speedButton.setOnClick(() => {
    speed = BATTLE_SPEED_INDICES[(speed + 1) % BATTLE_SPEED_INDICES.length];
    speedButton.setCaption(`Скорость ×${speed + 1}`);
    opts.onSpeed?.(speed);
  });
  content.add([
    text(scene, w / 2, 0, opts.summary, { kind: 'mono', size: 13, color: COLOR.inkQuiet }).setOrigin(0.5, 0),
    new Button(scene, w / 2, 56, 'Продолжить', { width: w, height: 52, onClick: () => m.close() }),
    speedButton,
    new Button(scene, w / 2, 172, 'Сдаться', {
      variant: 'danger', width: w, height: 46, size: 20,
      onClick: () => { m.destroy(); opts.onSurrender(); },
    }),
    new Button(scene, w / 2, 228, 'Выйти с арены', {
      variant: 'beige', width: w, height: 46, size: 20,
      onClick: () => { m.destroy(); opts.onLeave(); },
    }),
    text(scene, w / 2, 266, 'ESC — меню', { size: 12, color: COLOR.inkQuiet }).setOrigin(0.5, 0),
  ]);
}
