import type Phaser from 'phaser';
import { THRESHOLDS, critOf, dodgeOf, hasAliveCube, isDisabled, perkOf, slotDamageValue, type Fighter } from '../core/battle';
import { armorAbsorb, statValue } from '../core/character';
import { getBlueprint } from '../data/catalog';
import { STATS, type CharacterBlueprint } from '../data/types';
import { itemDescription, itemRows, STAT_LABEL, STAT_SHORT } from '../data/labels';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { FACE_LEFT, FACE_RIGHT } from '../render/anim';
import { Button } from './Button';
import { closeIconButton } from './CloseIconButton';
import { dottedLine } from './Panel';
import { panelHeading } from './PanelHeading';
import { createItemIcon } from './ItemIcon';
import { modelView } from './modelView';
import { RUCKSACK_EQUIPMENT_SLOT_SIZE } from './RucksackPanel';
import { ScrollArea } from './ScrollArea';
import { Slot } from './Slot';
import { COMBAT_STAT_DESCRIPTION, combatStatRow } from './StatInfo';
import { text } from './text';
import { STAT_COLOR, WOOD_STAT_COLOR, surfacePalette, usesWoodTheme } from './theme';
import { attachTooltip, Tooltip } from './Tooltip';
import { withUpgrade } from './upgradeTip';
import { weaponRow } from './WeaponRow';

const pct = (v: number) => `${(v * 100).toFixed(1).replace('.0', '')}%`;
const MODEL_Y_OFFSET = 12;

export interface FighterInfoAction {
  label: string;
  enabled?: boolean;
  onClick: () => void;
  onButton?: (button: Button) => void;
}

interface FighterCardOptions {
  inRucksack?: boolean;
  /** Верхняя часть сцены зарезервирована под пояс зелий; слоты остаются на месте. */
  modelTopInset?: number;
}

const emptyHandTip = {
  title: 'Пустая рука',
  note: 'Кулаком бьёт, только если оружия нет ни в одной руке.',
};

function slotTip(sl: Fighter['slots'][number]) {
  const { item } = sl;
  if (!item) return sl.type === 'Hand' ? emptyHandTip : null;
  return withUpgrade({ title: item.name, rows: itemRows(item, sl.artifact?.settings).map((r) => [r.label, r.value, r.color] as [string, string, string?]), note: itemDescription(item) }, item);
}

/** Одна сторона общей панели подготовки к бою. */
export function fighterCard(
  scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, width: number, height: number,
  f: Fighter, name: string, onPick: (index: number) => void, { inRucksack = false, modelTopInset = 0 }: FighterCardOptions = {},
) {
  const wood = usesWoodTheme(scene);
  const palette = surfacePalette(scene, 'arena');
  const statColors = wood ? WOOD_STAT_COLOR : STAT_COLOR;
  const disabled = f.side === 'enemy' ? THRESHOLDS.stats.filter((stat) => isDisabled(f, stat)) : [];
  const aside = `${f.aliveBlocks} куб.${disabled.length ? ` · откл.: ${disabled.map((stat) => STAT_SHORT[stat]).join(', ')}` : ''}`;
  const root = scene.add.container(x, 0);
  parent.add(root);
  const asideText = text(scene, width, 11, aside.toUpperCase(), { size: 12, color: palette.inkQuiet, letterSpacing: 0.7 }).setOrigin(1, 0.5);
  root.add([panelHeading(scene, 0, 11, name, { width: width - asideText.width - 16, surface: 'arena' }), asideText, dottedLine(scene, 0, 28, width, palette.divider)]);
  const top = 40;
  const gap = 18;
  const modelW = Math.round(width / 2);
  const infoW = width - modelW - gap;
  const stage = { x: f.side === 'player' ? infoW + gap : 0, y: top, w: modelW, h: height - top - 52 };
  const bp = getBlueprint(f.blueprintId) as CharacterBlueprint;
  const slotRefs = bp.slots.flatMap((slot, i) => slot.type === 'Hand' || slot.type === 'Artifact' ? [i] : []);
  const modelH = stage.h - modelTopInset;
  const view = modelView(scene, stage.x + modelW / 2, stage.y + modelTopInset + modelH / 2 + MODEL_Y_OFFSET, {
    blocks: bp.blocks, width: modelW - 20, height: modelH - 12, maxBlockPx: 26, interactive: true, showFront: true,
    colorOf: (i) => skinColorOf(f.blueprintId, f.skinId, i) ?? statColors[f.blocks[i].stat],
    pattern: skinPatternOf(f.blueprintId, f.skinId),
    lookOf: (i) => (f.blocks[i].alive ? 'solid' : 'broken'),
    yaw: f.side === 'enemy' ? FACE_LEFT : FACE_RIGHT,
    // без оружия на модели: на превью важны кубы и путь раскопки, оружие — в ячейках под моделью
  });
  root.add(view);
  const cellGap = 8;
  const slotSize = inRucksack ? RUCKSACK_EQUIPMENT_SLOT_SIZE
    : Math.min(44, (modelW - (f.slots.length - 1) * cellGap) / Math.max(1, f.slots.length));
  const iconSize = inRucksack ? slotSize - 13 : wood ? Math.round(slotSize * 0.52) : slotSize - 14;
  const rowW = f.slots.length * (slotSize + cellGap) - cellGap;
  const gear = f.slots.map((sl, i) => {
    const item = sl.item;
    const label = sl.type === 'Hand' ? (sl.isLeftHand ? 'Л' : 'П') : 'А';
    const cell = new Slot(scene, stage.x + (modelW - rowW + slotSize) / 2 + i * (slotSize + cellGap), height - slotSize / 2, {
      size: slotSize,
      label: inRucksack ? undefined : label,
      alternate: inRucksack,
      tint: inRucksack && sl.type === 'Artifact' ? 0xc3a3ec : undefined,
      tooltip: () => slotTip(sl),
      onClick: () => {
        Tooltip.for(scene).hide();
        onPick(i);
      },
    });
    if (item) cell.setContent(createItemIcon(scene, item, iconSize)).setItemGems(item);
    root.add(cell);
    return { cell, ref: slotRefs[i], slot: sl };
  });
  const details = scene.add.container(f.side === 'player' ? 0 : modelW + gap, top);
  root.add(details);
  const showInfo = (back?: () => void, actions: FighterInfoAction[] = []) => {
    details.removeAll(true);
    const infoY = back ? 38 : 0;
    if (back) {
      const size = 33;
      const button = closeIconButton(scene, infoW - size / 2, size / 2, size, 'parchment', () => {
        Tooltip.for(scene).hide();
        back();
      });
      attachTooltip(button.hit, () => ({ title: 'Вернуться к сведениям' }));
      details.add(button);
    }
    const detailsH = height - top;
    const actionH = 40;
    const footerH = actions.length ? actionH + 6 : 0;
    const info = new ScrollArea(scene, 0, infoY, infoW - 14, detailsH - infoY - footerH, false, 'arena');
    details.add(info);
    if (actions.length) {
      const gap = 8;
      const actionW = (infoW - gap * (actions.length - 1)) / actions.length;
      actions.forEach(({ label, enabled, onClick, onButton }, i) => {
        const button = new Button(scene, actionW / 2 + i * (actionW + gap), detailsH - actionH / 2, label, {
          variant: 'beige', width: actionW, height: actionH, size: 16, onClick,
        }).setEnabled(enabled ?? true);
        details.add(button);
        onButton?.(button);
      });
    }
    return info;
  };
  const setStageVisible = (visible: boolean) => {
    view.setVisible(visible);
    for (const { cell } of gear) cell.setVisible(visible);
  };
  const infoArea = { x: details.x, y: top, w: infoW, h: height - top };
  return { root, view, stage, infoArea, gear, showInfo, setStageVisible, showSummary: () => fighterSummary(scene, showInfo(), f, bp) };
}

export function emptyFighterHand(scene: Phaser.Scene, info: ScrollArea) {
  const { title, note } = emptyHandTip;
  const label = text(scene, 0, 8, title, { kind: 'display', size: 22, wrap: info.w, surface: 'arena' });
  info.content.add(label);
  const y = label.height + 16;
  info.layout(y + info.addLines(0, y, note, { size: 14, wrap: info.w, surface: 'arena' }));
}

function fighterSummary(scene: Phaser.Scene, info: ScrollArea, f: Fighter, bp: CharacterBlueprint) {
  const palette = surfacePalette(scene, 'arena');
  const stats = info.content;
  const iw = info.w;
  const subText = text(scene, 0, 0, bp.name, { size: 13, color: palette.inkQuiet, wrap: iw });
  stats.add(subText);
  let y = subText.height + 8;
  const divider = (at: number) => scene.add.container(0, at, [dottedLine(scene, 0, 0, iw, palette.divider), scene.add.zone(0, 0, iw, 1).setOrigin(0)]);
  stats.add(divider(y));
  y += 8;
  f.slots.forEach((s) => {
    if (s.type !== 'Hand' && !s.item) return;
    const dmg = slotDamageValue(f, s);
    const label = s.type === 'Hand' ? (s.isLeftHand ? 'Л' : 'П') : 'А';
    // пустая рука бьёт кулаком, только если оружия нет ни в одной руке (0.0.54) — иначе «пусто»
    const a = s.ability;
    const hit = !!a && a.type !== 'ApplyEffect';
    const made = weaponRow(scene, 0, y, iw, {
      label,
      name: s.item ? s.item.name : a ? 'Кулак' : 'пусто',
      level: s.item?.itemLevel ?? null,
      empty: !a,
      // число ударов — с учётом свойства уровня (кинжал ур. 2–3 бьёт трижды)
      ...(hit ? { damage: dmg, hits: perkOf(s.item).hits ?? a.hits, cooldown: a.cooldown } : a ? { cost: `${a.manaCost} маны` } : {}),
    }, 'arena');
    stats.add(made.row);
    y += made.height;
  });
  y += 4;
  stats.add(divider(y));
  y += 8;
  const damaged = f.aliveBlocks < f.blocks.length;
  stats.add(text(scene, 0, y, damaged ? 'Характеристики · текущие / базовые' : 'Базовые характеристики',
    { size: 13, weight: 700, color: palette.inkQuiet }));
  y += 22;
  const colors = usesWoodTheme(scene) ? WOOD_STAT_COLOR : STAT_COLOR;
  for (const stat of STATS) {
    const base = statValue(bp, stat, f.cubeTotals[stat]);
    const current = statValue(bp, stat, f.cubeTotals[stat] - f.cubeBroken[stat]);
    const swatch = scene.add.rectangle(6, y + 8, 10, 10, colors[stat]);
    if (palette.dark && stat === 'Armor') swatch.setStrokeStyle(1, palette.divider);
    stats.add([swatch, text(scene, 18, y, STAT_LABEL[stat], { size: 13, surface: 'arena' }),
      text(scene, iw, y, damaged ? `${current} / ${base}` : String(base), { size: 13, kind: 'mono', surface: 'arena' }).setOrigin(1, 0)]);
    y += 19;
  }
  stats.add(divider(y));
  y += 8;
  const crit = critOf(f);
  const dodge = dodgeOf(f);
  const critOff = !hasAliveCube(f, 'Strength') ? 'Нет живых кубов Силы.'
    : isDisabled(f, 'Luck') ? (f.cubeTotals.Luck === 0 ? 'Нет кубов Удачи.' : 'Удача отключена: разбито больше половины её кубов.')
      : undefined;
  const dodgeOff = !hasAliveCube(f, 'Dexterity') ? 'Нет живых кубов Ловкости.'
    : isDisabled(f, 'Dexterity') ? 'Ловкость отключена: разбито больше половины её кубов.' : undefined;
  const rows = [
    ...(f.side === 'player' && f.aliveBlocks < f.blocks.length
      ? [{ title: 'Разбито', value: `${f.blocks.length - f.aliveBlocks}`, danger: true,
        description: 'Между боями кубы можно восстановить снаряжёнными зельями.' }]
      : []),
    { title: 'Крит', value: pct(crit), description: COMBAT_STAT_DESCRIPTION.Crit, warning: critOff },
    { title: 'Уворот', value: pct(dodge), description: COMBAT_STAT_DESCRIPTION.Dodge, warning: dodgeOff },
    { title: 'Выносливость', value: `${Math.round(f.maxStamina)}`, description: COMBAT_STAT_DESCRIPTION.Stamina },
    { title: 'Мана', value: `${Math.round(f.maxMana)}`, description: COMBAT_STAT_DESCRIPTION.Mana },
    { title: 'Броня режет', value: pct(armorAbsorb(f.stats.Armor)), description: COMBAT_STAT_DESCRIPTION.Armor },
  ];
  for (const stat of rows) {
    const { row, height } = combatStatRow(scene, y, iw, stat, 'arena');
    stats.add(row);
    y += height;
  }
  info.layout(y);
}
