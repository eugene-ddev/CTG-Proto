import type Phaser from 'phaser';
import { itemOf } from '../core/character';
import { getBlueprint, hasBlueprint, hasItem } from '../data/catalog';
import { skinColorOf, skinPatternOf } from '../data/skins';
import type { CharacterBlueprint } from '../data/types';
import type { Rival } from '../net/client';
import { Button } from './Button';
import { text } from './text';
import { WOOD_STAT_COLOR as STAT_COLOR, surfacePalette, type ContentSurface } from './theme';
import { voxelIcon } from './VoxelIcon';

export const RIVAL_ROW_HEIGHT = 92;

export function rivalRow(scene: Phaser.Scene, body: Phaser.GameObjects.Container, r: Rival, y: number, w: number, onChallenge: () => void, surface?: ContentSurface) {
  const palette = surfacePalette(scene, surface);
  const snap = r.snapshot;
  const known = hasBlueprint(snap.blueprintId);
  if (known) {
    const bp = getBlueprint(snap.blueprintId) as CharacterBlueprint;
    body.add(voxelIcon(scene, 52, y + 42, {
      blocks: bp.blocks, width: 92, height: 72, maxBlockPx: 11, yaw: 270,
      colorOf: (i) => skinColorOf(snap.blueprintId, snap.skinId, i) ?? STAT_COLOR[snap.blockStats[i]],
      pattern: skinPatternOf(snap.blueprintId, snap.skinId),
    }));
  }
  body.add(text(scene, 116, y + 6, r.name, { kind: 'display', size: 24, surface }));
  body.add(text(scene, 116, y + 38, `рейтинг ${r.rating} · побед ${r.wins} · поражений ${r.losses}`, { size: 13, color: palette.inkQuiet }));
  const weapons = snap.equipment.filter((e): e is NonNullable<typeof e> => !!e && hasItem(e.itemId)).map((e) => itemOf(e).name);
  const fighter = `${snap.charName}${known ? ` · ${getBlueprint(snap.blueprintId).name} · ${snap.blockStats.length} куб.` : ''} · ${weapons.length ? weapons.join(', ') : 'без оружия'}`;
  body.add(text(scene, 116, y + 58, fighter, { size: 13, wrap: w - 116 - 330, surface }));
  // сколько рейтинга за победу и за поражение
  body.add(text(scene, w - 300, y + 14, 'победа', { size: 12, color: palette.inkQuiet }).setOrigin(0.5, 0));
  body.add(text(scene, w - 300, y + 30, `+${r.winDelta}`, { kind: 'mono', size: 24, weight: 700, color: palette.win }).setOrigin(0.5, 0));
  body.add(text(scene, w - 220, y + 14, 'поражение', { size: 12, color: palette.inkQuiet }).setOrigin(0.5, 0));
  body.add(text(scene, w - 220, y + 30, `${r.loseDelta}`, { kind: 'mono', size: 24, weight: 700, color: palette.lose }).setOrigin(0.5, 0));
  body.add(
    new Button(scene, w - 80, y + 42, 'Вызвать', {
      width: 150, height: 50, size: 20,
      onClick: onChallenge,
    }),
  );
  const line = scene.add.graphics();
  line.fillStyle(palette.divider, 0.35).fillRect(0, y + RIVAL_ROW_HEIGHT - 8, w, 1);
  body.add(line);
}
