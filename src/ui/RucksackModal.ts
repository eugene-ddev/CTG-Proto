// Рюкзак бойца: между боями серии (и в лобби) — выпить зелье, сменить оружие или артефакт.
// Содержимое рюкзака под риском: при поражении в PvP оно пропадает вместе с оружием в руках; уровень рюкзака остаётся.
import Phaser from 'phaser';
import { COMBAT, getBlueprint, getItem, hasItem } from '../data/catalog';
import { STAT_LABEL_GEN, itemDescription, itemRows } from '../data/labels';
import { withUpgrade } from './upgradeTip';
import { STATS, type CharacterBlueprint, type Item } from '../data/types';
import { artifactSettingsOf, bagSlots, characterStats, itemOf, requirementGap } from '../core/character';
import { rucksackUpgradeInfo } from '../core/upgrade';
import { enableRucksackDrag } from './bagDrag';
import { store as playerStore } from '../game/store';
import { Button } from './Button';
import { crossButton } from './CrossButton';
import { createItemIcon } from './ItemIcon';
import { Modal } from './Modal';
import { dottedLine } from './Panel';
import { POTION_BELT_HEIGHT, potionBelt } from './PotionBelt';
import { Slot } from './Slot';
import { text } from './text';
import { attachTooltip } from './Tooltip';
import { COLOR, STAT_COLOR } from './theme';

const CELL = 64;
const COLUMNS = 9;
const ROW_STEP = CELL + 10;

type Pick = { kind: 'bag'; cell: number } | { kind: 'slot'; slot: number } | null;

export function openRucksack(scene: Phaser.Scene, charUid: string, opts: { title?: string; note?: string; playerStore?: typeof playerStore } = {}) {
  const store = opts.playerStore ?? playerStore;
  const opened = store.state.characters.find((x) => x.uid === charUid);
  // рюкзаки на 12 и 18 ячеек — в два ряда: окно выше
  const extraRows = Math.max(0, Math.ceil((opened ? bagSlots(opened).length : 0) / COLUMNS) - 1);
  const m = new Modal(scene, { title: opts.title ?? 'Рюкзак и зелья', width: 760, height: 630 + extraRows * ROW_STEP });
  const body = scene.add.container(0, 0);
  m.card.content.add(body);
  const w = m.card.innerW;
  const columnStep = (w - CELL) / (COLUMNS - 1);
  let pick: Pick = null;

  const render = () => {
    body.removeAll(true);
    const c = store.state.characters.find((x) => x.uid === charUid);
    if (!c) return;
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const cells = bagSlots(c);
    const onArena = store.state.arenaRun?.charUid === charUid;
    const stats = characterStats(bp, c.blockStats);
    if (opts.note) body.add(text(scene, 0, -4, opts.note, { size: 13, color: COLOR.inkQuiet, wrap: w }));
    let y = opts.note ? 26 : 0;

    body.add(text(scene, 0, y, 'ЗЕЛЬЯ ПЕРСОНАЖА', { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    body.add(potionBelt(scene, c, 0, y + 20, render, { playerStore: store }));
    const bagUp = onArena ? null : rucksackUpgradeInfo(store.state, charUid);
    if (bagUp) {
      const nextCapacity = COMBAT.characterUpgrades.rucksackLevels[bagUp.level]?.capacity;
      const up = new Button(scene, w - 145, y + 48, bagUp.reason === 'max' ? 'Рюкзак · максимум' : `Рюкзак ${cells.length} → ${nextCapacity} · 1 набор`, {
        variant: 'beige', width: 290, height: 44, size: 15,
        onClick: () => store.act('upgradeRucksack', charUid),
      }).setEnabled(bagUp.ok);
      attachTooltip(up.hit, () => ({ title: 'Набор кожевника', rows: [['Нужно', '1'], ['Есть', String(bagUp.have)]], note: 'Уровень и ячейки рюкзака сохраняются при поражении.' }));
      body.add(up);
    }
    y += POTION_BELT_HEIGHT + 42;

    // надето: руки и артефакты
    body.add(text(scene, 0, y, 'НАДЕТО', { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    y += 20;
    const hands: Array<{ cell: Slot; ref: number; item: Item | null }> = [];
    bp.slots.forEach((sl, k) => {
      if (sl.type !== 'Hand' && sl.type !== 'Artifact') return;
      const e = c.equipment[k];
      // пустые слоты артефактов пока скрыты
      if (sl.type === 'Artifact' && !e) return;
      const item = e && hasItem(e.itemId) ? itemOf(e) : null;
      const settings = item?.kind === 'artifact' && item.artifact ? artifactSettingsOf(c, k) : undefined;
      const label = sl.type === 'Hand' ? (sl.isLeftHand ? 'Л' : 'П') : `А${k - 1}`;
      const s = new Slot(scene, CELL / 2 + k * (CELL + 10), y + CELL / 2, {
        size: CELL,
        label,
        tooltip: () => item ? withUpgrade({
          title: item.name,
          rows: itemRows(item, settings).map((r) => [r.label, r.value, r.color] as [string, string, string?]),
          note: settings && itemDescription(item),
        }, item) : null,
        onClick: () => {
          pick = item ? { kind: 'slot', slot: k } : null;
          render();
        },
      });
      if (item) s.setContent(createItemIcon(scene, item, CELL - 22)).setItemGems(item);
      if (pick?.kind === 'slot' && pick.slot === k) s.setSelected(true);
      body.add(s);
      if (sl.type === 'Hand') hands.push({ cell: s, ref: k, item });
    });
    y += CELL + 18;

    // ячейки рюкзака
    body.add(text(scene, 0, y, `РЮКЗАК · ${cells.filter(Boolean).length}/${cells.length}`, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    y += 20;
    // на арене из рюкзака можно выбросить (крестик на ячейке) — освободить место под лут
    const crosses: Phaser.GameObjects.GameObject[] = [];
    const bagItems = cells.map((e) => e && hasItem(e.itemId) ? itemOf(e) : null);
    const bagCells = bagItems.map((item, k) => {
      const e = cells[k];
      const cx = CELL / 2 + Math.round((k % COLUMNS) * columnStep);
      const cy = y + CELL / 2 + Math.floor(k / COLUMNS) * ROW_STEP;
      const s = new Slot(scene, cx, cy, {
        size: CELL,
        tooltip: () => item ? withUpgrade({ title: item.name, rows: itemRows(item).map((r) => [r.label, r.value, r.color] as [string, string, string?]) }, item) : null,
        onClick: () => {
          pick = item ? { kind: 'bag', cell: k } : null;
          render();
        },
      });
      if (item) s.setContent(createItemIcon(scene, item, CELL - 22), e!.count).setItemGems(item);
      if (pick?.kind === 'bag' && pick.cell === k) s.setSelected(true);
      body.add(s);
      if (item && onArena) {
        crosses.push(crossButton(scene, cx + CELL / 2 - 7, cy - CELL / 2 + 7, () => confirmDiscard(scene, `${item.name}${e!.count > 1 ? ` ×${e!.count}` : ''}`, () => {
          pick = null;
          store.act('discardFromBag', charUid, k);
        }), 'Выбросить', 8));
      }
      return s;
    });
    body.add(crosses);
    enableRucksackDrag(scene, store, charUid, hands, bagCells.map((cell, i) => ({ cell, item: bagItems[i] })), CELL - 22, () => {
      pick = null;
    });
    if (cells.length) y += Math.ceil(cells.length / COLUMNS) * ROW_STEP + 4;

    body.add(dottedLine(scene, 0, y, w));
    y += 12;

    // действия с выбранным
    const act = (label: string, x: number, fn: () => boolean, enabled = true) => {
      const b = new Button(scene, x, y + 22, label, { width: 200, height: 42, size: 16, variant: 'beige', onClick: () => { if (fn()) pick = null; render(); } });
      if (!enabled) b.setEnabled(false);
      body.add(b);
    };
    if (pick?.kind === 'bag') {
      const e = cells[pick.cell];
      const item = e && getItem(e.itemId);
      const cell = pick.cell;
      if (item) {
        body.add(text(scene, 0, y, item.name, { kind: 'display', size: 20 }));
        y += 30;
        const targets = bp.slots
          .map((sl, k) => ({ sl, k }))
          .filter(({ sl }) => (item.kind === 'weapon' && sl.type === 'Hand') || (item.kind === 'artifact' && sl.type === 'Artifact'));
        const gap = requirementGap(item as Item, stats);
        targets.forEach(({ sl, k }, i) => {
          const name = sl.type === 'Hand' ? (sl.isLeftHand ? 'В левую руку' : 'В правую руку') : `В слот А${k - 1}`;
          act(name, 100 + i * 214, () => store.act('equipFromBag', charUid, cell, k), gap <= 0);
        });
        if (gap > 0) body.add(text(scene, 0, y + 50, `Не хватает ${gap} ${STAT_LABEL_GEN[(item as Extract<Item, { scalingStat: unknown }>).scalingStat]}.`, { size: 13, color: '#c0281e' }));
      }
    } else if (pick?.kind === 'slot') {
      const e = c.equipment[pick.slot];
      const slot = pick.slot;
      if (e) {
        body.add(text(scene, 0, y, getItem(e.itemId).name, { kind: 'display', size: 20 }));
        y += 30;
        const free = cells.some((x) => !x);
        act(free ? 'Убрать в рюкзак' : 'Рюкзак полон', 100, () => store.act('stowToBag', charUid, slot), free);
      }
    } else {
      body.add(text(scene, 0, y + 6, `Перетащи оружие из рюкзака в руку или обратно. Клик по предмету — действия.\nКлик по зелью — выпить.${onArena ? ' Крестик — выбросить.' : ''}`, { size: 13, color: COLOR.inkQuiet }));
    }

    // разбитые кубы
    const yb = m.card.innerH - 70;
    body.add(dottedLine(scene, 0, yb, w));
    const total = c.blockStats.length;
    body.add(text(scene, 0, yb + 10, `КУБЫ · ${total - c.brokenBlocks.length}/${total}`, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    let x = 0;
    const brokenBy = STATS.map((st) => [st, c.brokenBlocks.filter((i) => c.blockStats[i] === st).length] as const).filter(([, n]) => n > 0);
    if (!brokenBy.length) body.add(text(scene, 0, yb + 32, 'Все кубы целы.', { size: 14 }));
    for (const [st, n] of brokenBy) {
      body.add(scene.add.rectangle(x + 8, yb + 42, 14, 14, STAT_COLOR[st]).setStrokeStyle(1, 0x000000, 0.4));
      const t = text(scene, x + 20, yb + 33, `−${n} ${STAT_LABEL_GEN[st]}`, { size: 14 });
      body.add(t);
      x += t.width + 40;
    }
    body.add(new Button(scene, w - 80, yb + 38, 'Готово', { width: 160, height: 44, size: 18, onClick: () => m.close() }));
  };

  render();
  const unsub = store.subscribe(() => m.active && render());
  m.once(Phaser.GameObjects.Events.DESTROY, unsub);
  return m;
}

/** Подтверждение: выброшенное из рюкзака пропадает насовсем. */
export function confirmDiscard(scene: Phaser.Scene, name: string, onYes: () => void) {
  const m = new Modal(scene, { title: 'Выбросить?', width: 460, height: 240 });
  const w = m.card.innerW;
  m.card.content.add(text(scene, w / 2, 20, `«${name}» пропадёт насовсем.`, { size: 16, align: 'center', wrap: w }).setOrigin(0.5, 0));
  m.card.content.add(new Button(scene, w / 2 - 105, 110, 'Отмена', { variant: 'beige', width: 190, height: 46, size: 18, onClick: () => m.close() }));
  m.card.content.add(new Button(scene, w / 2 + 105, 110, 'Выбросить', { width: 190, height: 46, size: 18, onClick: () => { onYes(); m.close(); } }));
}
