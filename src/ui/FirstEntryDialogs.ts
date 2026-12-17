import type Phaser from 'phaser';
import { starterFighter } from '../core/firstEntry';
import { itemOf } from '../core/character';
import { getBlueprint, itemModel } from '../data/catalog';
import { FACE_RIGHT } from '../render/anim';
import { Button } from './Button';
import { Modal } from './Modal';
import { modelView } from './modelView';
import { text } from './text';
import { WOOD_COLOR, WOOD_STAT_COLOR } from './theme';

export function welcomeDialog(scene: Phaser.Scene, onContinue: () => Promise<boolean>) {
  const modal = new Modal(scene, { title: 'Приветствуем в CUBER ARENA', width: 580, height: 285, closable: false });
  const { content, innerW, innerH } = modal.card;
  const body = text(scene, innerW / 2, 14,
    'Это мир, где каждый предмет собирается из конструктора Cuber.\nСобирай персонажа, оружие, зелья — и в бой!',
    { size: 18, wrap: innerW - 20, align: 'center' }).setOrigin(0.5, 0).setLineSpacing(6);
  const error = text(scene, innerW / 2, innerH - 81, '', { size: 14, color: WOOD_COLOR.lose }).setOrigin(0.5);
  const button = new Button(scene, innerW / 2, innerH - 29, 'Продолжить', { width: 220, height: 48, onClick: async () => {
    button.setEnabled(false);
    error.setText('');
    if (await onContinue() || !modal.active) return;
    error.setText('Не удалось сохранить. Попробуй ещё раз.');
    button.setEnabled(true);
  } });
  content.add([body, error, button]);
  return modal;
}

export function starterDialog(scene: Phaser.Scene, onChoose: (take: boolean) => Promise<boolean>) {
  const modal = new Modal(scene, { title: 'Твой первый персонаж', width: 570, height: 440, closable: false });
  const { content, innerW, innerH } = modal.card;
  const fighter = starterFighter();
  const bp = getBlueprint(fighter.blueprintId);
  if (bp.kind !== 'character') throw new Error('Для стартового бойца нужен чертёж персонажа');
  const preview = modelView(scene, innerW / 2, 105, {
    blocks: bp.blocks, width: 360, height: 196, maxBlockPx: 32, yaw: FACE_RIGHT,
    colorOf: i => WOOD_STAT_COLOR[fighter.blockStats[i]], slots: bp.slots, interactive: true, slotMarkers: false,
    equipped: fighter.equipment.map(entry => entry ? itemModel(itemOf(entry).id) : null),
  });
  const body = text(scene, innerW / 2, 208,
    'Мы подготовили для тебя твоего первого персонажа. Можешь взять его или собрать сам.',
    { size: 17, wrap: innerW - 24, align: 'center' }).setOrigin(0.5, 0);
  const error = text(scene, innerW / 2, innerH - 69, '', { size: 14, color: WOOD_COLOR.lose }).setOrigin(0.5);
  const buttons = [false, true].map((take, index) => new Button(scene, innerW / 2 + (index ? 105 : -105), innerH - 26,
    take ? 'Взять' : 'Собрать', { width: 190, height: 48, variant: take ? 'wood' : 'beige', onClick: async () => {
      buttons.forEach(button => button.setEnabled(false));
      error.setText('');
      if (await onChoose(take) || !modal.active) return;
      error.setText('Не удалось сохранить выбор. Попробуй ещё раз.');
      buttons.forEach(button => button.setEnabled(true));
    } }));
  content.add([preview, body, error, ...buttons]);
  return modal;
}
