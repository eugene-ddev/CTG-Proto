import type Phaser from 'phaser';
import { battleResultBanner } from './BattleResultBanner';
import { arenaTipPanel } from './BattleTips';
import { Button } from './Button';
import { Modal } from './Modal';
import { text } from './text';
import type { ButtonVariant } from './woodTextures';

interface Action {
  label: string;
  onClick: () => void;
  variant?: ButtonVariant;
  size?: number;
}

interface BattleResultModalOpts {
  won: boolean;
  looting: boolean;
  seriesReward?: boolean;
}

/** Окно итога боя. Данные наград, лута и действия передаёт вызывающий экран. */
export class BattleResultModal extends Modal {
  readonly resultContent: Phaser.GameObjects.Container;
  readonly footerY: number;
  private readonly won: boolean;
  private defeatTip?: ReturnType<typeof arenaTipPanel>;

  constructor(scene: Phaser.Scene, { won, looting, seriesReward }: BattleResultModalOpts) {
    super(scene, {
      title: won && !looting ? 'Итог боя' : undefined,
      width: looting ? 780 : 640,
      height: looting ? (seriesReward ? 640 : 560) : 420,
      closable: false,
    });
    this.won = won;
    this.footerY = this.card.innerH - 34;
    this.resultContent = scene.add.container(0, 0);
    this.card.content.add(this.resultContent);
  }

  renderSummary(summary: string) {
    this.resultContent.removeAll(true);
    this.defeatTip?.show();
    battleResultBanner(this.scene, this.resultContent, this.card.innerW, 90, this.won, summary);
  }

  addLesson(message: string) {
    const line = text(this.scene, this.card.innerW / 2, 102, message, {
      size: 16, align: 'center', wrap: this.card.innerW - 8,
    }).setOrigin(.5, 0);
    this.resultContent.add(line);
    return line;
  }

  addNotes(lines: ReadonlyArray<readonly [string, string]>, startY = 102) {
    let y = startY;
    for (const [label, value] of lines) {
      const note = text(this.scene, 110, y, value, { size: 14, wrap: this.card.innerW - 110 });
      this.resultContent.add([text(this.scene, 0, y, label, { size: 14, weight: 700 }), note]);
      y += Math.max(24, note.height + 8);
    }
    return y;
  }

  addCharacterLoss(name: string, defenderName?: string) {
    return this.addNotes([
      ['Потеряно', `Боец «${name}», всё его снаряжение и содержимое рюкзака.`],
      ['', `Серия закончена.${defenderName ? ` ${defenderName} получит награду за отбитое нападение.` : ''}`],
    ]);
  }

  addDefeatTip(message: string | undefined, afterNotes: number) {
    if (!message) return;
    if (!this.defeatTip) {
      this.defeatTip = arenaTipPanel(this.scene, this.card.innerW / 2, 0, 'light', { backdrop: false });
      this.card.content.add(this.defeatTip.root);
    }
    this.defeatTip.show(message);
    const { root } = this.defeatTip;
    root.setY(Math.max(afterNotes + 4, this.footerY - 36 - root.height));
  }

  addActions(primary: Action, secondary?: Action) {
    const center = this.card.innerW / 2;
    const button = (x: number, { label, size = 20, variant, onClick }: Action) =>
      new Button(this.scene, x, this.footerY, label, { width: 190, height: 50, size, variant, onClick });
    if (secondary) this.resultContent.add(button(center - 105, secondary));
    const action = button(secondary ? center + 105 : center, primary);
    this.resultContent.add(action);
    return action;
  }
}
