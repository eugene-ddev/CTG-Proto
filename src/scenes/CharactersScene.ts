import { characterTile } from '../ui/CharacterTile';
import { CHARACTER_SHORTCUT_SIZE, characterPotionButton, characterRucksackButton, characterSettingsButton } from '../ui/CharacterShortcuts';
import { addFighterButton } from '../ui/IconControls';
import { RUCKSACK_EQUIPMENT_SLOT_SIZE, rucksackDetails, rucksackEquipmentRow, rucksackWidget } from '../ui/RucksackPanel';
import Phaser from 'phaser';
import { PRESET_MISS_LABEL, PRESET_SLOTS, applyPreset, matchesPreset, presetsOf, type PresetReport } from '../core/preset';
import { ScrollArea } from '../ui/ScrollArea';
import { fillItemInfo } from '../ui/itemInfo';
import { itemOf as resolveItem } from '../core/character';
import { cubeCount } from '../core/state';
import { enableSlotDrag } from '../ui/bagDrag';
import { isDragRelease } from '../ui/dragGuard';
import type { CraftTarget } from '../core/craftTarget';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData, type CraftSceneData } from './keys';
import { editLocked } from '../core/edit';
import { COMBAT, getBlueprint, getItem, hasItem } from '../data/catalog';
import { NAME_MAX, artifactSettingsOf, bagAccepts, bagSlots, characterRefund, characterStats, requirementGap, rucksackItemId, slotAccepts, slotDamage, slotLabel, moveEquipped, moveInBag, validName, type CharacterStats, type SlotRef } from '../core/character';
import { potionItemOf, type CharacterState, type PlayerState } from '../core/state';
import { ARTIFACT_TRIGGERS, STATS, type ArtifactSettings, type BlueprintKind, type CharacterBlueprint, type Item, type Stat } from '../data/types';
import { ARTIFACT_TRIGGER_LABEL, STAT_LABEL, STAT_LABEL_GEN, itemDescription, itemRows } from '../data/labels';
import { ARTIFACT_MANA_COST } from '../data/artifacts';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { Store, store } from '../game/store';
import { characterPreviewState } from '../game/characterPreviewState';
import { cellInfo, gemInfo, potionUpgradeInfo, rucksackUpgradeInfo, upgradeInfo, type UpgradeTarget } from '../core/upgrade';
import { openGemPicker } from '../ui/GemPicker';
import { fillCharacterInfo } from '../ui/CharacterInfo';
import { Button } from '../ui/Button';
import { closeIconButton, type CloseButtonStyle } from '../ui/CloseIconButton';
import { createItemIcon } from '../ui/ItemIcon';
import { openItemPicker, type ItemPickerEntry } from '../ui/ItemPicker';
import { Modal } from '../ui/Modal';
import { openRucksack } from '../ui/RucksackModal';
import { LOBBY_REGEN_MS, activeCharacter, equipFromBag, inRun, nextRegenIn, repairCost, stowToBagCell } from '../core/arena';
import { Card, dottedLine, panelHitArea } from '../ui/Panel';
import { panelHeading } from '../ui/PanelHeading';
import { Pager } from '../ui/Pager';
import { Slot } from '../ui/Slot';
import { TextField } from '../ui/TextField';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { Tooltip, attachTooltip, type TooltipContent } from '../ui/Tooltip';
import { withUpgrade } from '../ui/upgradeTip';
import { modelView } from '../ui/modelView';

const SELECTED_KEY = 'characters.selected';
const STAGE_W = 696;
const STAGE_H = 560;
const STAGE_CX = STAGE_W / 2;
/** Поворот модели на экране персонажа, градусы (как стрелка «вправо» в сборке — rotateBy(1)). */
const MODEL_YAW = 180;

/** Выбор в правой колонке. */
type Sel = { kind: 'slot'; ref: SlotRef } | { kind: 'bag'; cell: number } | { kind: 'potion'; stat: Stat } | { kind: 'preset'; slot: number };
const sameSel = (a: Sel | null, b: Sel) => !!a && JSON.stringify(a) === JSON.stringify(b);
const LIST_PAGE = 4;

/** Что нужно правой панели: чертёж, статы и предмет в ячейке. */
interface Gear {
  /** Чей это экип (для прокачки надетого оружия). */
  charUid?: string;
  bp: CharacterBlueprint;
  stats: CharacterStats;
  itemAt(slot: SlotRef): Item | null;
}

const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace('.0', '');

/** Список бойцов, сцена с моделью и детали текущего выбора. */
export class CharactersScene extends BaseScene {
  private list!: Card;
  private right!: Card;
  private listRows!: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Container;
  private details!: Phaser.GameObjects.Container;
  private bagOpen = false;
  /** uid выбранного персонажа; null — персонажей нет. */
  private selected: string | null = null;
  private listPage = 0;
  /** Что показано в правой колонке: предмет в ячейке, пресет; null — сведения о бойце. */
  private sel: Sel | null = null;
  /** Ячейка пресета, к которой относится кнопка «Применить / Сохранить». */
  private presetSel = 0;

  /** Персонаж, которого открыть сразу (кнопка «Персонажи» после крафта). */
  private pendingChar?: string;
  private previewBack?: CharactersSceneData['previewBack'];
  private playerStore = store;

  constructor() {
    super(SCENE.characters);
  }

  init(data: CharactersSceneData) {
    this.pendingChar = data?.charUid;
    this.previewBack = data?.previewBack;
    // Phaser сохраняет параметры последнего запуска, если следующая вкладка открыта без параметров.
    this.sys.settings.data = {};
    this.playerStore = this.previewBack ? new Store(characterPreviewState()) : store;
  }

  create() {
    this.listPage = 0;
    this.sel = null;
    this.bagOpen = false;
    this.presetSel = 0;
    const preview = this.previewBack !== undefined;
    this.setupScreen({
      title: 'Персонаж', tab: 'characters', preview,
      ...(preview ? { back: SCENE.uiKit, backData: { back: this.previewBack, tab: 'widgets' } } : {}),
    });

    this.list = new Card(this, 28, 122, 172, STAGE_H, { variant: 'framedParchment', padding: 21 });
    this.listRows = this.add.container(0, 0);
    this.list.content.add(this.listRows);
    this.body = new Card(this, 212, 122, STAGE_W, STAGE_H, { padding: 0 }).content;
    this.right = new Card(this, 920, 122, 332, STAGE_H, { variant: 'framedParchment', padding: 28 });
    this.details = this.add.container(0, 0);
    this.right.content.add(this.details);

    // по умолчанию — активный боец (закреплён вверху списка); после сборки — свежесобранный
    const want = this.pendingChar ?? activeCharacter(this.playerStore.state)?.uid;
    this.pendingChar = undefined;
    this.selected = want && this.playerStore.state.characters.some((c) => c.uid === want) ? want : this.playerStore.state.characters[0]?.uid ?? null;
    if (this.selected && !preview) this.registry.set(SELECTED_KEY, this.selected);
    const c0 = this.playerStore.state.characters.find((c) => c.uid === this.selected);
    if (c0) this.presetSel = this.matchingPreset(c0);
    // выбранный не активный — на странице списка, где он виден
    const idx = this.listOrder(this.playerStore.state).rest.findIndex((c) => c.uid === this.selected);
    if (idx >= 0) this.listPage = Math.floor(idx / (LIST_PAGE - 1));
    this.watch((s) => this.render(s), this.playerStore);
  }

  private select(uid: string) {
    if (uid !== this.selected) {
      this.sel = null;
      this.bagOpen = false;
      const c = this.playerStore.state.characters.find((x) => x.uid === uid);
      this.presetSel = c ? this.matchingPreset(c) : 0;
    }
    this.selected = uid;
    if (!this.previewBack) this.registry.set(SELECTED_KEY, uid);
    this.render(this.playerStore.state);
  }

  private render(s: PlayerState) {
    // выбранный мог быть разобран
    if (!this.selected || !s.characters.some((c) => c.uid === this.selected)) {
      this.selected = s.characters[0]?.uid ?? null;
      this.sel = null;
      this.bagOpen = false;
      this.presetSel = this.selected ? this.matchingPreset(s.characters[0]) : 0;
      if (!this.previewBack) this.registry.set(SELECTED_KEY, this.selected);
    }
    this.renderList(s);
    this.renderRight(s);
  }

  // ───────────── список слева ─────────────

  private renderList(s: PlayerState) {
    this.listRows.removeAll(true);
    const w = this.list.innerW;
    const h = this.list.innerH;
    this.listRows.add(panelHeading(this, w / 2, 10, 'Мои бойцы', { align: 'center', compact: true, width: w }));
    this.listRows.add(dottedLine(this, 0, 27, w));
    this.listRows.add(addFighterButton(this, w / 2, h - 24, w, () => this.toBlueprints('character'))
      .setEnabled(!this.previewBack));

    const { active, rest } = this.listOrder(s);
    const per = LIST_PAGE - (active ? 1 : 0);
    const pages = Math.max(1, Math.ceil(rest.length / per));
    this.listPage = Math.min(this.listPage, pages - 1);
    const shown = [...(active ? [active] : []), ...rest.slice(this.listPage * per, (this.listPage + 1) * per)];
    shown.forEach((c, i) => {
      const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
      this.listRows.add(characterTile(this, 0, 38 + i * 95, w, {
        name: c.name, blueprintId: c.blueprintId, skinId: c.skinId, blocks: bp.blocks, blockStats: c.blockStats,
        yaw: MODEL_YAW, active: c === active, selected: this.selected === c.uid, onSelect: () => this.select(c.uid),
      }));
    });
    if (pages > 1) {
      const pager = new Pager(this, w / 2, h - 73, (p) => {
        this.listPage = p;
        this.renderList(this.playerStore.state);
      });
      pager.set(this.listPage, pages);
      this.listRows.add(pager);
    }
  }

  /** Активный боец (закреплён вверху) и остальные по порядку. */
  private listOrder(s: PlayerState): { active: CharacterState | null; rest: CharacterState[] } {
    const active = activeCharacter(s);
    return { active, rest: s.characters.filter((c) => c !== active) };
  }

  // ───────────── правая панель ─────────────

  private renderRight(s: PlayerState) {
    Tooltip.for(this).hide();
    this.body.removeAll(true);
    this.details.removeAll(true);
    const c = s.characters.find((x) => x.uid === this.selected);
    if (!c) return this.renderEmpty();
    this.renderCharacter(c);
  }

  private renderEmpty() {
    this.body.add(text(this, STAGE_CX, 220, 'Персонажей пока нет', {
      kind: 'display', size: 34, color: COLOR.ink,
    }).setOrigin(0.5));
    this.body.add(new Button(this, STAGE_CX, 277, 'К чертежам', {
      width: 210, height: 48, onClick: () => this.toBlueprints('character'),
    }).setEnabled(!this.previewBack));
    this.detailHeader('Характеристики');
  }

  private renderCharacter(c: CharacterState) {
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const stats = characterStats(bp, c.blockStats, c.brokenBlocks);
    const gear: Gear = {
      charUid: c.uid, bp, stats,
      itemAt: (slot) => {
        if (slot === 'rucksack') return getItem(rucksackItemId(c));
        const entry = c.equipment[slot];
        return entry && hasItem(entry.itemId) ? resolveItem(entry) : null;
      },
    };
    const reset = panelHitArea(this, STAGE_W, STAGE_H);
    reset.on('pointerup', () => {
      if (!this.sel || isDragRelease(this)) return;
      this.sel = null;
      this.renderRight(this.playerStore.state);
    });
    this.body.add(reset);
    this.renderCharacterHeader(c);
    if (this.bagOpen) this.renderBag(c, gear);
    else this.renderFighter(c, gear);
    this.renderInfo(c, gear);
  }

  private renderCharacterHeader(c: CharacterState) {
    const name = text(this, STAGE_CX, 36, c.name, {
      kind: 'display', size: 44, color: COLOR.ink,
    }).setOrigin(0.5, 0);
    name.setScale(Math.min(1, (STAGE_W - 180) / name.width));
    const shortcutInset = 56;
    const bag = characterRucksackButton(this, shortcutInset, 51, rucksackItemId(c),
      this.bagOpen || sameSel(this.sel, { kind: 'slot', ref: 'rucksack' }),
      () => this.toggleSel({ kind: 'slot', ref: 'rucksack' }), () => this.setBagOpen(true));
    const settings = characterSettingsButton(this, STAGE_W - shortcutInset, 51, () => this.openSettings(c.uid));
    this.body.add([name, bag, settings]);
  }

  private renderFighter(c: CharacterState, gear: Gear) {
    const { bp } = gear;
    const view = modelView(this, STAGE_CX, c.brokenBlocks.length ? 287 : 293, {
      blocks: bp.blocks, width: 340, height: 195, maxBlockPx: 39, yaw: MODEL_YAW, pedestal: true,
      interactive: !!c.brokenBlocks.length, rotatable: false,
      colorOf: (i) => skinColorOf(bp.id, c.skinId, i) ?? STAT_COLOR[c.blockStats[i]],
      pattern: skinPatternOf(bp.id, c.skinId),
      lookOf: (i) => (c.brokenBlocks.includes(i) ? 'ghost' : 'solid'),
      ghostColor: (i) => skinColorOf(bp.id, c.skinId, i) ?? STAT_COLOR[c.blockStats[i]],
    });
    view.setFocusBlock(() => {
      const cur = this.playerStore.state.characters.find((x) => x.uid === c.uid);
      const time = cur ? nextRegenIn(this.playerStore.state, cur, this.playerStore.now()) : null;
      return cur && time !== null ? { index: cur.brokenBlocks[0], progress: 1 - time / LOBBY_REGEN_MS } : null;
    });
    view.on('blockclick', (i: number) => {
      const cur = this.playerStore.state.characters.find((x) => x.uid === c.uid);
      if (cur?.brokenBlocks.includes(i)) this.playerStore.act('drinkPotion', c.uid, cur.blockStats[i], i);
    });
    this.body.add(view);
    const equipment = this.renderGear(c, gear);
    this.enableGearDrag(c, equipment, []);
    if (c.brokenBlocks.length) this.renderRepairAll(c);
    this.renderPotions(c);
  }

  private renderPotions(c: CharacterState) {
    const step = CHARACTER_SHORTCUT_SIZE + 10;
    const y = c.brokenBlocks.length ? 482 : 499;
    this.body.add(text(this, STAGE_CX, y - 44, 'ЗЕЛЬЯ', { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }).setOrigin(0.5));
    STATS.forEach((stat, i) => {
      const item = potionItemOf(c, stat);
      const button = characterPotionButton(this, STAGE_CX + (i - (STATS.length - 1) / 2) * step, y,
        item, sameSel(this.sel, { kind: 'potion', stat }), () => this.toggleSel({ kind: 'potion', stat }));
      this.body.add(button);
    });
  }

  private renderRepairAll(c: CharacterState) {
    const cost = repairCost(c);
    const arena = this.playerStore.state.arenaRun?.charUid === c.uid;
    const btn = new Button(this, STAGE_CX, 528, `Починить · ${cost} куб.`, {
      variant: 'beige', width: 176, height: 26, size: 13,
      onClick: () => this.playerStore.act('repairAll', c.uid),
    }).setEnabled(!arena && cubeCount(this.playerStore.state) >= cost);
    attachTooltip(btn.hit, () => ({
      title: 'Починить всё за кубы',
      rows: [['Разбито', String(c.brokenBlocks.length)], ['Цена', `${cost} куб.`], ['Есть', `${cubeCount(this.playerStore.state)} куб.`]],
      note: arena ? 'На арене кубы чинятся только встроенными зельями.' : 'Клик по разбитому кубу — починить зельем.',
    }));
    this.body.add(btn);
  }

  // ───────────── снаряжение ─────────────

  /** Предмет выбранной ячейки (или null). */
  private selItem(c: CharacterState, gear: Gear): Item | null {
    const sl = this.sel;
    if (!sl || sl.kind === 'preset') return null;
    if (sl.kind === 'potion') return potionItemOf(c, sl.stat);
    if (sl.kind === 'slot') return gear.itemAt(sl.ref);
    const e = bagSlots(c)[sl.cell];
    return e ? resolveItem(e) : null;
  }

  /** Выбрать / снять выбор ячейки (повторный клик — снять). */
  private toggleSel(next: Sel) {
    this.sel = sameSel(this.sel, next) ? null : next;
    this.render(this.playerStore.state);
  }

  private setBagOpen(open: boolean) {
    this.bagOpen = open;
    this.sel = open ? { kind: 'slot', ref: 'rucksack' } : null;
    this.renderRight(this.playerStore.state);
  }

  private renderGear(c: CharacterState, gear: Gear) {
    const { bp } = gear;
    let art = 0;
    const compact = this.bagOpen;
    const artifactX = [96, STAGE_CX, STAGE_W - 96];
    const artifactY = [299, 123, 299];
    const equipment = bp.slots.map((spec, ref) => {
      const artifact = spec.type === 'Artifact';
      const size = compact ? RUCKSACK_EQUIPMENT_SLOT_SIZE : artifact ? 49 : 64;
      const i = artifact ? art++ : 0;
      const x = artifact ? artifactX[i] : STAGE_CX + (spec.isLeftHand ? -177 : 177);
      const y = artifact ? artifactY[i] : 190;
      const item = gear.itemAt(ref);
      const label = slotLabel(bp, ref);
      const button = new Slot(this, x, y, {
        size, alternate: true, tint: artifact ? 0xc3a3ec : undefined,
        tooltip: () => item ? this.itemTooltip(item, gear.stats, 'Клик — сведения справа', artifact ? artifactSettingsOf(c, ref) : undefined)
          : { title: label, note: this.slotHint(ref, bp) },
        onClick: () => this.toggleSel({ kind: 'slot', ref }),
      });
      if (item) button.setContent(createItemIcon(this, item, size - 13)).setItemGems(item);
      button.setSelected(sameSel(this.sel, { kind: 'slot', ref }));
      if (!compact) this.body.add([
        button,
        text(this, x, y + size / 2 + 5, label, {
          size: 12, color: artifact ? '#5d3c71' : COLOR.inkQuiet, align: 'center', wrap: 116,
        }).setOrigin(0.5, 0),
      ]);
      return { button, ref, item, label, artifact };
    });
    if (compact) this.body.add(rucksackEquipmentRow(this, 0, 420, STAGE_W, equipment));
    return equipment;
  }

  private renderBag(c: CharacterState, gear: Gear) {
    const x = 26;
    const y = 106;
    const w = STAGE_W - x * 2;
    const bag = rucksackWidget(this, x, y, w, 421, bagSlots(c), {
      selected: this.sel?.kind === 'bag' ? this.sel.cell : undefined,
      tooltip: (item) => this.itemTooltip(item, gear.stats, 'Клик — сведения справа'),
      onSelect: (cell) => this.toggleSel({ kind: 'bag', cell }),
      onClose: () => this.setBagOpen(false),
    });
    this.body.add(bag.root);
    if (!inRun(this.playerStore.state, c.uid)) {
      this.enableGearDrag(c, this.renderGear(c, gear), bag.cells);
    } else {
      this.enableGearDrag(c, [], bag.cells);
    }
  }

  /** Перенос между руками, артефактами и рюкзаком. В серии разрешён порядок внутри рюкзака. */
  private enableGearDrag(
    c: CharacterState,
    equip: ReturnType<CharactersScene['renderGear']>,
    bag: Array<{ button: Slot; item: Item | null }>,
  ) {
    const n = equip.length;
    const all = [...equip, ...bag];
    const move = (from: number, to: number, dry: boolean) => {
      const st = this.playerStore.state;
      const store = this.playerStore;
      if (from >= n && to >= n) return dry ? !!moveInBag(st, c.uid, from - n, to - n) : store.act('moveInBag', c.uid, from - n, to - n);
      if (inRun(st, c.uid)) return false;
      if (from < n && to < n) return dry ? !!moveEquipped(st, c.uid, equip[from].ref, equip[to].ref) : store.act('moveEquipped', c.uid, equip[from].ref, equip[to].ref);
      if (from >= n) return dry ? !!equipFromBag(st, c.uid, from - n, equip[to].ref) : store.act('equipFromBag', c.uid, from - n, equip[to].ref);
      return dry ? !!stowToBagCell(st, c.uid, equip[from].ref, to - n) : store.act('stowToBagCell', c.uid, equip[from].ref, to - n);
    };
    const selAt = (i: number): Sel => i < n ? { kind: 'slot', ref: equip[i].ref } : { kind: 'bag', cell: i - n };
    const slots = all.map(({ button }) => button);
    const items = all.map(({ item }, i) => i < n && inRun(this.playerStore.state, c.uid) ? null : item);
    enableSlotDrag(this, slots, items, 40, (from, to) => {
      if (sameSel(this.sel, selAt(from))) this.sel = selAt(to);
      else if (sameSel(this.sel, selAt(to))) this.sel = selAt(from);
      move(from, to, false);
    }, slots, (from, to) => move(from, to, true));
  }

  /** Ячейка пресета, совпадающая с надетым (иначе первая). */
  private matchingPreset(c: CharacterState): number {
    const k = presetsOf(c).findIndex((_, i) => matchesPreset(c, i));
    return k >= 0 ? k : 0;
  }

  /**
   * Пресеты — PRESET_SLOTS ячеек. Клик — выбрать (содержимое справа); крестик — очистить.
   * Кнопка под ними: в заполненной ячейке — «Применить пресет», в пустой — «Сохранить».
   */
  private renderPresets(c: CharacterState, x0: number, y: number, compact: boolean) {
    const list = presetsOf(c);
    const locked = inRun(this.playerStore.state, c.uid);
    this.presetSel = Phaser.Math.Clamp(this.presetSel, 0, PRESET_SLOTS - 1);

    const cell = compact ? 36 : 44;
    const top = compact ? 18 : 22;
    const gap = (272 - PRESET_SLOTS * cell) / (PRESET_SLOTS - 1);
    list.forEach((p, k) => {
      const cx = x0 + cell / 2 + k * (cell + gap);
      const cy = y + top + cell / 2;
      const same = matchesPreset(c, k);
      const slot = new Slot(this, cx, cy, {
        size: cell,
        tooltip: () => ({ title: `Пресет ${k + 1}`, note: p ? `${same ? 'Надето как в пресете. ' : ''}Клик — что в нём (справа).` : 'Пусто. Выбери и нажми «Сохранить» — запомнится текущее снаряжение.' }),
        onClick: () => {
          this.presetSel = k;
          this.sel = { kind: 'preset', slot: k };
          this.render(this.playerStore.state);
        },
      });
      const main = p ? p.equipment.find((id): id is string => !!id && hasItem(id)) : undefined;
      if (main) slot.setContent(createItemIcon(this, getItem(main), cell - 14));
      slot.setSelected(this.presetSel === k);
      if (same) slot.setAccent(0x3f7a2a);
      this.details.add(slot);
      this.details.add(text(this, cx - cell / 2 + 4, cy - cell / 2 + 2, String(k + 1), { kind: 'mono', size: 10, weight: 700, color: COLOR.inkQuiet }));
      if (p) this.crossButton(this.details, cx + cell / 2 - 6, cy - cell / 2 + 6, 18, 'bezel', `Очистить пресет ${k + 1}`, () => this.playerStore.act('clearPreset', c.uid, k));
    });
    const k = this.presetSel;
    const p = list[k];
    const same = matchesPreset(c, k);
    const by = y + top + cell + (compact ? 19 : 26);
    if (p) {
      // обновить — записать в ячейку то, что надето сейчас (серая, если и так совпадает)
      const upd = new Button(this, x0 + 272 - 52, by, 'Обновить', {
        variant: 'beige', width: 104, height: 36, size: 15,
        onClick: () => this.playerStore.act('savePreset', c.uid, k),
      }).setEnabled(!same);
      attachTooltip(upd.hit, () => ({ title: `Обновить пресет ${k + 1}`, note: same ? 'Пресет уже совпадает с надетым.' : 'Запомнить в этой ячейке то, что надето сейчас, и содержимое рюкзака.' }));
      this.details.add(upd);
    }
    const btn = p
      ? new Button(this, x0 + 80, by, `Применить ${k + 1}`, {
          variant: 'beige', width: 160, height: 36, size: 15,
          onClick: () => this.confirmPreset(c.uid, k),
        }).setEnabled(!same && !locked)
      : new Button(this, x0 + 136, by, `Сохранить в пресет ${k + 1}`, {
          variant: 'beige', width: 272, height: 36, size: 15,
          onClick: () => this.playerStore.act('savePreset', c.uid, k),
        });
    // уже применён (надето как в пресете) или боец в серии — кнопка серая, причина в подсказке
    if (p && (locked || same)) attachTooltip(btn.hit, () => ({ title: 'Пресет', note: locked ? 'В серии арены снаряжение меняется только из рюкзака.' : 'Уже надето как в этом пресете.' }));
    this.details.add(btn);
  }

  /**
   * Перед применением пресета — окно: что останется надетым, что возьмётся из инвентаря, что соберётся (и за сколько
   * кубов), что уйдёт в инвентарь и чего не хватит. Отчёт считается тем же applyPreset на текущем состоянии, без записи.
   */
  private confirmPreset(charUid: string, slot: number) {
    const c = this.playerStore.state.characters.find((x) => x.uid === charUid);
    const preview = c ? applyPreset(this.playerStore.state, charUid, slot) : null;
    if (!c || !preview) return this.cameras.main.shake(120, 0.003);
    const r: PresetReport = preview.report;
    const name = (id: string) => (hasItem(id) ? getItem(id).name : id);
    const list = (xs: Array<{ itemId: string; count: number }>) => xs.map((x) => `${name(x.itemId)}${x.count > 1 ? ` ×${x.count}` : ''}`).join(', ');
    // что сейчас на бойце (руки, артефакты, рюкзак и его ячейки)
    const onChar = new Map<string, number>();
    const put = (id: string | undefined, n = 1) => id && onChar.set(id, (onChar.get(id) ?? 0) + n);
    for (const e of c.equipment) put(e?.itemId);
    for (const e of c.bag) put(e?.itemId, e?.count ?? 0);
    // «взято» в отчёте включает и то, что было надето: оно просто останется
    const keep: Array<{ itemId: string; count: number }> = [];
    const fromInv: Array<{ itemId: string; count: number }> = [];
    for (const t of r.taken) {
      const k = Math.min(t.count, onChar.get(t.itemId) ?? 0);
      if (k) keep.push({ itemId: t.itemId, count: k });
      if (t.count - k) fromInv.push({ itemId: t.itemId, count: t.count - k });
      onChar.set(t.itemId, (onChar.get(t.itemId) ?? 0) - k);
    }
    const toInv = [...onChar].filter(([, n]) => n > 0).map(([itemId, count]) => ({ itemId, count }));
    const cubes = r.built.reduce((n, b) => n + b.cubes, 0);
    const lines: Array<[string, string, string?]> = [];
    if (keep.length) lines.push(['Останется', list(keep)]);
    if (fromInv.length) lines.push(['Из инвентаря', list(fromInv)]);
    if (r.built.length) lines.push([`Соберётся`, `${list(r.built)} — ${cubes} куб.`]);
    if (toInv.length) lines.push(['В инвентарь', list(toInv)]);
    for (const m of r.missing) lines.push(['Без', `${name(m.itemId)}${m.count > 1 ? ` ×${m.count}` : ''} — ${PRESET_MISS_LABEL[m.reason]}`, COLOR.lose]);
    if (!lines.length) lines.push(['', 'Пресет пустой — всё снимется в инвентарь.']);

    const W = 600;
    // высота окна — по тексту: меряем строки заранее
    const probeW = W - 48 - 130;
    const contentH = lines.reduce((h, [, v]) => {
      const t = text(this, 0, 0, v, { size: 14, wrap: probeW });
      const hh = Math.max(26, t.height + 10);
      t.destroy();
      return h + hh;
    }, 0) + (cubes ? 26 : 0) + 64;
    const m = new Modal(this, { title: `Применить пресет ${slot + 1}?`, width: W, height: contentH + 120, closeStyle: 'parchment' });
    const w = m.card.innerW;
    let y = 0;
    for (const [k, v, color] of lines) {
      m.card.content.add(text(this, 0, y, k, { size: 14, weight: 700 }));
      const t = text(this, 130, y, v, { size: 14, wrap: w - 130, color: color ?? COLOR.ink });
      m.card.content.add(t);
      y += Math.max(26, t.height + 10);
    }
    if (cubes) {
      const have = cubeCount(this.playerStore.state);
      m.card.content.add(text(this, 0, y + 4, `Кубов: ${have} → ${have - cubes}`, { size: 13, color: COLOR.inkQuiet }));
      y += 26;
    }
    const by = y + 34;
    m.card.content.add(new Button(this, w / 2 - 105, by, 'Отмена', { variant: 'beige', width: 190, height: 46, size: 19, onClick: () => m.close() }));
    m.card.content.add(
      new Button(this, w / 2 + 105, by, 'Применить', {
        width: 190, height: 46, size: 19,
        onClick: () => {
          m.close();
          this.playerStore.act('applyPreset', charUid, slot);
        },
      }),
    );
  }

  private crossButton(parent: Phaser.GameObjects.Container, x: number, y: number, size: number, style: CloseButtonStyle, title: string, onClick: () => void) {
    const button = closeIconButton(this, x, y, size, style, onClick);
    attachTooltip(button.hit, () => ({ title }));
    parent.add(button);
  }

  private openSlotPicker(c: CharacterState, gear: Gear, ref: SlotRef) {
    if (ref === 'rucksack') return void openRucksack(this, c.uid, { playerStore: this.playerStore });
    const { bp } = gear;
    const current = gear.itemAt(ref);
    const settings = current?.kind === 'artifact' && current.artifact ? artifactSettingsOf(c, ref) : undefined;
    const weapon = bp.slots[ref].type === 'Hand';
    const kindName = weapon ? 'оружие' : 'артефакт';
    openItemPicker(this, {
      title: `${slotLabel(bp, ref)} — ${kindName}`,
      entries: this.pickerEntries(c, (item) => slotAccepts(bp, ref, item),
        (uid) => this.playerStore.act('equip', c.uid, ref, uid),
        (cell) => this.playerStore.act('equipFromBag', c.uid, cell, ref)),
      current: current ? {
        item: current,
        tooltip: settings ? () => this.itemTooltip(current, gear.stats, undefined, settings) : undefined,
        clear: () => this.playerStore.act('unequip', c.uid, ref),
        clearLabel: 'Снять',
      } : undefined,
      blocked: (item) => requirementGap(item, gear.stats) > 0,
      tooltip: ({ item, source }) => this.itemTooltip(item, gear.stats, current && source === 'rucksack'
        ? 'Клик — обменять с предметом в рюкзаке' : 'Клик — надеть'),
      emptyText: `В инвентаре и рюкзаке нет подходящих предметов. Собери ${kindName} в «Чертежах».`,
      onBlueprints: this.previewBack ? undefined : () => this.toBlueprints(weapon ? 'weapon' : 'artifact', { charUid: c.uid, slot: ref }),
    });
  }

  private openBagPicker(c: CharacterState, cell: number) {
    const cur = bagSlots(c)[cell];
    const stats = characterStats(getBlueprint(c.blueprintId) as CharacterBlueprint, c.blockStats, c.brokenBlocks);
    openItemPicker(this, {
      title: `Рюкзак · ячейка ${cell + 1}`,
      entries: this.pickerEntries(c, bagAccepts,
        (uid) => this.playerStore.act('putInBag', c.uid, cell, uid),
        (from) => this.playerStore.act('moveInBag', c.uid, from, cell), cell),
      current: cur ? {
        item: resolveItem(cur), count: cur.count,
        clear: () => this.playerStore.act('takeFromBag', c.uid, cell),
        clearLabel: 'Вынуть в инвентарь',
      } : undefined,
      tooltip: ({ item, source }) => this.itemTooltip(item, stats, source === 'rucksack' ? 'Клик — переложить' : 'Клик — положить (стопкой)'),
      emptyText: 'В инвентаре и других ячейках рюкзака нет подходящих ресурсов и снаряжения.',
      onBlueprints: this.previewBack ? undefined : () => this.toBlueprints('weapon', { charUid: c.uid, bagCell: cell }),
    });
  }

  private pickerEntries(
    c: CharacterState, accepts: (item: Item) => boolean,
    fromInventory: (uid: string) => void, fromBag: (cell: number) => void, excludeCell?: number,
  ): ItemPickerEntry[] {
    const inventory = this.playerStore.state.inventory.flatMap<ItemPickerEntry>((e) =>
      hasItem(e.itemId) && accepts(getItem(e.itemId))
        ? [{ source: 'inventory', item: resolveItem(e), count: e.count, pick: () => fromInventory(e.uid) }] : []);
    const bag = bagSlots(c).flatMap<ItemPickerEntry>((e, cell) => {
      if (cell === excludeCell || !e || !hasItem(e.itemId) || !accepts(getItem(e.itemId))) return [];
      return [{
        source: 'rucksack', item: resolveItem(e), count: e.count,
        pick: () => {
          const current = this.playerStore.state.characters.find((character) => character.uid === c.uid);
          if (current?.bag?.[cell]?.uid === e.uid) fromBag(cell);
        },
      }];
    });
    return [...inventory, ...bag].sort((a, b) => getItem(a.item.id).name.localeCompare(getItem(b.item.id).name, 'ru'));
  }

  /** Открыть «Чертежи» на нужной вкладке. */
  private toBlueprints(tab: BlueprintKind, target: CraftTarget | null = null) {
    this.setCraftTarget(target);
    this.registry.set('blueprints.tab', tab);
    this.registry.set('blueprints.page', 0);
    this.go(SCENE.blueprints);
  }

  // ───────────── правая колонка ─────────────

  private detailHeader(title: string, reset = false, info?: string) {
    const w = this.right.innerW;
    this.details.add(panelHeading(this, 0, 13, title, { width: w - (reset ? 43 : 0), info }));
    this.details.add(dottedLine(this, 0, 37, w));
    if (reset) this.crossButton(this.details, w - 16, 13, 33, 'parchment', 'Вернуться к сведениям', () => {
      this.sel = null;
      this.renderRight(this.playerStore.state);
    });
  }

  private renderInfo(c: CharacterState, gear: Gear) {
    const w = this.right.innerW;
    const h = this.right.innerH;
    const sel = this.sel ?? (this.bagOpen ? { kind: 'slot', ref: 'rucksack' } as const : null);
    if (sel?.kind === 'slot' && sel.ref === 'rucksack') return this.renderBagInfo(c, gear, w, h);
    if (sel?.kind === 'preset') {
      this.detailHeader('Пресеты', true);
      this.renderPresets(c, 0, 46, true);
      const area = new ScrollArea(this, 0, 156, w - 6, h - 156);
      this.details.add(area);
      this.fillPresetInfo(area, c, sel.slot);
      return;
    }
    if (sel) {
      this.detailHeader(sel.kind === 'slot' ? slotLabel(gear.bp, sel.ref)
        : sel.kind === 'bag' ? `Ячейка ${sel.cell + 1}` : 'Зелье', true);
      const item = this.selItem(c, gear);
      if (item) return this.renderItemInfo(c, gear, sel, item, 0, w, h);
      if (sel.kind !== 'potion') {
        this.details.add(text(this, 0, 57, 'Пустая ячейка', { size: 15, color: COLOR.inkQuiet }));
        const run = inRun(this.playerStore.state, c.uid);
        this.details.add(new Button(this, w / 2, h - 21, run ? 'Сменить из рюкзака' : 'Выбрать предмет', {
          width: w, height: 42, size: 16,
          onClick: () => run ? openRucksack(this, c.uid, { playerStore: this.playerStore })
            : sel.kind === 'bag' ? this.openBagPicker(c, sel.cell) : this.openSlotPicker(c, gear, sel.ref),
        }));
      }
      return;
    }
    this.detailHeader('Характеристики', false,
      'Перед точкой указано число целых кубов. В скобках рядом с ним показан бонус чертежа, если он есть. После точки указано текущее значение статы.');
    const activate = activeCharacter(this.playerStore.state)?.uid !== c.uid;
    const area = new ScrollArea(this, 0, 48, w - 6, h - (activate ? 145 : 99));
    this.details.add(area);
    fillCharacterInfo(this, area, c, gear);
    if (activate) {
      const button = new Button(this, w / 2, h - 65, 'Сделать активным', {
        width: w, height: 40, size: 16, onClick: () => this.playerStore.act('setActiveCharacter', c.uid),
      }).setEnabled(!this.playerStore.state.arenaRun);
      attachTooltip(button.hit, () => ({ title: 'Сделать активным', note: 'Этот боец пойдёт в бой с главного экрана.' }));
      this.details.add(button);
    }
    this.details.add(new Button(this, w / 2, h - 21, 'Пресеты', {
      variant: 'beige', width: w, height: 40, size: 16,
      onClick: () => this.toggleSel({ kind: 'preset', slot: this.presetSel }),
    }));
  }

  private renderBagInfo(c: CharacterState, gear: Gear, w: number, h: number) {
    this.detailHeader('Рюкзак', !this.bagOpen);
    const cells = bagSlots(c);
    const used = cells.filter(Boolean).length;
    this.details.add(rucksackDetails(this, w, gear.itemAt('rucksack')!, c.rucksackLevel, used, cells.length));
    const arena = inRun(this.playerStore.state, c.uid);
    const upgrade = this.playerStore.state.arenaRun?.charUid === c.uid ? null : rucksackUpgradeInfo(this.playerStore.state, c.uid);
    const buttons: Button[] = [];
    const addButton = (label: string, onClick: () => void, variant: 'brown' | 'beige' = 'beige') => {
      const b = new Button(this, w / 2, 0, label, { width: w, height: 40, size: 16, variant, onClick });
      buttons.push(b);
      return b;
    };
    addButton(this.bagOpen ? 'Закрыть' : 'Открыть', () => this.setBagOpen(!this.bagOpen), 'brown');
    const empty = addButton('Всё в инвентарь', () => this.playerStore.act('takeAllFromBag', c.uid)).setEnabled(used > 0 && !arena);
    if (arena) attachTooltip(empty.hit, () => ({ title: 'Всё в инвентарь', note: 'Доступно после серии арены.' }));
    if (upgrade && upgrade.level < upgrade.max) {
      const next = COMBAT.characterUpgrades.rucksackLevels[upgrade.level];
      this.details.add(text(this, 0, 269, `Следующий уровень — ${next.capacity} ячеек.\nНужен набор кожевника.`, {
        size: 14, wrap: w, color: COLOR.inkQuiet,
      }));
      const b = addButton('Улучшить', () => this.playerStore.act('upgradeRucksack', c.uid)).setEnabled(upgrade.ok);
      attachTooltip(b.hit, () => ({ title: 'Набор кожевника', rows: [['Нужно', String(upgrade.cost)], ['Есть', String(upgrade.have)]] }));
    }
    buttons.forEach((b, i) => this.details.add(b.setY(h - 21 - (buttons.length - i - 1) * 46)));
  }

  /** Предмет из ячейки: карточка как в инвентаре и действия под ней. */
  private renderItemInfo(c: CharacterState, gear: Gear, sel: Sel, item: Item, x0: number, w: number, h: number) {
    const run = inRun(this.playerStore.state, c.uid);
    const equipSlot = sel.kind === 'slot' && sel.ref !== 'rucksack' ? sel.ref : null;
    const target: UpgradeTarget | null = item.kind !== 'weapon' && item.kind !== 'artifact' ? null
      : equipSlot !== null ? { kind: 'equip', charUid: c.uid, slot: equipSlot }
        : sel.kind === 'bag' ? { kind: 'bag', charUid: c.uid, cell: sel.cell } : null;
    const up = target ? upgradeInfo(this.playerStore.state, target) : null;
    const cell = target && item.kind === 'weapon' ? cellInfo(this.playerStore.state, target) : null;
    const extraRows: Array<{ label: string; value: string; color?: string }> = [];
    if (item.kind === 'weapon' && item.ability.damage > 0) extraRows.push({ label: 'У этого бойца', value: fmt1(slotDamage(item, gear.stats).damage), color: COLOR.lose });
    const artifact = item.kind === 'artifact' && equipSlot !== null ? item.artifact : undefined;
    const artifactSettings = artifact && equipSlot !== null ? artifactSettingsOf(c, equipSlot) : undefined;
    const gap = requirementGap(item, gear.stats) > 0 ? this.gapText(item, gear.stats) : '';
    const count = sel.kind === 'bag' ? bagSlots(c)[sel.cell]?.count : undefined;
    const potion = sel.kind === 'potion' ? c.potions[sel.stat] : undefined;
    const potionCharges = potion ? { left: run ? potion.charges : COMBAT.characterUpgrades.potionLevels[potion.level - 1].charges, max: COMBAT.characterUpgrades.potionLevels[potion.level - 1].charges } : undefined;
    const gemsInfo = target && item.kind === 'weapon' ? gemInfo(this.playerStore.state, target) : null;
    // ячейки камней — прямо в карточке; клик по ячейке открывает выбор камня
    const gems = target && gemsInfo ? { info: gemsInfo, onCell: (k: number) => void openGemPicker(this, target, k, this.playerStore) } : null;
    const potionUp = sel.kind === 'potion' ? potionUpgradeInfo(this.playerStore.state, c.uid, sel.stat) : null;
    const upRow = !!up && !run && (up.reason !== 'max' || !!cell);
    const rowsBelow = 1 + Number(upRow) + Number(!!artifact);
    const reserve = rowsBelow * 46 + 6;
    const area = new ScrollArea(this, x0, 48, w - 6, h - reserve - 48);
    this.details.add(area);
    fillItemInfo(this, area, item, { count, potionCharges, artifactSettings, up, cell, gems, extraRows, note: gap ? { text: gap, color: COLOR.lose } : undefined });
    const bw = (w - 8) / 2;
    const yb = h - 20;
    if (artifact && equipSlot !== null) {
      const locked = run && this.playerStore.state.arenaRun?.inBattle;
      this.details.add(new Button(this, x0 + w / 2, yb - (upRow ? 92 : 46), 'Настроить триггер', {
        width: w, height: 40, size: 16,
        onClick: () => this.configureArtifact(c, equipSlot, item.name),
      }).setEnabled(!locked));
    }
    if (potionUp && sel.kind === 'potion') {
      const upgrade = new Button(this, x0 + w / 2, yb, potionUp.reason === 'max' ? 'Зелье · максимум' : `Прокачать · ${potionUp.cost} набор`, {
        width: w, height: 40, size: 16,
        onClick: () => this.playerStore.act('upgradePotion', c.uid, sel.stat),
      }).setEnabled(potionUp.ok);
      attachTooltip(upgrade.hit, () => {
        const levels = COMBAT.characterUpgrades.potionLevels;
        const next = levels[Math.min(potionUp.level, levels.length - 1)];
        return { title: 'Набор алхимика', rows: [['Нужно', '1'], ['Есть', String(potionUp.have)]], note: `Флакон: ${next.restoreAmount} куб. за заряд, ${next.charges} зарядов.` };
      });
      this.details.add(upgrade);
      return;
    }
    if (run) {
      // в серии арены снаряжение и рюкзак меняются только через окно рюкзака
      this.details.add(new Button(this, x0 + w / 2, yb, 'Рюкзак · сменить', {
        variant: 'beige', width: w, height: 40, size: 16,
        onClick: () => openRucksack(this, c.uid, { playerStore: this.playerStore }),
      }));
      return;
    }
    const yUp = yb - 46;
    if (upRow && target && up) {
      const label = up.reason === 'max' ? 'Макс. уровень' : `Прокачать · ${up.cost}${item.kind === 'artifact' ? ' набора' : ''}`;
      const upgrade = new Button(this, x0 + (cell ? bw : w) / 2, yUp, label, {
        width: cell ? bw : w, height: 40, size: 15,
        onClick: () => this.playerStore.act(item.kind === 'artifact' ? 'upgradeArtifact' : 'upgradeWeapon', target),
      }).setEnabled(up.ok);
      if (item.kind === 'artifact') attachTooltip(upgrade.hit, () => ({ title: getItem(up.resourceId).name, rows: [['Нужно', String(up.cost)], ['Есть', String(up.have)]] }));
      this.details.add(upgrade);
      if (cell) this.details.add(
        new Button(this, x0 + w - bw / 2, yUp, cell && cell.reason !== 'max' ? `Ячейка · ${cell.cells}/${cell.max}` : 'Ячеек максимум', {
          variant: 'beige', width: bw, height: 40, size: 15,
          onClick: () => this.playerStore.act('addGemCell', target),
        }).setEnabled(cell.ok),
      );
    }
    const replace = () => (sel.kind === 'slot' ? this.openSlotPicker(c, gear, sel.ref) : sel.kind === 'bag' ? this.openBagPicker(c, sel.cell) : undefined);
    const remove = () => {
      this.sel = null;
      if (sel.kind === 'slot') this.playerStore.act('unequip', c.uid, sel.ref);
      else if (sel.kind === 'bag') this.playerStore.act('takeFromBag', c.uid, sel.cell);
    };
    this.details.add(new Button(this, x0 + bw / 2, yb, 'Заменить', { variant: 'beige', width: bw, height: 40, size: 16, onClick: replace }));
    this.details.add(new Button(this, x0 + w - bw / 2, yb, sel.kind === 'bag' ? 'Вынуть' : 'Снять', { variant: 'beige', width: bw, height: 40, size: 16, onClick: remove }));
  }

  private configureArtifact(c: CharacterState, slot: number, name: string) {
    const settings = artifactSettingsOf(c, slot);
    const available = STATS.filter((stat) => c.blockStats.includes(stat));
    const m = new Modal(this, { title: name, width: 520, height: 308, closeStyle: 'parchment' });
    const { content, innerW: w, innerH: h } = m.card;
    const options = <T extends string>(y: number, title: string, values: readonly T[], label: (value: T) => string, selected: () => T, pick: (value: T) => void) => {
      content.add(text(this, 0, y, title, { size: 15, color: COLOR.inkQuiet }));
      const width = (w - 16) / 3;
      const buttons = values.map((value, i) => new Button(this, width / 2 + (i % 3) * (width + 8), y + 39 + Math.floor(i / 3) * 34, label(value), {
        width, height: 32, size: 14, variant: value === selected() ? 'wood' : 'beige',
        onClick: () => {
          pick(value);
          buttons.forEach((button, k) => button.setVariant(values[k] === selected() ? 'wood' : 'beige'));
        },
      }));
      content.add(buttons);
    };
    options(0, 'Когда уничтожены свои кубы', ARTIFACT_TRIGGERS, (trigger) => `${ARTIFACT_TRIGGER_LABEL[trigger]} · ${ARTIFACT_MANA_COST[trigger]} МН`, () => settings.trigger, (value) => { settings.trigger = value; });
    options(66, 'Тип кубов для триггера', available, (stat) => STAT_LABEL[stat], () => settings.stat, (value) => { settings.stat = value; });
    content.add(new Button(this, w / 2, h - 22, 'Сохранить', {
      width: 210, height: 42, onClick: () => {
        m.close();
        this.playerStore.act('setArtifactSettings', c.uid, slot, settings);
      },
    }));
  }

  /** Что лежит в пресете: руки, артефакты, рюкзак и его ячейки. */
  private fillPresetInfo(area: ScrollArea, c: CharacterState, slot: number) {
    const p = presetsOf(c)[slot];
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const w = area.w;
    const ct = area.content;
    let y = 0;
    ct.add(text(this, 0, y, `ПРЕСЕТ ${slot + 1}`, { kind: 'display', size: 20 }));
    y += 30;
    if (!p) {
      y += area.addLines(0, y, 'Пусто. Нажми «Сохранить в пресет» — запомнится всё, что надето сейчас, и содержимое рюкзака.', { size: 13, color: COLOR.inkQuiet, wrap: w });
      area.layout(y);
      return;
    }
    const line = (label: string, id: string | null, count?: number) => {
      const r = this.add.container(0, y);
      r.add(text(this, 0, 9, label.toUpperCase(), { size: 11, color: COLOR.inkQuiet }).setOrigin(0, 0.5));
      if (id && hasItem(id)) {
        const it = getItem(id);
        const icon = createItemIcon(this, it, 24) as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
        icon.setPosition(96, 9);
        r.add(icon);
        r.add(text(this, 114, 9, `${it.name}${count && count > 1 ? ` ×${count}` : ''}`, { size: 13, wrap: w - 114 }).setOrigin(0, 0.5));
      } else {
        r.add(text(this, 114, 9, '—', { size: 13, color: COLOR.inkQuiet }).setOrigin(0, 0.5));
      }
      ct.add(r);
      y += Math.max(28, r.getBounds().height + 6);
    };
    bp.slots.forEach((sl, i) => line(sl.type === 'Hand' ? (sl.isLeftHand ? 'Л. рука' : 'П. рука') : slotLabel(bp, i).replace('Артефакт', 'Арт.'), p.equipment[i] ?? null));
    const bag = p.bag.map((b, k) => [b, k] as const).filter(([b]) => b);
    if (bag.length) {
      y += 4;
      ct.add(dottedLine(this, 0, y, w));
      y += 8;
      ct.add(text(this, 0, y, 'В РЮКЗАКЕ', { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
      y += 20;
      for (const [b, k] of bag) line(`Ячейка ${k + 1}`, b!.itemId, b!.count);
    }
    area.layout(y);
  }

  // ───────────── подсказки ─────────────

  private itemTooltip(item: Item, stats: CharacterStats, action?: string, settings?: ArtifactSettings): TooltipContent {
    const rows = itemRows(item, settings).map((r) => [r.label, r.value, r.color] as [string, string, string?]);
    if (item.kind === 'weapon' && item.ability.damage > 0) {
      const d = slotDamage(item, stats);
      rows.unshift(['У этого бойца', fmt1(d.damage), '#c0281e']);
    }
    const gap = requirementGap(item, stats);
    const hint = gap > 0 ? this.gapText(item, stats) : action;
    const note = item.kind === 'artifact' ? [itemDescription(item), hint].filter(Boolean).join('\n') : hint;
    return withUpgrade({ title: item.name, rows, note }, item);
  }

  private gapText(item: Item, stats: CharacterStats): string {
    if (item.kind !== 'weapon' && item.kind !== 'artifact') return '';
    return `Нужно ${item.minStatRequired} ${STAT_LABEL_GEN[item.scalingStat]}, у бойца ${fmt1(stats.base[item.scalingStat])}.`;
  }

  private slotHint(ref: SlotRef, bp: CharacterBlueprint): string {
    if (ref === 'rucksack') return 'Сюда — рюкзак: лут и зелья на арене.';
    return bp.slots[ref].type === 'Hand' ? 'Сюда — оружие.' : 'Сюда — артефакт (тратит ману).';
  }

  // ───────────── подтверждения ─────────────

  private openSettings(uid: string) {
    const state = this.playerStore.state;
    const c = state.characters.find((entry) => entry.uid === uid);
    if (!c) return;
    const m = new Modal(this, { title: 'Настройки персонажа', width: 390, height: 286, closeStyle: 'parchment' });
    const w = m.card.innerW;
    const edit = new Button(this, w / 2, 68, 'Изменить', {
      variant: 'beige', width: w, height: 42, size: 18,
      onClick: () => {
        m.close();
        this.go(SCENE.craft, { blueprintId: c.blueprintId, editCharUid: uid } satisfies CraftSceneData);
      },
    }).setEnabled(!editLocked(state, uid) && !this.previewBack);
    attachTooltip(edit.hit, () => ({ title: 'Изменить', note: this.previewBack ? 'Сборка доступна в игре.' : 'Открыть сборку персонажа.' }));
    m.card.content.add([
      new Button(this, w / 2, 21, 'Переименовать', {
        variant: 'beige', width: w, height: 42, size: 18,
        onClick: () => { m.close(); this.renameCharacter(c); },
      }),
      edit,
      new Button(this, w / 2, 115, 'Разобрать', {
        variant: 'danger', width: w, height: 42, size: 18,
        onClick: () => { m.close(); this.confirmCharacterDisassembly(c); },
      }).setEnabled(!inRun(state, uid)),
      new Button(this, w / 2, 162, 'Закрыть', {
        variant: 'beige', width: w, height: 42, size: 18, onClick: () => m.close(),
      }),
    ]);
  }

  private renameCharacter(c: CharacterState) {
    const m = new Modal(this, { title: 'Переименовать', width: 410, height: 225, closeStyle: 'parchment' });
    const w = m.card.innerW;
    const submit = (value: string) => {
      const name = validName(value);
      if (!name) return;
      m.close();
      if (name !== c.name) this.playerStore.act('renameCharacter', c.uid, name);
    };
    const field = new TextField(this, 0, 27, {
      width: w, value: c.name, maxLength: NAME_MAX, placeholder: 'Имя персонажа',
      onChange: (value) => ok.setEnabled(!!validName(value)), onSubmit: submit,
    });
    const ok = new Button(this, w * 0.75, 101, 'ОК', {
      width: w / 2 - 5, height: 42, size: 18, onClick: () => submit(field.text),
    });
    m.card.content.add([
      text(this, 0, 3, 'Имя персонажа', { size: 14 }), field, this.settingsBack(m, c.uid, 101), ok,
    ]);
    field.focus();
  }

  private settingsBack(m: Modal, uid: string, y: number) {
    const w = m.card.innerW;
    return new Button(this, w * 0.25, y, 'Назад', {
      variant: 'beige', width: w / 2 - 5, height: 42, size: 18,
      onClick: () => { m.close(); this.openSettings(uid); },
    });
  }

  private confirmCharacterDisassembly(c: CharacterState) {
    const m = new Modal(this, { title: 'Разобрать персонажа?', width: 475, height: 248, closeStyle: 'parchment' });
    const w = m.card.innerW;
    const message = text(this, w / 2, 10, '', { size: 16, align: 'center', wrap: w }).setOrigin(0.5, 0);
    const update = () => {
      const current = this.playerStore.state.characters.find((entry) => entry.uid === c.uid) ?? c;
      message.setText(`Разобрать «${current.name}»?\nВернётся ${characterRefund(current)} куб.\nСнаряжение и содержимое рюкзака перейдут в инвентарь.`);
    };
    update();
    const timer = this.time.addEvent({ delay: 500, loop: true, callback: update });
    message.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove());
    m.card.content.add([
      message, this.settingsBack(m, c.uid, 126),
      new Button(this, w * 0.75, 126, 'Разобрать', {
        variant: 'danger', width: w / 2 - 5, height: 42, size: 18,
        onClick: () => { m.close(); this.playerStore.act('disassembleCharacter', c.uid); },
      }),
    ]);
  }
}

