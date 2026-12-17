import type Phaser from 'phaser';
import { Button } from './Button';
import { Modal } from './Modal';
import { text } from './text';
import { textControl } from './TextControl';
import { TUTORIAL_DIALOG_DEPTH } from './TutorialGuide';

type Choice = [caption: string, action: () => void];

function choices(scene: Phaser.Scene, title: string, body: string, primary: Choice, secondary: Choice) {
  const modal = new Modal(scene, { title, width: 650, height: 282, closable: false }).setDepth(TUTORIAL_DIALOG_DEPTH);
  const { content, innerW: w } = modal.card;
  const buttonWidth = (w - 16) / 2;
  content.add([
    text(scene, 0, 3, body, { size: 20, wrap: w }),
    new Button(scene, buttonWidth / 2, 141, primary[0], { width: buttonWidth, height: 56, onClick: primary[1] }),
    new Button(scene, w - buttonWidth / 2, 141, secondary[0], { width: buttonWidth, height: 56, variant: 'beige', onClick: secondary[1] }),
  ]);
  return modal;
}

export const onboardingChoice = (scene: Phaser.Scene, onStart: () => void, onSkip: () => void) =>
  choices(scene, 'Первый бой', 'Варан готов к бою. Выбери цель атаки, опробуй камень и настрой артефакт. Победи трёх соперников, чтобы оставить Варана себе.',
    ['Начать обучение', onStart], ['Пропустить обучение', onSkip]);

export function onboardingSkipDialog(scene: Phaser.Scene, won: boolean, onConfirm: () => void, onCancel: () => void,
  active = false, openLoot = false) {
  const body = won ? 'Варан, его снаряжение и взятые трофеи останутся у тебя.'
    : (active ? 'Учебный Варан уйдёт с рюкзаком. ' : '') +
      'Ты получишь Фиал яда, Руну сокрушения и Ювелирный набор.';
  return choices(scene, 'Пропустить обучение?', body + (openLoot ? ' Оставшаяся добыча будет потеряна.' : ''),
    ['Продолжить обучение', onCancel], ['Пропустить', onConfirm]);
}

export function onboardingErrorDialog(scene: Phaser.Scene, onRetry: () => void, onExit: () => void, onSkip?: () => void) {
  const modal = choices(scene, 'Нет ответа от сервера', 'Соединение прервалось. Повтори запрос, чтобы вернуться к сохранённому шагу.',
    ['Повторить', onRetry], ['К экрану входа', onExit]);
  if (onSkip) modal.card.content.add(textControl(scene, 0, 76, 'Пропустить обучение', { size: 18, onClick: onSkip }));
  return modal;
}

export const onboardingFreePlay = (scene: Phaser.Scene, onCraft: () => void, onLobby: () => void) =>
  choices(scene, 'Самостоятельная сборка', 'Камни, артефакты и Ювелирный набор уже в инвентаре. Чертёж Варана открыт.',
    ['Собрать Варана', onCraft], ['В лобби', onLobby]);
