import type Phaser from 'phaser';
import { staminaRegenFor } from '../core/battle';
import { artifactSettingsOf, slotDamage, type CharacterStats } from '../core/character';
import type { CharacterState } from '../core/state';
import { equipmentAbility } from '../data/catalog';
import { STAT_LABEL } from '../data/labels';
import { STATS, type CharacterBlueprint, type Item } from '../data/types';
import { shade } from '../render/iso';
import { INFO_ICON_BUTTON_SIZE } from './IconControls';
import { dottedLine } from './Panel';
import type { ScrollArea } from './ScrollArea';
import { statCube } from './StatCube';
import { COMBAT_STAT_DESCRIPTION, STAT_DESCRIPTION, STAT_ROW_HEIGHT, combatStatRow, statInfoButton } from './StatInfo';
import { text } from './text';
import { STAT_COLOR, WOOD_STAT_COLOR, surfacePalette, usesWoodTheme, type ContentSurface } from './theme';
import { weaponRow } from './WeaponRow';
import { lighten } from './VoxelView';

const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace('.0', '');
const pct = (v: number) => `${(v * 100).toFixed(1).replace('.0', '')}%`;

interface FighterInfo {
  bp: CharacterBlueprint;
  stats: CharacterStats;
  itemAt(slot: number): Item | null;
}

/** Сведения о бойце для правой колонки. */
export function fillCharacterInfo(scene: Phaser.Scene, area: ScrollArea, character: CharacterState, gear: FighterInfo, surface?: ContentSurface) {
  const wood = usesWoodTheme(scene);
  const palette = surfacePalette(scene, surface);
  const statColors = wood ? WOOD_STAT_COLOR : STAT_COLOR;
  const w = area.w;
  const infoX = w - INFO_ICON_BUTTON_SIZE / 2;
  const valueX = w - INFO_ICON_BUTTON_SIZE - 6;
  const st = gear.stats;
  const c = area.content;
  let y = 0;
  const head = (label: string) => {
    c.add(text(scene, 0, y, label, { size: 12, color: palette.inkQuiet, letterSpacing: 1 }));
    y += 20;
  };
  const line = () => {
    y += 4;
    c.add(scene.add.container(0, y, [dottedLine(scene, 0, 0, w, palette.divider), scene.add.zone(0, 0, w, 1).setOrigin(0)]));
    y += 8;
  };
  head('ХАРАКТЕРИСТИКИ');
  const statSize = 14;
  const longest = Math.max(...STATS.map((s) => fmt1(st.current[s]).length));
  const separatorX = valueX - Math.max(3, longest) * 9 - 5;
  const rowCenter = STAT_ROW_HEIGHT / 2;
  for (const s of STATS) {
    const count = st.cubes[s];
    const total = st.current[s];
    const bonus = total - count;
    const lost = st.base[s] - st.current[s];
    const r = scene.add.container(0, y);
    const label = STAT_LABEL[s];
    const number = (x: number, value: string, color: string) => text(scene, x, rowCenter, value, { kind: 'mono', size: statSize, color }).setOrigin(1, 0.5);
    const swatch = palette.dark ? lighten(statColors[s], 0.6) : shade(statColors[s], wood ? 0.53 : 0.68);
    const color = `#${swatch.toString(16).padStart(6, '0')}`;
    const suffix = bonus > 0.01 ? number(separatorX - 8, ` + ${fmt1(bonus)})`, palette.inkQuiet) : null;
    const cubes = number(separatorX - 8 - (suffix?.width ?? 0), String(count), color);
    const cubeX = cubes.x - cubes.width - 8;
    r.add([
      text(scene, 0, rowCenter, label, { size: 13, color: palette.ink }).setOrigin(0, 0.5),
      statCube(scene, cubeX, rowCenter, 11, s, surface), cubes,
      text(scene, separatorX, rowCenter, '·', { kind: 'mono', size: statSize, color: palette.inkQuiet }).setOrigin(0.5),
      number(valueX, fmt1(total), palette.dark ? '#93c8ff' : '#174d88'),
      statInfoButton(scene, infoX, rowCenter, {
        title: label, value: fmt1(total), description: STAT_DESCRIPTION[s],
        warning: lost > 0.01 ? `Разбитые кубы снизили характеристику на ${fmt1(lost)}.` : undefined,
      }, palette.iconTone),
    ]);
    if (suffix) r.add([suffix, number(cubeX - 5, '(', palette.inkQuiet)]);
    c.add(r);
    y += STAT_ROW_HEIGHT;
  }
  line();
  head('БОЙ');
  const noCrit = !st.cubes.Strength ? 'Нет живых кубов Силы.' : st.disabled.includes('Luck') ? 'Нет кубов Удачи.' : undefined;
  const noDodge = st.cubes.Dexterity ? undefined : 'Нет живых кубов Ловкости.';
  const regen = staminaRegenFor(st.maxStamina);
  const combatStats = [
    { title: 'Крит', value: noCrit ? '0%' : pct(st.crit), description: COMBAT_STAT_DESCRIPTION.Crit, warning: noCrit },
    { title: 'Уворот', value: noDodge ? '0%' : pct(st.dodge), description: COMBAT_STAT_DESCRIPTION.Dodge, warning: noDodge },
    {
      title: 'Выносливость', value: `${fmt1(st.maxStamina)} (${regen >= st.maxStamina ? 'вся за ход' : `+${fmt1(regen)}/ход`})`,
      description: `${COMBAT_STAT_DESCRIPTION.Stamina} В скобках указано, сколько восстанавливается за ход.`,
      danger: st.maxStamina <= 0,
    },
    { title: 'Мана', value: `${fmt1(st.maxMana)} на бой`, description: COMBAT_STAT_DESCRIPTION.Mana },
    { title: 'Броня режет', value: pct(st.armorAbsorb), description: COMBAT_STAT_DESCRIPTION.Armor },
  ];
  for (const info of combatStats) {
    const { row, height } = combatStatRow(scene, y, w, info, surface);
    c.add(row);
    y += height;
  }
  line();
  head('УДАРЫ И АРТЕФАКТЫ');
  let any = false;
  gear.bp.slots.forEach((sl, i) => {
    const item = gear.itemAt(i);
    if (!item || (item.kind !== 'weapon' && item.kind !== 'artifact')) return;
    any = true;
    const settings = item.artifact ? artifactSettingsOf(character, i) : undefined;
    const a = equipmentAbility(item, settings?.trigger);
    const hit = a.type !== 'ApplyEffect' && a.damage > 0;
    const dmg = hit ? slotDamage(item, st) : null;
    const details: string[] = [];
    if (dmg) details.push(`~${fmt1(dmg.perTurn)}/ход`);
    if (a.staminaCost) details.push(`${a.staminaCost} вын.`);
    if (a.manaCost && dmg) details.push(`${a.manaCost} маны`);
    const warn = a.manaCost > st.maxMana || (settings && st.cubes.Intelligence === 0) ? 'не хватит маны — нужен Интеллект' : a.staminaCost > st.maxStamina ? 'не хватит выносливости' : '';
    const made = weaponRow(scene, 0, y, w, {
      label: sl.type === 'Hand' ? (sl.isLeftHand ? 'Л' : 'П') : 'А',
      name: item.name,
      level: item.itemLevel,
      ...(dmg ? { damage: dmg.damage, hits: dmg.hits, cooldown: a.cooldown } : { cost: `${a.manaCost} маны` }),
      ...(details.length ? { details: details.join(' · ') } : {}),
      ...(warn ? { warn } : {}),
    }, surface);
    c.add(made.row);
    y += made.height + 4;
  });
  if (!any) {
    y += area.addLines(0, y, 'Руки пусты — бьёт кулаком (20).\nОружие — клик по ячейке руки.', { size: 13, color: palette.inkQuiet, wrap: w, lineGap: 2 });
  }
  // пояснение про обе руки — в самом низу, под строками оружия
  if (gear.bp.slots.filter((sl, i) => sl.type === 'Hand' && gear.itemAt(i)).length > 1) {
    y += area.addLines(0, y + 2, 'За ход бьют обе руки, если готовы и хватает выносливости.', { size: 12, color: palette.inkQuiet, wrap: w });
    y += 8;
  }
  area.layout(y);
}
