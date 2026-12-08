import type Phaser from 'phaser';
import { Button } from './Button';
import { RoundIconButton } from './RoundIconButton';
import { uiIcon } from './UiIcon';

export type CloseButtonStyle = 'parchment' | 'bezel' | 'rivetedWood';

export function closeIconButton(
  scene: Phaser.Scene, x: number, y: number, size: number, style: CloseButtonStyle, onClick: () => void, hoverScale?: number,
) {
  const icon = uiIcon(scene, 'close', style === 'parchment' ? 'dark' : 'light', size * 0.44);
  return style === 'parchment'
    ? new Button(scene, x, y, '', { variant: 'beige', width: size, height: size, icon, onClick, hoverScale })
    : new RoundIconButton(scene, x, y, { style, size, icon, onClick });
}
