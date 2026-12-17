import { cubeList, type CubeAmounts } from '../data/cubes';
import type Phaser from 'phaser';
import { Button } from './Button';
import { Modal } from './Modal';
import { text } from './text';

export function disassemblyDialog(scene: Phaser.Scene, title: string, subject: string, refund: CubeAmounts, onConfirm: () => void) {
  const m = new Modal(scene, { title, width: 480, height: 260 });
  const { content, innerW: w } = m.card;
  content.add([
    text(scene, w / 2, 30, `${subject}\n${cubeList(refund) || 'После округления кубов нет.'}`, { size: 16, align: 'center', wrap: w }).setOrigin(0.5, 0),
    new Button(scene, w / 2 - 105, 130, 'Отмена', { variant: 'beige', width: 190, height: 48, size: 20, onClick: () => m.close() }),
    new Button(scene, w / 2 + 105, 130, 'Разобрать', {
      variant: 'danger', width: 190, height: 48, size: 20, onClick: () => { onConfirm(); m.close(); },
    }),
  ]);
}
