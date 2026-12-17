import Phaser from 'phaser';
import type { Stat } from '../data/types';
import { BLOCK_CHIP_PADDING, BlockChip } from './Slot';
import { Button } from './Button';
import { panelHeading } from './PanelHeading';
import { uiIcon } from './UiIcon';

interface AttackFocusOpts {
  /** В обучении можно двигать только указанную характеристику к началу полосы. null — только просмотр. */
  guidedStat?: Stat | null;
  onHighlight: (stat: Stat | null) => void;
  onCommit: (order: Stat[]) => void;
}

const FOCUS_INFO = [
  'Перетащи плашки или используй стрелки, чтобы задать порядок целей. Наведи курсор на плашку, чтобы подсветить кубы этой характеристики у противника.',
  'Боец ищет первую характеристику в списке, у которой ещё есть целые кубы. Он бьёт по переднему кубу в том столбике, где до цели меньше всего целых кубов.',
  'Если путь до цели одинаково короткий в нескольких столбиках, боец выбирает тот, у которого характеристика переднего куба стоит выше в списке.',
].join('\n\n');

export function attackFocus(
  scene: Phaser.Scene, x: number, y: number, width: number, saved: readonly Stat[], counts: Readonly<Record<Stat, number>>,
  { guidedStat, onHighlight, onCommit }: AttackFocusOpts,
) {
  const root = scene.add.container(x, y);
  root.add(panelHeading(scene, 0, 13, 'Фокус атаки', {
    surface: 'arena',
    width,
    info: guidedStat === undefined ? FOCUS_INFO : undefined,
    infoHeight: 420,
  }));
  const gap = 10;
  const chipW = (width - (saved.length - 1) * gap) / saved.length;
  const chipH = 58;
  const arrowW = 30;
  const nextX = chipW / 2 - BLOCK_CHIP_PADDING - arrowW / 2;
  const step = chipW + gap;
  const yCenter = 60;
  const present = (s: Stat) => counts[s] > 0;
  const available = saved.filter(present);
  const order = [...available, ...saved.filter((s) => !present(s))];
  const lastAvailable = available.length - 1;
  const slotX = (k: number) => chipW / 2 + k * step;
  const chips = new Map<Stat, { box: BlockChip; arrows: Button[] }>();
  let dragging = false;
  const saveOrder = () => {
    // Позиции отсутствующих характеристик пригодятся в бою с другим противником.
    let i = 0;
    onCommit(saved.map((stat) => present(stat) ? order[i++] : stat));
  };
  const layout = (except?: Stat) => {
    order.forEach((s, k) => {
      const ch = chips.get(s)!;
      ch.arrows[0]?.setEnabled(k > 0 && (guidedStat === undefined || guidedStat === s));
      ch.arrows[1]?.setEnabled(k < lastAvailable && guidedStat === undefined);
      if (s === except) return;
      scene.tweens.killTweensOf(ch.box);
      scene.tweens.add({ targets: ch.box, x: slotX(k), duration: 140, ease: 'Cubic.easeOut' });
    });
  };
  order.forEach((s, k) => {
    const n = counts[s];
    const box = new BlockChip(scene, slotX(k), yCenter, s, chipW, chipH, n);
    root.add(box);
    const arrows: Button[] = [];
    chips.set(s, { box, arrows });
    if (!n) return;
    for (const d of [-1, 1]) {
      const button = new Button(scene, d < 0 ? nextX - arrowW - 3 : nextX, 0, '', {
        variant: 'wood', width: arrowW, height: 29, icon: uiIcon(scene, d < 0 ? 'left' : 'right', 'light', 14),
        onClick: () => {
          const from = order.indexOf(s);
          const to = from + d;
          if (to < 0 || to > lastAvailable) return;
          [order[from], order[to]] = [order[to], order[from]];
          layout();
          saveOrder();
        },
      }).setEnabled(d < 0 ? k > 0 && (guidedStat === undefined || guidedStat === s) : k < lastAvailable && guidedStat === undefined);
      arrows.push(button);
      box.add(button);
    }
    if (guidedStat !== undefined && guidedStat !== s) return;
    box.setSize(chipW, chipH).setInteractive({ draggable: true, useHandCursor: true });
    // наведение — подсветка кубов этой характеристики у противника
    box.on('pointerover', () => onHighlight(s));
    box.on('pointerout', () => !dragging && onHighlight(null));

    box.on('dragstart', () => {
      dragging = true;
      onHighlight(s);
      root.bringToTop(box);
      scene.tweens.killTweensOf(box);
      box.setScale(1.06);
      box.setGrabbed(true);
      scene.input.setDefaultCursor('grabbing');
    });
    box.on('drag', (_p: Phaser.Input.Pointer, dragX: number) => {
      box.x = Phaser.Math.Clamp(dragX, slotX(0), slotX(guidedStat === undefined ? lastAvailable : k));
      const k2 = Math.round((box.x - slotX(0)) / step);
      const cur = order.indexOf(s);
      if (k2 !== cur) {
        order.splice(cur, 1);
        order.splice(k2, 0, s);
        layout(s);
      }
    });
    box.on('dragend', () => {
      dragging = false;
      box.setScale(1);
      box.setGrabbed(false);
      scene.input.setDefaultCursor('default');
      scene.tweens.add({ targets: box, x: slotX(order.indexOf(s)), duration: 120, ease: 'Cubic.easeOut' });
      layout(s);
      onHighlight(null);
      saveOrder();
    });
  });
  return root;
}
