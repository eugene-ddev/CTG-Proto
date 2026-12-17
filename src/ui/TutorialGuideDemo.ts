import type Phaser from 'phaser';
import { createOnboardingBattleV1 } from '../core/onboardingBattle';
import { getItem } from '../data/catalog';
import { openArtifactTrigger } from './ArtifactTrigger';
import { battleLootSlots } from './BattleLootBags';
import { BattleResultModal } from './BattleResultModal';
import { onboardingChoice, onboardingErrorDialog, onboardingSkipDialog } from './OnboardingDialogs';
import { tutorialGuide } from './TutorialGuide';
import { Button } from './Button';
import { Modal } from './Modal';

export function demoPracticePanels(scene: Phaser.Scene) {
  const modal = new Modal(scene, { title: 'Обзор панелей', width: 600, height: 290 });
  let guide: ReturnType<typeof tutorialGuide>;
  const close = () => modal.close();
  const buttons = ['Рюкзак', 'Инвентарь'].map((label, i) => new Button(scene, 135 + i * 254, 67, label, {
    width: 220, height: 68, onClick: close,
  }));
  modal.card.content.add(buttons);
  const show = (step: number) => {
    const target = buttons[step === 0 ? 0 : 1].hit;
    guide = tutorialGuide(scene, {
      message: ['Здесь вещи, которые боец берёт на арену.', 'Здесь хранятся общие вещи игрока.', 'Нажми «Инвентарь», чтобы открыть его.'][step],
      targets: () => {
        const { x, y, width, height } = target.getBounds();
        return [{ x, y, width, height, interactive: step === 2 }];
      },
      onNext: step < 2 ? () => show(step + 1) : undefined, onSkip: close, onMute: close,
    });
  };
  modal.once('destroy', () => guide?.destroy());
  show(0);
}

/** Демонстрация первого трофея в штатном окне победы. Данные живут только внутри примера. */
export function demoTutorialLoot(scene: Phaser.Scene, showError = false) {
  const { firstTrophy } = createOnboardingBattleV1();
  const entry = { uid: 'demo-trophy', itemId: firstTrophy, count: 1 };
  const modal = new BattleResultModal(scene, { won: true, looting: true });
  let guide: ReturnType<typeof tutorialGuide>;
  let cell: number | undefined;
  const confirmSkip = () => {
    const skip = onboardingSkipDialog(scene, false, () => { skip.close(); modal.close(); }, () => skip.close(), true, cell === undefined);
  };
  const render = () => {
    modal.renderSummary('Все кубы Разведчика разбиты.');
    const body = modal.resultContent;
    const hint = 'Перетащи Ювелирный набор в рюкзак или нажми на него.';
    const slots = battleLootSlots(scene, body, modal.card.innerW, 115, modal.footerY - 164, {
      loot: cell === undefined ? [entry] : [],
      bag: [0, 1, 2].map(i => cell === i ? entry : null),
      lesson: { lootIndex: cell === undefined ? 0 : -1, bagIndex: cell ?? -1, hint },
      onTake: (_, to = 0) => {
        cell = to;
        render();
      },
    });
    const done = modal.addActions({ label: 'Завершить пример', onClick: () => modal.close() }).setEnabled(cell !== undefined);
    guide = tutorialGuide(scene, {
      message: cell === undefined ? hint : 'Набор в рюкзаке. С его помощью можно открыть ячейку для камня в оружии.',
      targets: () => cell === undefined
        ? [slots.lootCells[0].hit.getBounds(), ...slots.bagCells.map(s => s.hit.getBounds())]
        : [{ ...slots.bagCells[cell].hit.getBounds(), interactive: false }, done.hit.getBounds()],
      onSkip: confirmSkip,
    });
  };
  render();
  modal.once('destroy', () => guide.destroy());
  if (showError) {
    const error = onboardingErrorDialog(scene, () => error.close(), () => { error.close(); modal.close(); },
      () => { error.close(); confirmSkip(); });
  }
}

export function demoTutorialChoice(scene: Phaser.Scene) {
  const choice = onboardingChoice(scene, () => { choice.close(); demoTutorialLoot(scene); }, () => {
    choice.close();
    const skip = onboardingSkipDialog(scene, false, () => skip.close(), () => { skip.close(); demoTutorialChoice(scene); });
  });
}

export function demoTutorialTrigger(scene: Phaser.Scene) {
  const { player, artifactSlot, artifactGrant } = createOnboardingBattleV1();
  player.equipment[artifactSlot] = { uid: 'demo-artifact', ...artifactGrant };
  openArtifactTrigger(scene, player, artifactSlot, getItem(artifactGrant.itemId).name, () => {}, { mana: 3 });
}
