import type Phaser from 'phaser';
import { staminaRegenFor } from '../core/battle';
import { slotDamage, type CharacterStats } from '../core/character';
import { STAT_LABEL } from '../data/labels';
import { STATS, type CharacterBlueprint, type Item } from '../data/types';
import { hintIcon } from './HintIcon';
import { dottedLine } from './Panel';
import type { ScrollArea } from './ScrollArea';
import { text } from './text';
import { COLOR, STAT_COLOR, WOOD_COLOR, WOOD_STAT_COLOR, usesWoodTheme } from './theme';
import { weaponRow } from './WeaponRow';

const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace('.0', '');
const pct = (v: number) => `${(v * 100).toFixed(1).replace('.0', '')}%`;

interface FighterInfo {
  bp: CharacterBlueprint;
  stats: CharacterStats;
  itemAt(slot: number): Item | null;
}

/** Сведения о бойце для правой колонки. */
export function fillCharacterInfo(scene: Phaser.Scene, area: ScrollArea, gear: FighterInfo) {
  const wood = usesWoodTheme(scene);
  const palette = wood ? WOOD_COLOR : COLOR;
  const statColors = wood ? WOOD_STAT_COLOR : STAT_COLOR;
  const w = area.w;
  const st = gear.stats;
  const c = area.content;
  let y = 0;
  const head = (label: string) => {
    c.add(text(scene, 0, y, label, { size: 12, color: palette.inkQuiet, letterSpacing: 1 }));
    y += 20;
  };
  const row = (label: string, value: string, color?: string, swatch?: number, hint?: { title: string; note: string }) => {
    const r = scene.add.container(0, y);
    let lx = 0;
    if (swatch !== undefined) {
      r.add(scene.add.rectangle(0, 8, 10, 10, swatch).setOrigin(0, 0.5).setStrokeStyle(1, 0x000000, 0.35));
      lx += 16;
    }
    r.add(text(scene, lx, 0, label, { size: 13, color: palette.ink }));
    const valueText = text(scene, w, 0, value, { kind: 'mono', size: 13, color: color ?? palette.ink }).setOrigin(1, 0);
    r.add(valueText);
    // пояснение к значению — значок «?» с подсказкой, а не длинный текст в строке
    if (hint) r.add(hintIcon(scene, w - valueText.width - 12, 8, () => hint));
    c.add(r);
    y += 20;
  };
  const line = () => {
    y += 4;
    c.add(dottedLine(scene, 0, y, w));
    y += 8;
  };
  head('СТАТЫ · КУБЫ · ОЧКИ');
  for (const s of STATS) {
    const lost = st.base[s] - st.current[s];
    row(STAT_LABEL[s], `${st.cubes[s]} · ${fmt1(st.current[s])}${lost > 0.01 ? ` (−${fmt1(lost)})` : ''}`, st.cubes[s] ? palette.ink : palette.inkQuiet, statColors[s]);
  }
  line();
  head('В БОЮ');
  const noCrit = !st.cubes.Strength ? 'Нет живых кубов Силы.' : st.disabled.includes('Luck') ? 'Нет кубов Удачи.' : '';
  row('Крит', noCrit ? '0%' : pct(st.crit), noCrit ? palette.lose : undefined, undefined, noCrit ? { title: 'Крита нет', note: `${noCrit} Крит работает, пока у бойца есть хотя бы один живой куб Силы и кубы Удачи.` } : undefined);
  row('Уворот', st.cubes.Dexterity ? pct(st.dodge) : '0%', st.cubes.Dexterity ? undefined : palette.lose, undefined,
    st.cubes.Dexterity ? undefined : { title: 'Уворота нет', note: 'Нет живых кубов Ловкости. Уворот работает, пока у бойца есть хотя бы один живой куб Ловкости.' });
  const regen = staminaRegenFor(st.maxStamina);
  row('Выносливость', `${fmt1(st.maxStamina)} (${regen >= st.maxStamina ? 'вся за ход' : `+${fmt1(regen)}/ход`})`, st.maxStamina > 0 ? undefined : palette.lose);
  row('Мана', `${fmt1(st.maxMana)} (+2/ход)`);
  row('Броня режет', pct(st.armorAbsorb));
  line();
  head('УДАРЫ И АРТЕФАКТЫ');
  let any = false;
  gear.bp.slots.forEach((sl, i) => {
    const item = gear.itemAt(i);
    if (!item || (item.kind !== 'weapon' && item.kind !== 'artifact')) return;
    any = true;
    const a = item.ability;
    const hit = a.type !== 'ApplyEffect' && a.damage > 0;
    const dmg = hit ? slotDamage(item, st) : null;
    const details: string[] = [];
    if (dmg) details.push(`~${fmt1(dmg.perTurn)}/ход`);
    if (a.staminaCost) details.push(`${a.staminaCost} вын.`);
    if (a.manaCost && dmg) details.push(`${a.manaCost} маны`);
    const warn = a.manaCost > st.maxMana ? 'не хватит маны — нужен Интеллект' : a.staminaCost > st.maxStamina ? 'не хватит выносливости' : '';
    const made = weaponRow(scene, 0, y, w, {
      label: sl.type === 'Hand' ? (sl.isLeftHand ? 'Л' : 'П') : 'А',
      name: item.name,
      level: item.itemLevel,
      cooldown: a.cooldown,
      ...(dmg ? { damage: dmg.damage, hits: dmg.hits } : { cost: `${a.manaCost} маны` }),
      ...(details.length ? { details: details.join(' · ') } : {}),
      ...(warn ? { warn } : {}),
    });
    c.add(made.row);
    y += made.height + 4;
  });
  if (!any) {
    c.add(text(scene, 0, y, 'Руки пусты — бьёт кулаком (20).', { size: 13, color: palette.inkQuiet }));
    c.add(text(scene, 0, y + 18, 'Оружие — клик по ячейке руки.', { size: 13, color: palette.inkQuiet }));
    y += 36;
  }
  // пояснение про обе руки — в самом низу, под строками оружия
  if (gear.bp.slots.filter((sl, i) => sl.type === 'Hand' && gear.itemAt(i)).length > 1) {
    y += area.addLines(0, y + 2, 'За ход бьют обе руки, если готовы и хватает выносливости.', { size: 12, color: palette.inkQuiet, wrap: w });
    y += 8;
  }
  area.layout(y);
}
