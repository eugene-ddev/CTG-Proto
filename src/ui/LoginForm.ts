import type Phaser from 'phaser';
import { Button } from './Button';
import { Card } from './Panel';
import { text } from './text';
import { TextField } from './TextField';
import { surfacePalette } from './theme';

export function loginForm(scene: Phaser.Scene, x: number, y: number, maxLength: number, onSubmit: (name: string) => void, autofocus = false) {
  const card = new Card(scene, x, y, 492, 326, { title: 'Новый игрок', transparent: true });
  const { content, innerW: w } = card;
  const { inkQuiet } = surfacePalette(scene, card.surface);
  const field = new TextField(scene, 0, 24, { width: w, maxLength, placeholder: 'Как тебя зовут', onSubmit });
  content.add([
    text(scene, 0, 4, 'ИМЯ ИГРОКА', { size: 12, color: inkQuiet, letterSpacing: 1 }),
    field,
    text(scene, 0, 76, 'Имя видят другие игроки — в списке соперников и в таблице лидеров.', { size: 12, color: inkQuiet, wrap: w }),
    new Button(scene, w / 2, 150, 'Войти', { width: w, height: 52, size: 22, onClick: () => onSubmit(field.text) }),
  ]);
  if (autofocus) field.focus();
  return card;
}
