import type Phaser from 'phaser';
import { THRESHOLDS, critOf, dodgeOf, hasAliveCube, isDisabled, perkOf, slotDamageValue, type Fighter } from '../core/battle';
import { armorAbsorb } from '../core/character';
import { getBlueprint } from '../data/catalog';
import { itemDescription, itemRows, STAT_SHORT } from '../data/labels';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { FACE_LEFT, FACE_RIGHT } from '../render/anim';
import { Card, dottedLine } from './Panel';
import { hintIcon } from './HintIcon';
import { createItemIcon } from './ItemIcon';
import { modelView } from './modelView';
import { Slot } from './Slot';
import { text } from './text';
import { COLOR, STAT_COLOR, WOOD_COLOR, WOOD_STAT_COLOR, usesWoodTheme } from './theme';
import { withUpgrade } from './upgradeTip';
import { weaponRow } from './WeaponRow';

const pct = (v: number) => `${(v * 100).toFixed(1).replace('.0', '')}%`;

/** Сравнение перед боем: модель и снаряжение слева, урон и боевые статы справа. */
export function fighterCard(
  scene: Phaser.Scene, x: number, top: number, width: number, height: number,
  title: string, f: Fighter, sub: string, levels: Array<number | null>,
) {
  const wood = usesWoodTheme(scene);
  const palette = wood ? WOOD_COLOR : COLOR;
  const statColors = wood ? WOOD_STAT_COLOR : STAT_COLOR;
  const disabled = f.side === 'enemy' ? THRESHOLDS.stats.filter((stat) => isDisabled(f, stat)) : [];
  const aside = `${f.aliveBlocks} куб.${disabled.length ? ` · откл.: ${disabled.map((stat) => STAT_SHORT[stat]).join(', ')}` : ''}`;
  const card = new Card(scene, x, top, width, height, { title, aside });
  const c = card.content;
  const w = card.innerW;
  const bp = getBlueprint(f.blueprintId);
  const compact = height < 360;
  const mw = Math.round(w * (compact ? 0.45 : 262 / 538));
  // под моделью — ячейки снаряжения: наведи, чтобы посмотреть предмет
  const slotSize = compact ? 38 : 44;
  const modelH = card.innerH - slotSize - 30;
  const view = modelView(scene, mw / 2, modelH / 2 - 4, {
    blocks: bp.blocks, width: mw - 24, height: modelH - 10, maxBlockPx: 26, interactive: true, showFront: true,
    colorOf: (i) => skinColorOf(f.blueprintId, f.skinId, i) ?? statColors[f.blocks[i].stat],
    pattern: skinPatternOf(f.blueprintId, f.skinId),
    lookOf: (i) => (f.blocks[i].alive ? 'solid' : 'broken'),
    yaw: f.side === 'enemy' ? FACE_LEFT : FACE_RIGHT,
    // без оружия на модели: на превью важны кубы и путь раскопки, оружие — в ячейках под моделью
  });
  c.add(view);
  const gap = Math.min(8, (mw - 12 - f.slots.length * slotSize) / Math.max(1, f.slots.length - 1));
  const rowW = f.slots.length * slotSize + (f.slots.length - 1) * gap;
  f.slots.forEach((sl, i) => {
    const item = sl.item;
    const label = sl.type === 'Hand' ? (sl.isLeftHand ? 'Л' : 'П') : 'А';
    const cell = new Slot(scene, (mw - rowW) / 2 + slotSize / 2 + i * (slotSize + gap), card.innerH - slotSize / 2 - 4, {
      size: slotSize,
      label,
      tooltip: () =>
        item
          ? withUpgrade({ title: item.name, rows: itemRows(item).map((r) => [r.label, r.value, r.color] as [string, string, string?]), note: itemDescription(item) }, item)
          : { title: sl.type === 'Hand' ? 'Пустая рука' : 'Пустой слот артефакта', note: sl.type === 'Hand' ? 'Кулаком бьёт, только если оружия нет ни в одной руке.' : undefined },
    });
    if (item) cell.setContent(createItemIcon(scene, item, wood ? Math.round(slotSize * 0.52) : slotSize - 14)).setItemGems(item);
    c.add(cell);
  });
  const x0 = mw + 16;
  const iw = w - x0;
  c.add(text(scene, x0, 0, f.name, { kind: 'display', size: 22 }));
  const subY = compact ? 25 : 28;
  const subText = text(scene, x0, subY, sub, { size: compact ? 12 : 13, color: palette.inkQuiet, wrap: iw });
  c.add(subText);
  let y = Math.max(compact ? 44 : 52, subY + subText.height + 6);
  c.add(dottedLine(scene, x0, y, w));
  y += 8;
  f.slots.forEach((s, i) => {
    if (s.type !== 'Hand' && !s.item) return;
    const dmg = slotDamageValue(f, s);
    const label = s.type === 'Hand' ? (s.isLeftHand ? 'Л' : 'П') : 'А';
    // пустая рука бьёт кулаком, только если оружия нет ни в одной руке (0.0.54) — иначе «пусто»
    const a = s.ability;
    const hit = !!a && a.type !== 'ApplyEffect';
    const made = weaponRow(scene, x0, y, iw, {
      label,
      name: s.item ? s.item.name : a ? 'Кулак' : 'пусто',
      level: s.item ? levels[i] : null,
      empty: !a,
      ...(a ? { cooldown: a.cooldown } : {}),
      // число ударов — с учётом свойства уровня (кинжал ур. 2–3 бьёт трижды)
      ...(hit ? { damage: dmg, hits: perkOf(s.item).hits ?? a.hits } : a ? { cost: `${a.manaCost} маны` } : {}),
    });
    c.add(made.row);
    y += made.height;
  });
  y += 4;
  c.add(dottedLine(scene, x0, y, w));
  y += 8;
  const critOff = !hasAliveCube(f, 'Strength') ? 'Нет живых кубов Силы.' : critOf(f) === 0 ? (f.cubeTotals.Luck === 0 ? 'Нет кубов Удачи.' : 'Удача отключена: разбито больше половины её кубов.') : '';
  const dodgeOff = !hasAliveCube(f, 'Dexterity') ? 'Нет живых кубов Ловкости.' : dodgeOf(f) === 0 ? 'Ловкость отключена: разбито больше половины её кубов.' : '';
  const rows: Array<[string, string, string?, { title: string; note: string }?]> = [
    ...(f.side === 'player' && f.aliveBlocks < f.blocks.length
      ? ([['Разбито', `${f.blocks.length - f.aliveBlocks}`, palette.lose, { title: 'Разбитые кубы', note: 'Между боями кубы можно восстановить встроенными зельями.' }]] as Array<[string, string, string?, { title: string; note: string }?]>)
      : []),
    critOff ? ['Крит', '0%', palette.lose, { title: 'Крита нет', note: `${critOff} Крит работает, пока есть хотя бы один живой куб Силы и не отключена Удача.` }] : ['Крит', pct(critOf(f))],
    dodgeOff ? ['Уворот', '0%', palette.lose, { title: 'Уворота нет', note: `${dodgeOff} Уворот работает, пока есть хотя бы один живой куб Ловкости.` }] : ['Уворот', pct(dodgeOf(f))],
    ['Выносливость', `${Math.round(f.maxStamina)}`],
    ['Мана', `${Math.round(f.maxMana)}`],
    ['Броня режет', pct(armorAbsorb(f.stats.Armor))],
  ];
  for (const [k, v, color, hint] of rows) {
    c.add(text(scene, x0, y, k, { size: 13 }));
    const valueText = text(scene, w, y, v, { kind: 'mono', size: 13, ...(color ? { color } : {}) }).setOrigin(1, 0);
    c.add(valueText);
    if (hint) c.add(hintIcon(scene, w - valueText.width - 12, y + 8, () => hint));
    y += compact ? 16 : 19;
  }
  return { view, card };
}
