import type Phaser from 'phaser';
import { rankedArenaUnlocked, RANKED_BOT_WINS } from '../core/arena';
import { Button } from './Button';
import { text } from './text';
import { WOOD_COLOR } from './theme';

export function arenaEntryButtons(scene: Phaser.Scene, x: number, y: number, botVictories: number,
  onBots: () => void, onPlayers: () => void) {
  const unlocked = rankedArenaUnlocked({ botVictories });
  const bots = new Button(scene, -170, 0, 'На арену', {
    variant: 'wood', width: 320, height: 72, size: 26, onClick: onBots,
  });
  const ranked = new Button(scene, 170, 0, 'Рейтинговая арена', {
    variant: 'brown', width: 320, height: 72, size: 26, onClick: onPlayers,
  }).setEnabled(unlocked);
  const row = scene.add.container(x, y, [bots, ranked]);
  const progress = unlocked ? undefined : text(scene, 170, 40, `Победы над ботами · ${botVictories}/${RANKED_BOT_WINS}`,
    { size: 14, color: WOOD_COLOR.light }).setOrigin(0.5, 0);
  if (progress) row.add(progress);
  return { row, progress };
}
