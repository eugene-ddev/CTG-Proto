import type Phaser from 'phaser';
import type { Stat } from '../data/types';
import { INFO_ICON_BUTTON_SIZE, outlinedInfoIconButton } from './IconControls';
import { Modal } from './Modal';
import { text } from './text';
import { COLOR, WOOD_COLOR, surfacePalette, usesWoodTheme, type ContentSurface } from './theme';
import type { UiIconTone } from './UiIcon';

export const STAT_DESCRIPTION: Record<Stat, string> = {
  Armor: 'Снижает входящий физический урон. Долю снижения показывает строка «Броня режет».',
  Strength: 'Повышает урон силового оружия и шанс крита. Для крита нужен хотя бы один живой куб Силы.',
  Dexterity: 'Повышает урон оружия Ловкости и шанс уворота. Для уворота нужен хотя бы один живой куб Ловкости.',
  Intelligence: 'Определяет начальный запас маны. Она расходуется при срабатывании артефактов.',
  Stamina: 'Определяет запас выносливости на удары и сколько выносливости восстанавливается за ход.',
  Luck: 'Повышает шанс крита и уворота. Если Удача отключена, боец теряет возможность нанести критический удар.',
};

export const COMBAT_STAT_DESCRIPTION = {
  Crit: 'Шанс нанести критический удар. Растёт от Удачи и Силы. Для крита нужны активная Удача и хотя бы один живой куб Силы.',
  Dodge: 'Шанс уклониться от удара. Растёт от Удачи и Ловкости. Для уворота нужны активная Ловкость и хотя бы один её живой куб.',
  Stamina: 'Запас выносливости на удары.',
  Mana: 'Стартовый запас маны на бой. Артефакты расходуют его при срабатывании.',
  Armor: 'Доля физического урона, которую поглощает броня. Удар с пробитием брони поглощается слабее.',
};

export const STAT_ROW_HEIGHT = INFO_ICON_BUTTON_SIZE + 2;

interface StatInfo {
  title: string;
  value: string;
  description: string;
  warning?: string;
  danger?: boolean;
}

export function openStatInfo(scene: Phaser.Scene, info: StatInfo) {
  const width = 410;
  const wrap = width - 52;
  const palette = usesWoodTheme(scene) ? WOOD_COLOR : COLOR;
  const value = text(scene, 0, 0, info.value, { kind: 'mono', size: 20, color: info.danger || info.warning ? palette.lose : palette.ink });
  const body = text(scene, 0, value.height + 12, info.description, { size: 17, wrap }).setLineSpacing(4);
  const warning = info.warning
    ? text(scene, 0, body.y + body.height + 10, info.warning, { size: 15, wrap, color: palette.lose }).setLineSpacing(3)
    : null;
  const last = warning ?? body;
  // Высота учитывает заголовок Card, внутренние отступы Modal и переносы текста.
  const header = 46;
  const height = 52 + header + last.y + last.height + 6;
  const modal = new Modal(scene, { title: info.title, width, height });
  modal.card.content.add([value, body]);
  if (warning) modal.card.content.add(warning);
  return modal;
}

export function statInfoButton(scene: Phaser.Scene, x: number, y: number, info: StatInfo, tone: UiIconTone = 'dark') {
  return outlinedInfoIconButton(scene, x, y, tone, () => openStatInfo(scene, info));
}

export function combatStatRow(scene: Phaser.Scene, y: number, width: number, info: StatInfo, surface?: ContentSurface) {
  const palette = surfacePalette(scene, surface);
  const valueX = width - INFO_ICON_BUTTON_SIZE - 6;
  const title = text(scene, 0, 0, info.title, { size: 13, color: palette.ink });
  const value = text(scene, valueX, 0, info.value, {
    kind: 'mono', size: 13, align: 'right', wrap: valueX - title.width - 10,
    color: info.danger || info.warning ? palette.lose : palette.ink,
  }).setOrigin(1, 0);
  const height = Math.max(STAT_ROW_HEIGHT, value.height + 4);
  const row = scene.add.container(0, y, [
    title.setY((height - title.height) / 2),
    value.setY((height - value.height) / 2),
    statInfoButton(scene, width - INFO_ICON_BUTTON_SIZE / 2, height / 2, info, palette.iconTone),
  ]);
  return { row, height };
}
