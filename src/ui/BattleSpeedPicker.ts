import type Phaser from 'phaser';
import { BATTLE_EQUIPMENT_SLOT_GAP, BATTLE_EQUIPMENT_SLOT_SIZE } from './BattleHud';
import { Button } from './Button';

export const BATTLE_SPEED_INDICES = [0, 1, 2] as const;
export type BattleSpeedIndex = typeof BATTLE_SPEED_INDICES[number];

const SIZE = BATTLE_EQUIPMENT_SLOT_SIZE;
const GAP = BATTLE_EQUIPMENT_SLOT_GAP;
export const BATTLE_SPEED_PICKER_WIDTH = BATTLE_SPEED_INDICES.length * (SIZE + GAP) - GAP;

export function battleSpeedPicker(scene: Phaser.Scene, x: number, y: number, initial: BattleSpeedIndex,
  onSelect: (speed: BattleSpeedIndex) => void) {
  const root = scene.add.container(x, y).setSize(BATTLE_SPEED_PICKER_WIDTH, SIZE);
  const buttons = BATTLE_SPEED_INDICES.map((speed) => new Button(scene, (speed - 1) * (SIZE + GAP), 0, `×${speed + 1}`, {
    width: SIZE, height: SIZE, hoverScale: 1,
    onClick: () => onSelect(speed),
  }));
  const setSelected = (speed: BattleSpeedIndex) => {
    buttons.forEach((button, index) => button.setVariant(index === speed ? 'success' : 'beige'));
  };
  root.add(buttons);
  setSelected(initial);
  return { root, setSelected };
}
