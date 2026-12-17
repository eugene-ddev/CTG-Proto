import { cubeList } from '../data/cubes';
import { kitUpgradeButton, openUpgradeDialog, weaponUpgradeButton } from '../ui/EquipmentUpgrade';
import { characterTile } from '../ui/CharacterTile';
import { characterEquipmentSlot } from '../ui/CharacterEquipmentSlot';
import { characterRucksackSlot, characterSettingsButton } from '../ui/CharacterShortcuts';
import { CONSUMABLE_SLOT_SIZE, consumableSlot, potionBeltWidth } from '../ui/PotionBelt';
import { addFighterButton } from '../ui/IconControls';
import { rucksackDetails, rucksackEquipmentRow, rucksackWidget } from '../ui/RucksackPanel';
import Phaser from 'phaser';
import { PRESET_MISS_LABEL, PRESET_SLOTS, applyPreset, matchesPreset, presetsOf, type PresetReport } from '../core/preset';
import { ScrollArea } from '../ui/ScrollArea';
import { fillItemInfo } from '../ui/itemInfo';
import { itemOf as resolveItem } from '../core/character';
import { enableSlotDrag } from '../ui/bagDrag';
import { isDragRelease } from '../ui/dragGuard';
import { isUnlocked } from '../core/craft';
import type { CraftTarget } from '../core/craftTarget';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData, type CraftSceneData } from './keys';
import { editLocked } from '../core/edit';
import { ROTATION_BLUEPRINTS, getBlueprint, getItem, hasItem } from '../data/catalog';
import { NAME_MAX, artifactSettingsOf, bagAccepts, bagSlots, characterRefundCubes, characterStats, requirementGap, slotAccepts, slotDamage, slotLabel, moveConsumable, moveEquipped, moveInBag, validName, type CharacterStats, type SlotRef } from '../core/character';
import { consumableAccepts, type CharacterState, type PlayerState } from '../core/state';
import type { ArtifactSettings, Blueprint, BlueprintKind, CharacterBlueprint, Item } from '../data/types';
import { STAT_LABEL_GEN, itemDescription, itemRows } from '../data/labels';
import { openArtifactTrigger } from '../ui/ArtifactTrigger';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { Store, store } from '../game/store';
import { characterPreviewState } from '../game/characterPreviewState';
import { cellInfo, JEWELER_ID, kitUpgradeInfo, upgradeInfo, type UpgradeTarget } from '../core/upgrade';
import { openGemPicker } from '../ui/GemPicker';
import { fillCharacterInfo } from '../ui/CharacterInfo';
import { Button } from '../ui/Button';
import { closeIconButton, type CloseButtonStyle } from '../ui/CloseIconButton';
import { createItemIcon } from '../ui/ItemIcon';
import { openItemPicker, type ItemPickerEntry } from '../ui/ItemPicker';
import { Modal } from '../ui/Modal';
import { openRucksack } from '../ui/RucksackModal';
import { canDrinkPotion, activeCharacter, equipFromBag, inRun, potionEffect, potionInCell, stowToBagCell } from '../core/arena';
import { Card, dottedLine, panelHitArea } from '../ui/Panel';
import { panelHeading } from '../ui/PanelHeading';
import { Pager } from '../ui/Pager';
import { Slot } from '../ui/Slot';
import { TextField } from '../ui/TextField';
import { text } from '../ui/text';
import { TAB_PANEL_TOP, WOOD_COLOR as COLOR, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { anchorToEdge } from '../ui/viewport';
import { Tooltip, attachTooltip, type TooltipContent } from '../ui/Tooltip';
import { withUpgrade } from '../ui/upgradeTip';
import { modelView } from '../ui/modelView';
import { practiceBlueprintId, practiceFighter, practiceLoadoutReady, practiceModuleActive, practiceTrophyId, practiceWeapons } from '../core/onboardingPractice';
import { characterPracticeGuide, type CharacterPracticeView } from '../game/characterPracticeGuide';
import { practiceRequest } from '../game/practiceGuide';
import { characterPracticeModule, practicePacking } from '../game/practicePacking';
import type { TutorialTarget } from '../ui/TutorialGuide';

const SELECTED_KEY = 'characters.selected';
const STAGE_W = 696;
const STAGE_H = 560;
const STAGE_CX = STAGE_W / 2;
/** Поворот модели на экране персонажа, градусы (как стрелка «вправо» в сборке — rotateBy(1)). */
const MODEL_YAW = 180;

/** Выбор в правой колонке. */
type Sel = { kind: 'slot'; ref: SlotRef } | { kind: 'bag'; cell: number } | { kind: 'consumable'; cell: number } | { kind: 'preset'; slot: number };
const sameSel = (a: Sel | null, b: Sel) => !!a && JSON.stringify(a) === JSON.stringify(b);
const LIST_PAGE = 4;

/** Что нужно правой панели: чертёж, характеристики и предмет в ячейке. */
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
  private previewWithPanels = false;
  private previewTheme?: CharactersSceneData['previewTheme'];

  protected override get contentSurface() {
    return this.previewWithPanels ? 'parchment' as const : 'arena' as const;
  }
  private playerStore = store;
  private guide?: { destroy(): void };
  private practiceSurfaces = new Map<string, { getBounds(): TutorialTarget }>();
  private practiceModal?: CharacterPracticeView['modal'];
  private requestedPractice?: CharactersSceneData['practiceModule'];
  private freePlayStart?: Button;

  constructor() {
    super(SCENE.characters);
  }

  init(data: CharactersSceneData) {
    this.pendingChar = data?.charUid;
    this.requestedPractice = data?.practiceModule;
    this.previewBack = data?.previewBack;
    this.previewWithPanels = !!this.previewBack && !!data?.previewWithPanels;
    this.previewTheme = this.previewBack ? data?.previewTheme : undefined;
    // Phaser сохраняет параметры последнего запуска, если следующая вкладка открыта без параметров.
    this.sys.settings.data = {};
    this.playerStore = this.previewBack ? new Store(characterPreviewState()) : store;
  }

  create() {
    this.listPage = 0;
    this.sel = null;
    this.bagOpen = false;
    this.practiceModal = undefined;
    this.presetSel = 0;
    const preview = this.previewBack !== undefined;
    const transparent = !this.previewWithPanels;
    this.setupScreen({
      title: 'Персонаж', tab: 'characters', preview, previewTheme: this.previewTheme,
      ...(preview ? { back: SCENE.uiKit, backData: { back: this.previewBack, tab: 'panels', theme: this.previewTheme } } : {}),
    });

    this.list = new Card(this, 28, TAB_PANEL_TOP, 172, STAGE_H, { variant: 'framedParchment', padding: transparent ? undefined : 21, transparent });
    this.listRows = this.add.container(0, 0);
    this.list.content.add(this.listRows);
    this.body = new Card(this, 212, TAB_PANEL_TOP, STAGE_W, STAGE_H, { padding: 0, transparent }).content;
    this.right = new Card(this, 920, TAB_PANEL_TOP, 332, STAGE_H, { variant: 'framedParchment', padding: transparent ? undefined : 28, transparent });
    anchorToEdge(this.list, 'left', 28);
    anchorToEdge(this.right, 'right', 28);
    this.details = this.add.container(0, 0);
    this.right.content.add(this.details);

    // по умолчанию — активный боец (закреплён вверху списка); после сборки — свежесобранный
    const state = this.playerStore.state;
    const practice = !preview && state.onboarding?.hintsEnabled &&
      characterPracticeModule(state, this.requestedPractice) ? practiceFighter(state) : undefined;
    const want = this.pendingChar ?? practice?.uid ?? activeCharacter(state)?.uid;
    this.pendingChar = undefined;
    this.selected = want && this.playerStore.state.characters.some((c) => c.uid === want) ? want : this.playerStore.state.characters[0]?.uid ?? null;
    if (this.selected && !preview) this.registry.set(SELECTED_KEY, this.selected);
    const c0 = this.playerStore.state.characters.find((c) => c.uid === this.selected);
    if (c0) this.presetSel = this.matchingPreset(c0);
    // выбранный не активный — на странице списка, где он виден
    const idx = this.listOrder(this.playerStore.state).rest.findIndex((c) => c.uid === this.selected);
    if (idx >= 0) this.listPage = Math.floor(idx / (LIST_PAGE - 1));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.guide?.destroy();
      this.guide = undefined;
      this.practiceModal = undefined;
      this.freePlayStart = undefined;
    });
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
    this.listRows.add(panelHeading(this, w / 2, 10, 'Мои бойцы', { surface: this.contentSurface, align: 'center', compact: true, width: w }));
    this.listRows.add(dottedLine(this, 0, 27, w, this.screenPalette.divider));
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
    this.practiceSurfaces.clear();
    this.guide?.destroy();
    this.guide = undefined;
    this.freePlayStart?.destroy();
    this.freePlayStart = undefined;
    const c = s.characters.find((x) => x.uid === this.selected);
    if (!c) return this.renderEmpty();
    this.renderCharacter(c);
    this.refreshPractice(s, c);
  }

  private refreshPractice(s: PlayerState, c: CharacterState) {
    this.guide?.destroy();
    this.guide = undefined;
    if (this.previewBack || s.arenaRun || practiceFighter(s)?.uid !== c.uid) return;
    const module = characterPracticeModule(s, this.requestedPractice);
    if (!module) return;
    const startFight = async () => {
      if (!practiceLoadoutReady(store.state)) return;
      if (!store.state.onboarding?.practice?.assemblyPrepared && !await practiceRequest(this, 'onboardingPrepareAssembly', c.uid)) return;
      if (await practiceRequest(this, 'startRun', c.uid, 1)) this.go(SCENE.opponent, { charUid: c.uid });
    };
    if (!s.onboarding?.hintsEnabled) {
      if (practiceModuleActive(s, 'assembly') && practiceLoadoutReady(s) && !this.freePlayStart)
        this.freePlayStart = new Button(this, 1086, 96, 'Серия · 1 бой', { width: 194, height: 36, size: 16, onClick: startFight });
      return;
    }
    for (const tab of ['inventory', 'blueprints']) {
      const nav = this.children.getByName(`nav.${tab}`) as Button;
      this.practiceSurfaces.set(tab, nav.hit);
    }
    const selection = this.sel?.kind === 'slot' ? 'hand.' + this.sel.ref :
      this.sel?.kind === 'bag' ? 'bag.' + this.sel.cell : '';
    this.guide = characterPracticeGuide(this, s, c, {
      module, surfaces: this.practiceSurfaces, selection, bagOpen: this.bagOpen, modal: this.practiceModal,
      startFight, blueprints: () => this.toBlueprints('weapon'),
    });
  }

  private renderEmpty() {
    this.body.add(text(this, STAGE_CX, 220, 'Персонажей пока нет', {
      kind: 'display', size: 34, color: this.screenPalette.ink,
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
        const entry = slot === 'rucksack' ? c.rucksack : c.equipment[slot];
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
    if (!c.rucksack) this.bagOpen = false;
    this.renderCharacterHeader(c, gear);
    if (this.bagOpen) this.renderBag(c, gear);
    else this.renderFighter(c, gear);
    this.renderInfo(c, gear);
  }

  private renderCharacterHeader(c: CharacterState, gear: Gear) {
    const shortcutInset = 76;
    const shortcutY = 62;
    const name = text(this, STAGE_CX, shortcutY, c.name, {
      kind: 'display', size: 44, color: this.screenPalette.ink,
    }).setOrigin(0.5);
    const item = gear.itemAt('rucksack');
    const locked = inRun(this.playerStore.state, c.uid);
    const bag = characterRucksackSlot(this, shortcutInset, shortcutY, item, this.bagOpen,
      item ? () => this.setBagOpen(!this.bagOpen) : locked ? undefined : () => this.openSlotPicker(c, gear, 'rucksack'));
    const nameWidth = STAGE_W - 2 * (shortcutInset + bag.size / 2 + 14);
    name.setScale(Math.min(1, nameWidth / name.width));
    this.practiceSurfaces.set('bagButton', bag.hit);
    const settings = characterSettingsButton(this, STAGE_W - shortcutInset, shortcutY, () => this.openSettings(c.uid));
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
    view.on('blockclick', (i: number) => {
      const cur = this.playerStore.state.characters.find((x) => x.uid === c.uid);
      if (cur?.brokenBlocks.includes(i)) this.playerStore.act('drinkPotion', c.uid, cur.blockStats[i], i);
    });
    this.body.add(view);
    const equipment = this.renderGear(c, gear);
    this.enableGearDrag(c, equipment, []);
    this.renderConsumables(c);
  }

  private renderConsumables(c: CharacterState) {
    const gap = 10;
    const size = CONSUMABLE_SLOT_SIZE;
    const start = STAGE_CX - (potionBeltWidth(size, gap) - size) / 2;
    const y = c.brokenBlocks.length ? 482 : 499;
    const locked = inRun(this.playerStore.state, c.uid);
    this.body.add(text(this, STAGE_CX, y - 44, 'РАСХОДНИКИ', { size: 12, color: this.screenPalette.inkQuiet, letterSpacing: 1 }).setOrigin(0.5));
    const potions = c.consumables.map((_, cell) => potionInCell(c, cell));
    const slots = potions.map((potion, cell) => {
      const selection = { kind: 'consumable', cell } as const;
      return consumableSlot(this, start + cell * (size + gap), y, {
        potion, selected: sameSel(this.sel, selection),
        tooltip: () => potion ? {
          title: potion.item.name,
          rows: [['В стаке', `${potion.entry.count}/${potion.item.maxStack}`], ['За одно зелье', `до ${potion.item.restoreAmount} куб.`]],
          note: 'Клик — сведения справа. Перетащи стак в другую ячейку.',
        } : { title: `Расходники · ячейка ${cell + 1}`, note: locked ? 'Заполнение доступно после серии арены.' : 'Сюда подходят расходуемые предметы.' },
        onClick: potion ? () => this.toggleSel(selection) : locked ? undefined : () => this.openConsumablePicker(c, cell),
      });
    });
    this.body.add(slots);
    enableSlotDrag(this, slots, potions.map((potion) => potion?.item ?? null), size - 10, (from, to) => {
      if (this.sel?.kind === 'consumable') {
        if (this.sel.cell === from) this.sel = { kind: 'consumable', cell: to };
        else if (this.sel.cell === to) this.sel = { kind: 'consumable', cell: from };
      }
      this.playerStore.act('moveConsumable', c.uid, from, to);
    }, slots, (from, to) => !!moveConsumable(this.playerStore.state, c.uid, from, to));
  }

  // ───────────── снаряжение ─────────────

  /** Предмет выбранной ячейки (или null). */
  private selItem(c: CharacterState, gear: Gear): Item | null {
    const sl = this.sel;
    if (!sl || sl.kind === 'preset') return null;
    if (sl.kind === 'consumable') return potionInCell(c, sl.cell)?.item ?? null;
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
    const artifactY = [299, 128, 299];
    const equipment = bp.slots.map((spec, ref) => {
      const artifact = spec.type === 'Artifact';
      const i = artifact ? art++ : 0;
      const x = artifact ? artifactX[i] : STAGE_CX + (spec.isLeftHand ? -177 : 177);
      const y = artifact ? artifactY[i] : 190;
      const item = gear.itemAt(ref);
      const label = slotLabel(bp, ref);
      const button = characterEquipmentSlot(this, x, y, {
        item, artifact, compact, selected: sameSel(this.sel, { kind: 'slot', ref }),
        tooltip: () => item ? this.itemTooltip(item, gear.stats, 'Клик — сведения справа', artifact ? artifactSettingsOf(c, ref) : undefined)
          : { title: label, note: this.slotHint(ref, bp) },
        onClick: () => {
          if (item) {
            this.toggleSel({ kind: 'slot', ref });
          } else if (inRun(this.playerStore.state, c.uid)) {
            openRucksack(this, c.uid, { playerStore: this.playerStore });
          } else {
            this.openSlotPicker(c, gear, ref);
          }
        },
      });
      this.practiceSurfaces.set('hand.' + ref, button.hit);
      if (!compact) this.body.add([
        button,
        text(this, x, y + button.size / 2 + 5, label, {
          size: 12, color: artifact ? (this.screenPalette.dark ? '#e5c4ff' : '#5d3c71') : this.screenPalette.inkQuiet, align: 'center', wrap: 116,
        }).setOrigin(0.5, 0),
      ]);
      return { button, ref, item, label, artifact };
    });
    if (compact) this.body.add(rucksackEquipmentRow(this, 0, 420, STAGE_W, equipment));
    return equipment;
  }

  private renderBag(c: CharacterState, gear: Gear) {
    const x = 26;
    const y = 112;
    const w = STAGE_W - x * 2;
    const bag = rucksackWidget(this, x, y, w, STAGE_H - y - 33, bagSlots(c), {
      selected: this.sel?.kind === 'bag' ? this.sel.cell : undefined,
      tooltip: (item) => this.itemTooltip(item, gear.stats, 'Клик — сведения справа'),
      onSelect: (cell) => this.toggleSel({ kind: 'bag', cell }),
      onClose: () => this.setBagOpen(false),
    });
    this.body.add(bag.root);
    bag.cells.forEach(({ button }, index) => this.practiceSurfaces.set('bag.' + index, button.hit));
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
  private renderPresets(c: CharacterState, y: number, width: number) {
    const list = presetsOf(c);
    const locked = inRun(this.playerStore.state, c.uid);
    this.presetSel = Phaser.Math.Clamp(this.presetSel, 0, PRESET_SLOTS - 1);

    const cell = 36;
    const top = 18;
    const gap = (width - PRESET_SLOTS * cell) / (PRESET_SLOTS - 1);
    list.forEach((p, k) => {
      const cx = cell / 2 + k * (cell + gap);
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
      this.details.add(text(this, cx - cell / 2 + 4, cy - cell / 2 + 2, String(k + 1), { kind: 'mono', size: 10, weight: 700, color: COLOR.lightQuiet }).setStroke('#271509', 2));
      if (p) this.crossButton(this.details, cx + cell / 2 - 6, cy - cell / 2 + 6, 18, 'bezel', `Очистить пресет ${k + 1}`, () => this.playerStore.act('clearPreset', c.uid, k));
    });
    const k = this.presetSel;
    const p = list[k];
    const same = matchesPreset(c, k);
    const by = y + top + cell + 19;
    if (p) {
      // обновить — записать в ячейку то, что надето сейчас (серая, если и так совпадает)
      const upd = new Button(this, width - 52, by, 'Обновить', {
        variant: 'beige', width: 104, height: 36, size: 15,
        onClick: () => this.playerStore.act('savePreset', c.uid, k),
      }).setEnabled(!same);
      attachTooltip(upd.hit, () => ({ title: `Обновить пресет ${k + 1}`, note: same ? 'Пресет уже совпадает с надетым.' : 'Запомнить в этой ячейке то, что надето сейчас, и содержимое рюкзака.' }));
      this.details.add(upd);
    }
    const btn = p
      ? new Button(this, 80, by, `Применить ${k + 1}`, {
          variant: 'beige', width: 160, height: 36, size: 15,
          onClick: () => this.confirmPreset(c.uid, k),
        }).setEnabled(!same && !locked)
      : new Button(this, width / 2, by, `Сохранить в пресет ${k + 1}`, {
          variant: 'beige', width, height: 36, size: 15,
          onClick: () => this.playerStore.act('savePreset', c.uid, k),
        });
    // уже применён (надето как в пресете) или боец в серии — кнопка серая, причина в подсказке
    if (p && (locked || same)) attachTooltip(btn.hit, () => ({ title: 'Пресет', note: locked ? 'В серии арены снаряжение меняется только из рюкзака.' : 'Уже надето как в этом пресете.' }));
    this.details.add(btn);
  }

  /**
   * Предпросмотр применения пресета. Отчёт считается тем же applyPreset без записи состояния.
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
    const lines: Array<[string, string, string?]> = [];
    if (keep.length) lines.push(['Останется', list(keep)]);
    if (fromInv.length) lines.push(['Из инвентаря', list(fromInv)]);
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
    }, 0) + 64;
    const m = new Modal(this, { title: `Применить пресет ${slot + 1}?`, width: W, height: contentH + 120, closeStyle: 'parchment' });
    const w = m.card.innerW;
    let y = 0;
    for (const [k, v, color] of lines) {
      m.card.content.add(text(this, 0, y, k, { size: 14, weight: 700 }));
      const t = text(this, 130, y, v, { size: 14, wrap: w - 130, color: color ?? COLOR.ink });
      m.card.content.add(t);
      y += Math.max(26, t.height + 10);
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
    const accepts = (item: Item) => slotAccepts(gear.bp, ref, item);
    const target = { charUid: c.uid, slot: ref };
    if (ref === 'rucksack') {
      if (inRun(this.playerStore.state, c.uid)) return;
      openItemPicker(this, {
        title: 'Выбрать рюкзак',
        entries: this.pickerEntries(c, accepts,
          (uid) => this.playerStore.act('equip', c.uid, ref, uid), () => undefined),
        tooltip: ({ item }) => this.itemTooltip(item, gear.stats,
          item.kind === 'bag' && item.capacity < bagSlots(c).length ? 'Предметы из лишних ячеек вернутся в инвентарь.' : 'Клик — надеть'),
        emptyItemText: 'рюкзаков',
        ...this.pickerBlueprints(accepts, target),
      });
      return;
    }
    const { bp } = gear;
    const current = gear.itemAt(ref);
    const settings = current?.kind === 'artifact' && current.artifact ? artifactSettingsOf(c, ref) : undefined;
    const weapon = bp.slots[ref].type === 'Hand';
    const kindName = weapon ? 'оружие' : 'артефакт';
    this.showItemPicker(c, {
      title: `${slotLabel(bp, ref)} — ${kindName}`,
      entries: this.pickerEntries(c, accepts,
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
      emptyItemText: weapon ? 'оружия' : 'артефактов',
      ...this.pickerBlueprints(accepts, target),
    });
  }

  private openBagPicker(c: CharacterState, cell: number) {
    const cur = bagSlots(c)[cell];
    const stats = characterStats(getBlueprint(c.blueprintId) as CharacterBlueprint, c.blockStats, c.brokenBlocks);
    this.showItemPicker(c, {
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
      emptyItemText: 'подходящих ресурсов и снаряжения',
      ...this.pickerBlueprints(bagAccepts, { charUid: c.uid, bagCell: cell }),
    });
  }

  private openConsumablePicker(c: CharacterState, cell: number) {
    if (inRun(this.playerStore.state, c.uid)) return;
    const potion = potionInCell(c, cell);
    const entries: ItemPickerEntry[] = this.playerStore.state.inventory.filter(entry => consumableAccepts(entry.itemId)).map(entry => ({
      uid: entry.uid, item: getItem(entry.itemId), count: entry.count, source: 'inventory',
      pick: () => this.playerStore.act('putConsumable', c.uid, cell, entry.uid),
    }));
    openItemPicker(this, {
      title: `Расходники · ячейка ${cell + 1}`,
      entries,
      current: potion ? {
        item: potion.item, count: potion.entry.count, clearLabel: 'Вынуть в инвентарь',
        clear: () => this.playerStore.act('takeConsumable', c.uid, cell),
      } : undefined,
      blocked: item => potion?.item.id === item.id && potion.entry.count >= potion.item.maxStack,
      tooltip: ({ item }) => ({ title: item.name, note: itemDescription(item) }),
      emptyItemText: 'расходников',
      ...this.pickerBlueprints((item) => consumableAccepts(item.id), { charUid: c.uid, consumableCell: cell }),
    });
  }

  private showItemPicker(c: CharacterState, opts: Parameters<typeof openItemPicker>[1]) {
    const s = this.playerStore.state;
    if (this.previewBack || !s.onboarding?.hintsEnabled || characterPracticeModule(s, this.requestedPractice) !== 'assembly' ||
      practiceFighter(s)?.uid !== c.uid) {
      openItemPicker(this, opts);
      return;
    }
    const step = practicePacking(c, s.inventory, practiceWeapons(s));
    let entry: Slot | undefined;
    const focusEntry = step.kind === 'pack' || step.kind === 'equip'
      ? { uid: step.uid, onShow: (slot: Slot) => { entry = slot; } } : undefined;
    const modal = openItemPicker(this, { ...opts, focusEntry });
    this.watchPracticeModal(c, modal, 'equipment', entry);
  }

  private watchPracticeModal(c: CharacterState, modal: Modal, kind: NonNullable<CharacterPracticeView['modal']>['kind'], entry?: Slot) {
    this.practiceModal = { card: modal.card, entry: entry?.hit, kind };
    const refresh = () => {
      const state = this.playerStore.state;
      const current = state.characters.find(e => e.uid === c.uid);
      if (current && this.scene.isActive()) this.refreshPractice(state, current);
    };
    modal.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.practiceModal = undefined;
      // Сначала обычный picker выполняет выбранное действие и закрывается.
      if (this.scene.isActive()) this.time.delayedCall(0, refresh);
    });
    refresh();
  }

  private pickerEntries(
    c: CharacterState, accepts: (item: Item) => boolean,
    fromInventory: (uid: string) => void, fromBag: (cell: number) => void, excludeCell?: number,
  ): ItemPickerEntry[] {
    const inventory = this.playerStore.state.inventory.flatMap<ItemPickerEntry>((e) =>
      hasItem(e.itemId) && accepts(getItem(e.itemId))
        ? [{ uid: e.uid, source: 'inventory', item: resolveItem(e), count: e.count, pick: () => fromInventory(e.uid) }] : []);
    const bag = bagSlots(c).flatMap<ItemPickerEntry>((e, cell) => {
      if (cell === excludeCell || !e || !hasItem(e.itemId) || !accepts(getItem(e.itemId))) return [];
      return [{
        uid: e.uid, source: 'rucksack', item: resolveItem(e), count: e.count,
        pick: () => {
          const current = this.playerStore.state.characters.find((character) => character.uid === c.uid);
          if (current?.bag?.[cell]?.uid === e.uid) fromBag(cell);
        },
      }];
    });
    return [...inventory, ...bag].sort((a, b) => getItem(a.item.id).name.localeCompare(getItem(b.item.id).name, 'ru'));
  }

  private pickerBlueprints(accepts: (item: Item) => boolean, target: CraftTarget) {
    const state = this.playerStore.state;
    const blueprints = ROTATION_BLUEPRINTS().filter((bp) => {
      if (bp.kind === 'character' || !isUnlocked(state, bp.id)) return false;
      return 'variants' in bp ? bp.variants.some((v) => accepts(getItem(v.itemId))) : accepts(getItem(bp.itemId));
    });
    return {
      blueprints,
      craft: this.previewBack ? undefined : (bp: Blueprint) => { void this.craftFromPicker(bp, target); },
    };
  }

  private async craftFromPicker(bp: Blueprint, target: CraftTarget) {
    const state = this.playerStore.state;
    if (practiceModuleActive(state, 'blueprints') && practiceBlueprintId(state) === bp.id) {
      if (!await practiceRequest(this, 'onboardingChooseBlueprint', bp.id) || !this.scene.isActive()) return;
    }
    this.setCraftTarget(target);
    this.go(SCENE.craft, { blueprintId: bp.id, pickerCharUid: target.charUid } satisfies CraftSceneData);
  }

  /** Открыть «Чертежи» на нужной вкладке. */
  private toBlueprints(tab: BlueprintKind) {
    this.setCraftTarget(null);
    this.registry.set('blueprints.tab', tab);
    this.registry.set('blueprints.page', 0);
    this.go(SCENE.blueprints);
  }

  // ───────────── правая колонка ─────────────

  private detailHeader(title: string, reset = false, info?: string) {
    const w = this.right.innerW;
    this.details.add(panelHeading(this, 0, 13, title, { surface: this.contentSurface, width: w - (reset ? 43 : 0), info }));
    this.details.add(dottedLine(this, 0, 37, w, this.screenPalette.divider));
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
      this.renderPresets(c, 46, w);
      const area = new ScrollArea(this, 0, 156, w - 12, h - 156, false, this.contentSurface);
      this.details.add(area);
      this.fillPresetInfo(area, c, sel.slot);
      return;
    }
    if (sel) {
      this.detailHeader(sel.kind === 'slot' ? slotLabel(gear.bp, sel.ref)
        : sel.kind === 'bag' ? `Ячейка ${sel.cell + 1}` : `Расходники · ячейка ${sel.cell + 1}`, true);
      const item = this.selItem(c, gear);
      if (item) return this.renderItemInfo(c, gear, sel, item, 0, w, h);
      if (sel.kind === 'consumable') {
        this.details.add(text(this, 0, 57, 'Пустая ячейка', { size: 15, color: this.screenPalette.inkQuiet }));
        this.details.add(new Button(this, w / 2, h - 21, 'Выбрать расходник', {
          width: w, height: 42, size: 16, onClick: () => this.openConsumablePicker(c, sel.cell),
        }).setEnabled(!inRun(this.playerStore.state, c.uid)));
      } else {
        this.details.add(text(this, 0, 57, 'Пустая ячейка', { size: 15, color: this.screenPalette.inkQuiet }));
        const run = inRun(this.playerStore.state, c.uid);
        const picker = new Button(this, w / 2, h - 21, run ? 'Сменить из рюкзака' : 'Выбрать предмет', {
          width: w, height: 42, size: 16,
          onClick: () => run ? openRucksack(this, c.uid, { playerStore: this.playerStore })
            : sel.kind === 'bag' ? this.openBagPicker(c, sel.cell) : this.openSlotPicker(c, gear, sel.ref),
        });
        this.details.add(picker);
        this.practiceSurfaces.set('picker', picker.hit);
      }
      return;
    }
    this.detailHeader('Характеристики', false,
      'Перед точкой указано число целых кубов. В скобках рядом с ним показан бонус чертежа, если он есть. После точки указано текущее значение характеристики.');
    const activate = activeCharacter(this.playerStore.state)?.uid !== c.uid;
    const area = new ScrollArea(this, 0, 48, w - 12, h - (activate ? 145 : 99), false, this.contentSurface);
    this.details.add(area);
    fillCharacterInfo(this, area, c, gear, this.contentSurface);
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
    const item = gear.itemAt('rucksack');
    const cells = bagSlots(c);
    const used = cells.filter(Boolean).length;
    const arena = inRun(this.playerStore.state, c.uid);
    if (!item) {
      this.details.add(text(this, 0, 57, 'Пустая ячейка', { size: 15, color: this.screenPalette.inkQuiet }));
      this.details.add(new Button(this, w / 2, h - 21, 'Выбрать рюкзак', {
        width: w, height: 40, onClick: () => this.openSlotPicker(c, gear, 'rucksack'),
      }).setEnabled(!arena));
      return;
    }
    this.details.add(rucksackDetails(this, w, item, used, cells.length, this.contentSurface));
    const buttons: Button[] = [];
    const addButton = (label: string, onClick: () => void, variant: 'brown' | 'beige' = 'beige') => {
      const b = new Button(this, w / 2, 0, label, { width: w, height: 40, size: 16, variant, onClick });
      buttons.push(b);
      return b;
    };
    addButton(this.bagOpen ? 'Закрыть' : 'Открыть', () => this.setBagOpen(!this.bagOpen), 'brown');
    const empty = addButton('Всё в инвентарь', () => this.playerStore.act('takeAllFromBag', c.uid)).setEnabled(used > 0 && !arena);
    if (arena) attachTooltip(empty.hit, () => ({ title: 'Всё в инвентарь', note: 'Доступно после серии арены.' }));
    if (!arena) {
      const target = { kind: 'rucksack', charUid: c.uid } as const;
      const kit = kitUpgradeInfo(this.playerStore.state, target, 'bag');
      if (kit) buttons.push(kitUpgradeButton(this, w / 2, 0, w, kit, () => this.playerStore.act('upgradeRucksack', target)));
      addButton('Заменить рюкзак', () => this.openSlotPicker(c, gear, 'rucksack'));
      const remove = addButton('Снять рюкзак', () => this.playerStore.act('unequip', c.uid, 'rucksack'));
      attachTooltip(remove.hit, () => ({ title: 'Снять рюкзак', note: 'Рюкзак и его содержимое вернутся в инвентарь.' }));
    }
    buttons.forEach((b, i) => this.details.add(b.setY(h - 21 - (buttons.length - i - 1) * 46)));
  }

  /** Предмет из ячейки: карточка как в инвентаре и действия под ней. */
  private renderItemInfo(c: CharacterState, gear: Gear, sel: Sel, item: Item, x0: number, w: number, h: number) {
    const state = this.playerStore.state;
    const run = inRun(state, c.uid);
    const equipSlot = sel.kind === 'slot' && sel.ref !== 'rucksack' ? sel.ref : null;
    const target: UpgradeTarget | null = item.kind !== 'weapon' ? null
      : equipSlot !== null ? { kind: 'equip', charUid: c.uid, slot: equipSlot }
        : sel.kind === 'bag' ? { kind: 'bag', charUid: c.uid, cell: sel.cell } : null;
    const up = target ? upgradeInfo(state, target) : null;
    const cell = target ? cellInfo(state, target) : null;
    const extraRows: Array<{ label: string; value: string; color?: string }> = [];
    if (item.kind === 'weapon' && item.ability.damage > 0) extraRows.push({ label: 'У этого бойца', value: fmt1(slotDamage(item, gear.stats).damage), color: this.screenPalette.lose });
    const artifact = item.kind === 'artifact' && equipSlot !== null ? item.artifact : undefined;
    const artifactSettings = artifact && equipSlot !== null ? artifactSettingsOf(c, equipSlot) : undefined;
    const gap = requirementGap(item, gear.stats) > 0 ? this.gapText(item, gear.stats) : '';
    const count = sel.kind === 'bag' ? bagSlots(c)[sel.cell]?.count : sel.kind === 'consumable' ? c.consumables[sel.cell]?.count : undefined;
    const compareGems = !this.previewBack && !!state.onboarding?.hintsEnabled &&
      characterPracticeModule(state, this.requestedPractice) === 'assembly' && practiceFighter(state)?.uid === c.uid && practiceLoadoutReady(state);
    const gems = target && cell ? {
      locked: state.arenaRun?.charUid === c.uid,
      onCell: (k: number) => {
        const modal = openGemPicker(this, target, k, this.playerStore);
        if (compareGems && modal) this.watchPracticeModal(c, modal, 'gem');
      },
      onAddCell: cell.cells < cell.max ? () => {
        const modal = openUpgradeDialog(this, JEWELER_ID, cell.ok, () => this.playerStore.act('addGemCell', target));
        if (compareGems) this.watchPracticeModal(c, modal, 'socket');
      } : undefined,
    } : undefined;
    const upgrade = up && !up.reason && !run ? up : null;
    const kitTarget = sel.kind === 'consumable' ? { kind: 'consumable', charUid: c.uid, cell: sel.cell } as const : null;
    const kit = kitTarget && !run ? kitUpgradeInfo(state, kitTarget, 'potion') : null;
    const reserve = (1 + Number(!!upgrade || !!artifact || !!kit)) * 46 + 6;
    const area = new ScrollArea(this, x0, 48, w - 12, h - reserve - 48, false, this.contentSurface);
    this.details.add(area);
    fillItemInfo(this, area, item, { surface: this.contentSurface, count, artifactSettings, gems, extraRows, note: gap ? { text: gap, color: this.screenPalette.lose } : undefined });
    this.practiceSurfaces.set('itemInfo', { getBounds: () => area.viewportBounds() });
    const bw = (w - 8) / 2;
    const yb = h - 20;
    if (kit && kitTarget) this.details.add(kitUpgradeButton(this, x0 + w / 2, yb - 46, w, kit, () =>
      this.playerStore.act('upgradePotion', kitTarget)));
    if (artifact && equipSlot !== null) {
      const locked = run && this.playerStore.state.arenaRun?.inBattle;
      this.details.add(new Button(this, x0 + w / 2, yb - 46, 'Настроить триггер', {
        width: w, height: 40, size: 16,
        onClick: () => openArtifactTrigger(this, c, equipSlot, item.name,
          settings => this.playerStore.act('setArtifactSettings', c.uid, equipSlot, settings)),
      }).setEnabled(!locked));
    }
    if (sel.kind === 'consumable') {
      const heal = potionEffect(c, sel.cell);
      const canDrink = canDrinkPotion(state, c.uid);
      if (run) this.details.add(new Button(this, x0 + w / 2, yb, heal > 0 ? `Выпить · +${heal} куб.` : 'Выпить', {
        width: w, height: 40, size: 16,
        onClick: () => this.playerStore.act('drinkPotionAt', c.uid, sel.cell),
      }).setEnabled(heal > 0 && canDrink));
      if (!run) this.details.add([
        new Button(this, x0 + bw / 2, yb, 'Заменить', { variant: 'beige', width: bw, height: 40, size: 16, onClick: () => this.openConsumablePicker(c, sel.cell) }),
        new Button(this, x0 + w - bw / 2, yb, 'Вынуть', { variant: 'beige', width: bw, height: 40, size: 16, onClick: () => this.playerStore.act('takeConsumable', c.uid, sel.cell) }),
      ]);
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
    if (upgrade && target) this.details.add(weaponUpgradeButton(this, x0 + w / 2, yb - 46, w, upgrade, () =>
      this.playerStore.act('upgradeWeapon', target)));
    const replace = () => (sel.kind === 'slot' ? this.openSlotPicker(c, gear, sel.ref) : sel.kind === 'bag' ? this.openBagPicker(c, sel.cell) : undefined);
    const remove = () => {
      if (sel.kind === 'bag' && !this.previewBack && state.onboarding?.hintsEnabled &&
        practiceModuleActive(state, 'inventory') && practiceFighter(state)?.uid === c.uid && practiceTrophyId(state) === item.id) {
        void practiceRequest(this, 'takeFromBag', c.uid, sel.cell);
        return;
      }
      this.sel = null;
      if (sel.kind === 'slot') this.playerStore.act('unequip', c.uid, sel.ref);
      else if (sel.kind === 'bag') this.playerStore.act('takeFromBag', c.uid, sel.cell);
    };
    const picker = new Button(this, x0 + bw / 2, yb, 'Заменить', { variant: 'beige', width: bw, height: 40, size: 16, onClick: replace });
    const clear = new Button(this, x0 + w - bw / 2, yb, sel.kind === 'bag' ? 'Вынуть' : 'Снять', { variant: 'beige', width: bw, height: 40, size: 16, onClick: remove });
    this.details.add([picker, clear]);
    this.practiceSurfaces.set('picker', picker.hit);
    this.practiceSurfaces.set('remove', clear.hit);
  }


  /** Что лежит в пресете: руки, артефакты, рюкзак и его ячейки. */
  private fillPresetInfo(area: ScrollArea, c: CharacterState, slot: number) {
    const p = presetsOf(c)[slot];
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const w = area.w;
    const ct = area.content;
    let y = 0;
    ct.add(text(this, 0, y, `ПРЕСЕТ ${slot + 1}`, { surface: this.contentSurface, kind: 'display', size: 20 }));
    y += 30;
    if (!p) {
      y += area.addLines(0, y, 'Пусто. Нажми «Сохранить в пресет» — запомнится всё, что надето сейчас, и содержимое рюкзака.', { size: 13, color: this.screenPalette.inkQuiet, wrap: w });
      area.layout(y);
      return;
    }
    const line = (label: string, id: string | null, count?: number) => {
      const r = this.add.container(0, y);
      r.add(text(this, 0, 9, label.toUpperCase(), { size: 11, color: this.screenPalette.inkQuiet }).setOrigin(0, 0.5));
      if (id && hasItem(id)) {
        const it = getItem(id);
        const icon = createItemIcon(this, it, 24) as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
        icon.setPosition(96, 9);
        r.add(icon);
        r.add(text(this, 114, 9, `${it.name}${count && count > 1 ? ` ×${count}` : ''}`, { surface: this.contentSurface, size: 13, wrap: w - 114 }).setOrigin(0, 0.5));
      } else {
        r.add(text(this, 114, 9, '—', { size: 13, color: this.screenPalette.inkQuiet }).setOrigin(0, 0.5));
      }
      ct.add(r);
      y += Math.max(28, r.getBounds().height + 6);
    };
    bp.slots.forEach((sl, i) => line(sl.type === 'Hand' ? (sl.isLeftHand ? 'Л. рука' : 'П. рука') : slotLabel(bp, i).replace('Артефакт', 'Арт.'), p.equipment[i] ?? null));
    const bag = p.bag.map((b, k) => [b, k] as const).filter(([b]) => b);
    if (bag.length) {
      y += 4;
      ct.add(dottedLine(this, 0, y, w, this.screenPalette.divider));
      y += 8;
      ct.add(text(this, 0, y, 'В РЮКЗАКЕ', { size: 12, color: this.screenPalette.inkQuiet, letterSpacing: 1 }));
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
    if (ref === 'rucksack') return 'Сюда складываются трофеи и запасное снаряжение.';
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
      message.setText(`Разобрать «${current.name}»?\n${cubeList(characterRefundCubes(current)) || 'После округления кубов нет.'}\nСнаряжение и содержимое рюкзака перейдут в инвентарь.`);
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

