import { ArrowButton } from '../ui/ArrowButton';
import { selectTextTab, textControl, textTab } from '../ui/TextControl';
import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { SCENE } from './keys';
import { isUnlocked } from '../core/craft';
import { browserStorage } from '../core/save';
import { BLUEPRINT_KIND_LABEL, ROTATION_BLUEPRINTS, blueprintCost, getItem, itemModel } from '../data/catalog';
import { GORILLA_BLOCKS } from '../data/gorilla';
import type { BlockGeometry, Blueprint, BlueprintKind, Vec3 } from '../data/types';
import { artifactUpgradeText, STAT_LABEL } from '../data/labels';
import { weaponLevelName } from '../data/weaponLooks';
import { store } from '../game/store';
import { Button } from '../ui/Button';
import { ELEPHANT_BLOCKS } from '../ui/elephantModel';
import { adjacentPart, decodeModelDraft, isModelSlot, rotateModelPart, type ModelAxis, type ModelSlot } from '../ui/modelDraft';
import { ModelSlotEditor } from '../ui/ModelSlotEditor';
import { Card, dottedLine } from '../ui/Panel';
import { text } from '../ui/text';
import { isTyping } from '../ui/TextField';
import { SCREEN_CONTENT_BOTTOM, STAT_COLOR } from '../ui/theme';
import { VoxelView } from '../ui/VoxelView';

const LEVELS = [1, 2, 3];
const DRAFT_PREFIX = 'ctg-model-draft:';
const CUSTOM_DRAFT = { key: 'custom', name: 'Своя модель', blocks: [] };
const GORILLA_DRAFT = { key: 'gorilla', name: 'Черновик гориллы', blocks: GORILLA_BLOCKS, yaw: 270 };
const ELEPHANT_DRAFT = { key: 'elephant', name: 'Слон', blocks: ELEPHANT_BLOCKS, yaw: 270 };
const TOOL_LABEL = { select: 'Выбрать деталь', cube: 'Куб', triangle: 'Сегмент' };
const PANEL_Y = 150;
const PANEL_H = SCREEN_CONTENT_BOTTOM - PANEL_Y;
type ModelTool = keyof typeof TOOL_LABEL;

interface ModelDraft {
  key: string;
  name: string;
  blocks: BlockGeometry[];
  slots: ModelSlot[];
  undo: BlockGeometry[][];
  standalone: boolean;
  saved?: boolean;
}

/** Собранный боец игрока по этому чертежу — его кубы показывают настоящую раскраску по характеристикам. */
const ownerOf = (bp: Blueprint) => (bp.kind === 'character' ? store.state.characters.find((c) => c.blueprintId === bp.id) : undefined);

/**
 * Просмотр чертежей и сборка локальных черновиков.
 */
export class ModelsScene extends BaseScene {
  private current!: Blueprint;
  private view?: VoxelView;
  private viewCard!: Card;
  private info!: Phaser.GameObjects.Text;
  private hoverInfo!: Phaser.GameObjects.Text;
  private yawText!: Phaser.GameObjects.Text;
  private rows = new Map<string, Phaser.GameObjects.Text>();
  private list!: Card;
  private listRows!: Phaser.GameObjects.Container;
  private kindChips = new Map<BlueprintKind, Phaser.GameObjects.Text>();
  /** false — бесцветный чертёж; true — цвета предмета или кубы собранного бойца. */
  private statColors = true;
  private level = 1;
  private variant = 0;
  private blocks: BlockGeometry[] = [];
  private chips!: Phaser.GameObjects.Container;
  private slotsVisible = true;
  private colorBtn!: Button;
  private slotBtn!: Button;
  private inspectPane!: Phaser.GameObjects.Container;
  private editorPane!: Phaser.GameObjects.Container;
  private editBtn!: Button;
  private slotEditor!: ModelSlotEditor;
  private slotEditBtn!: Button;
  private editingSlots = false;
  private draftTitle!: Phaser.GameObjects.Text;
  private editHint!: Phaser.GameObjects.Text;
  private partInfo!: Phaser.GameObjects.Text;
  private startPart!: Button;
  private undoBtn!: Button;
  private deleteBtn!: Button;
  private exportBtn!: Button;
  private toolButtons = new Map<ModelTool, Button>();
  private rotationButtons: Button[] = [];
  private drafts = new Map<string, ModelDraft>();
  private draft?: ModelDraft;
  private storage = browserStorage();
  private tool: ModelTool = 'select';
  private selected?: number;

  constructor() {
    super(SCENE.models);
  }

  create() {
    this.setupScreen({ title: 'Модели', subtitle: 'Перетащи модель или нажми ← → / Q E, чтобы повернуть её' });
    this.rows.clear();
    this.view = undefined;
    this.draft = undefined;
    this.editingSlots = false;

    // тип чертежа (2 ряда по 3) и список чертежей этого типа
    this.list = new Card(this, 40, PANEL_Y, 300, PANEL_H, { title: 'Чертежи', transparent: true });
    this.kindChips.clear();
    const kinds = (Object.keys(BLUEPRINT_KIND_LABEL) as BlueprintKind[]).filter((kind) => ROTATION_BLUEPRINTS().some((b) => b.kind === kind));
    kinds.forEach((kind, i) => {
      const perRow = kinds.length <= 4 ? kinds.length : 3;
      const t = textTab(this, (i % perRow) * (this.list.innerW / perRow), Math.floor(i / perRow) * 24,
        BLUEPRINT_KIND_LABEL[kind], 15, () => this.showKind(kind), this.contentSurface);
      this.list.content.add(t);
      this.kindChips.set(kind, t);
    });
    this.listRows = this.add.container(0, 60);
    this.list.content.add(this.listRows);
    this.list.content.add([GORILLA_DRAFT, ELEPHANT_DRAFT, CUSTOM_DRAFT].map((seed, index, drafts) =>
      new Button(this, this.list.innerW / 2, this.list.innerH - 22 - (drafts.length - index - 1) * 48, seed.name, {
        variant: 'beige', width: this.list.innerW, height: 40, onClick: () => this.openDraft(seed),
      }),
    ));

    // сама модель
    this.viewCard = new Card(this, 360, PANEL_Y, 560, PANEL_H, { transparent: true });
    const arrowY = this.viewCard.innerH - 22;
    const left = new ArrowButton(this, this.viewCard.innerW / 2 - 70, arrowY, -1, () => this.rotate(-1));
    const right = new ArrowButton(this, this.viewCard.innerW / 2 + 70, arrowY, 1, () => this.rotate(1));
    this.yawText = text(this, this.viewCard.innerW / 2, arrowY, '0°', { kind: 'mono', size: 14, color: this.screenPalette.inkQuiet }).setOrigin(0.5);
    this.chips = this.add.container(0, 0);
    this.startPart = new Button(this, this.viewCard.innerW / 2, (this.viewCard.innerH - 50) / 2 + 10, '', {
      width: 220, height: 46, onClick: () => this.placeFirstPart(),
    });
    this.viewCard.content.add([left, right, this.yawText, this.chips, this.startPart]);

    // информация и переключатели
    const side = new Card(this, 940, PANEL_Y, 300, PANEL_H, { title: 'Модель', transparent: true });
    this.inspectPane = this.add.container(0, 0);
    side.content.add(this.inspectPane);
    this.info = text(this, 0, 0, '', { surface: this.contentSurface, size: 15, wrap: side.innerW });
    this.info.setLineSpacing(4);
    this.inspectPane.add(this.info);
    this.colorBtn = new Button(this, side.innerW / 2, 222, '', { variant: 'beige', width: side.innerW, height: 44, size: 18, onClick: () => this.toggleColors() });
    this.slotBtn = new Button(this, side.innerW / 2, 274, '', { variant: 'beige', width: side.innerW, height: 44, size: 18, onClick: () => this.toggleSlots() });
    this.inspectPane.add([this.colorBtn, this.slotBtn, dottedLine(this, 0, 308, side.innerW, this.screenPalette.divider)]);
    this.hoverInfo = text(this, 0, 320, '', { kind: 'mono', size: 12, color: this.screenPalette.inkQuiet, wrap: side.innerW });
    this.hoverInfo.setLineSpacing(3);
    this.inspectPane.add(this.hoverInfo);
    this.createEditor(side);
    this.slotEditor = new ModelSlotEditor(this, {
      width: side.innerW, surface: this.contentSurface,
      onChange: (slots) => {
        if (!this.draft) return false;
        this.draft.slots = slots;
        return this.saveDraft(this.draft);
      },
      onPreview: () => this.show(this.yaw()),
      onExport: () => this.exportDraft(),
    });
    const half = (side.innerW - 8) / 2;
    this.editBtn = new Button(this, half / 2, side.innerH - 22, '', {
      width: half, height: 40, onClick: () => {
        if (this.draft) {
          this.draft = undefined;
          this.editingSlots = false;
          this.show(this.yaw());
        } else this.openDraft();
      },
    });
    this.slotEditBtn = new Button(this, side.innerW - half / 2, side.innerH - 22, 'Крепления', {
      variant: 'beige', width: half, height: 40, onClick: () => this.toggleSlotEditor(),
    });
    side.content.add([this.slotEditor, this.editBtn, this.slotEditBtn]);

    this.input.keyboard?.on('keydown-LEFT', () => this.rotate(-1));
    this.input.keyboard?.on('keydown-Q', () => this.rotate(-1));
    this.input.keyboard?.on('keydown-RIGHT', () => this.rotate(1));
    this.input.keyboard?.on('keydown-E', () => this.rotate(1));

    this.showKind(kinds[0]);
  }

  private showKind(kind: BlueprintKind) {
    for (const [k, t] of this.kindChips) selectTextTab(t, k === kind, this.contentSurface);
    this.listRows.removeAll(true);
    this.rows.clear();
    const items = ROTATION_BLUEPRINTS().filter((b) => b.kind === kind && (b.kind !== 'weapon' || !b.craftLevel));
    items.forEach((bp, i) => {
      const y = i * 24;
      const row = textControl(this, 0, y, bp.name, { surface: this.contentSurface, size: 15, wrap: this.list.innerW - 30, onClick: () => this.select(bp) });
      row.on('pointerover', () => row !== this.rows.get(this.current?.id) && row.setColor(this.screenPalette.inkQuiet));
      row.on('pointerout', () => row !== this.rows.get(this.current?.id) && row.setColor(this.screenPalette.ink));
      this.listRows.add(row);
      const locked = !isUnlocked(store.state, bp.id);
      this.listRows.add(text(this, this.list.innerW, y + 1, locked ? `закрыт · ${blueprintCost(bp)}` : String(blueprintCost(bp)), { kind: 'mono', size: 12, color: this.screenPalette.inkQuiet }).setOrigin(1, 0));
      this.rows.set(bp.id, row);
    });
    this.select(items[0]);
  }

  private select(bp: Blueprint) {
    for (const r of this.rows.values()) r.setColor(this.screenPalette.ink).setFontStyle('');
    this.current = bp;
    this.rows.get(bp.id)?.setColor(this.screenPalette.ink).setFontStyle('bold');
    this.level = 1;
    this.variant = 0;
    this.draft = undefined;
    this.editingSlots = false;
    this.show(0);
  }

  /** Блоки модели выбранного уровня. */
  private modelBlocks(): BlockGeometry[] {
    const bp = this.current;
    return bp.kind === 'weapon' || bp.kind === 'artifact' ? itemModel(bp.itemId, this.level)?.blocks ?? bp.blocks : bp.blocks;
  }

  /** Цвет блока при включённых цветах: кубы бойца, жидкость зелья; остальное — цвета самой модели. */
  private colorOf(): ((i: number) => number | undefined) | undefined {
    const bp = this.current;
    const owner = ownerOf(bp);
    if (owner) return (i) => STAT_COLOR[owner.blockStats[i]];
    if (bp.kind !== 'potion' && bp.kind !== 'gem') return undefined;
    const item = getItem(bp.variants[this.variant].itemId);
    const tint = 'tint' in item ? parseInt(item.tint.slice(1), 16) : undefined;
    return (i) => (this.blocks[i]?.tinted ? tint : undefined);
  }

  /** Цвета есть у предметов и у персонажа с собранным бойцом; иначе модель бесцветная. */
  private colored() {
    return this.statColors && (this.current.kind !== 'character' || !!ownerOf(this.current));
  }

  private show(yaw: number) {
    const bp = this.current;
    const isChar = bp.kind === 'character';
    this.view?.destroy();
    this.view = undefined;
    this.blocks = this.draft?.blocks ?? this.modelBlocks();
    this.inspectPane.setVisible(!this.draft);
    this.editorPane.setVisible(!!this.draft && !this.editingSlots);
    this.slotEditor.setVisible(this.editingSlots);
    this.editBtn.setCaption(this.draft ? 'К просмотру' : 'Редактировать');
    this.slotEditBtn.setCaption(this.editingSlots ? 'К деталям' : 'Крепления')
      .setEnabled(isChar || !!this.draft?.standalone);
    this.yawText.setText(`${yaw}°`);
    this.startPart.setVisible(!!this.draft && !this.editingSlots && !this.blocks.length);
    this.drawChips();
    if (this.draft && !this.editingSlots) this.refreshEditor();
    if (!this.blocks.length) return;

    const colored = !!this.draft || this.colored();
    const shape = this.tool === 'select' ? undefined : this.tool;
    const equipment = this.editingSlots ? this.slotEditor.preview : undefined;
    const view = new VoxelView(this, this.viewCard.innerW / 2, (this.viewCard.innerH - 50) / 2 + 10, {
      blocks: this.blocks,
      width: this.viewCard.innerW - 20,
      height: this.viewCard.innerH - 90,
      slots: equipment?.slots ?? (!this.draft && isChar ? bp.slots : undefined),
      equipped: equipment?.equipped,
      selectedSlot: equipment?.selectedSlot,
      reserve: equipment ? 0 : undefined,
      showFront: this.editingSlots,
      colorOf: !this.draft && colored ? this.colorOf() : undefined,
      neutral: !colored,
      interactive: true,
      maxBlockPx: this.draft ? 60 : 46,
      yaw,
      outlineOf: this.draft && !this.editingSlots ? (i) => i === this.selected ? 0x1675ae : undefined : undefined,
      faceHoverColor: this.draft && !this.editingSlots && shape
        ? (i, normal) => adjacentPart(this.blocks, i, normal, shape) ? 0x25803b : 0xbc4738
        : undefined,
    });
    this.view = view;
    view.setSlotsVisible(this.editingSlots || this.slotsVisible);
    view.on('rotationend', () => this.yawText.setText(`${this.yaw()}°`));
    this.viewCard.content.addAt(view, 0);
    if (this.draft) {
      if (!this.editingSlots) view.on('blockclick', (i: number, normal: Vec3) => this.editPart(i, normal));
      return;
    }

    view.on('blockover', (i: number) => this.showBlock(i));
    view.on('blockout', () => this.hoverInfo.setText('Наведи на блок —\nздесь его данные.'));
    this.hoverInfo.setText('Наведи на блок —\nздесь его данные.');

    const cubes = this.blocks.filter((b) => b.shape === 'cube').length;
    const lines = [
      bp.kind === 'weapon' ? weaponLevelName(bp.name, this.level) : bp.name,
      `Тип: ${BLUEPRINT_KIND_LABEL[bp.kind].toLowerCase()}`,
      `Чертёж: ${isUnlocked(store.state, bp.id) ? 'открыт' : 'закрыт'}`,
      `Деталей: ${this.blocks.length} (кубов ${cubes}, сегментов ${this.blocks.length - cubes})`,
      `Сборка: ${blueprintCost(bp)} куб.`,
    ];
    if (bp.kind === 'weapon') lines.push(`По уровням: ${LEVELS.map((l) => itemModel(bp.itemId, l)?.blocks.length ?? bp.blocks.length).join(' / ')}`);
    if (bp.kind === 'artifact') {
      const item = getItem(bp.itemId);
      if (item.kind === 'artifact' && item.artifact) lines.push(artifactUpgradeText(item.artifact, this.level));
    }
    if (isChar) {
      lines.push(`Категория: ${bp.category}`);
      lines.push(`Слоты рук: ${bp.slots.filter((s) => s.type === 'Hand').length}`);
    }
    this.info.setText(lines.join('\n'));
    this.colorBtn.setCaption(this.colorCaption()).setEnabled(!isChar || !!ownerOf(bp));
    this.slotBtn.setCaption(this.slotsVisible ? 'Слоты: показаны' : 'Слоты: скрыты').setEnabled(isChar);
  }

  /** Переключатель уровней снаряжения или вариантов предмета. */
  private drawChips() {
    const bp = this.current;
    this.chips.removeAll(true);
    if (this.draft?.standalone) return;
    const leveled = bp.kind === 'weapon' || bp.kind === 'artifact';
    const labels = leveled ? LEVELS.map((l) => `УР. ${l}`) : bp.kind === 'potion' || bp.kind === 'gem' ? bp.variants.map((v) => v.label.toUpperCase()) : [];
    if (labels.length < 2) return;
    const active = leveled ? this.level - 1 : this.variant;
    const made = labels.map((label, i) => {
      const chip = textTab(this, 0, 0, label, 15, () => {
        if (leveled) this.level = i + 1;
        else this.variant = i;
        if (this.draft) this.openDraft();
        else this.show(this.yaw());
      }, this.contentSurface);
      selectTextTab(chip, i === active, this.contentSurface);
      return chip;
    });
    const gap = 18;
    const total = made.reduce((sum, chip) => sum + chip.width, 0) + gap * (made.length - 1);
    let x = (this.viewCard.innerW - total) / 2;
    for (const chip of made) {
      chip.setX(x);
      x += chip.width + gap;
    }
    this.chips.add(made);
    this.viewCard.content.bringToTop(this.chips);
  }

  private showBlock(i: number) {
    const block = this.blocks[i];
    const lines = [`БЛОК #${i}`, `форма  ${TOOL_LABEL[block.shape].toLowerCase()}`, `поз    ${block.pos.join(', ')}`, `пов    ${block.rot.join(', ')}`];
    const owner = ownerOf(this.current);
    if (owner && this.colored()) lines.push(`характеристика  ${STAT_LABEL[owner.blockStats[i]]}`);
    this.hoverInfo.setText(lines.join('\n'));
  }

  private createEditor(card: Card) {
    const pane = this.add.container(0, 0);
    this.editorPane = pane;
    card.content.add(pane);
    const w = card.innerW;
    const half = (w - 8) / 2;
    const button = (x: number, y: number, width: number, label: string, onClick: () => void) => {
      const b = new Button(this, x, y, label, { width, height: 36, variant: 'beige', onClick });
      pane.add(b);
      return b;
    };
    this.draftTitle = text(this, 0, 0, '', { surface: this.contentSurface, size: 15, weight: 700, wrap: w });
    this.editHint = text(this, 0, 133, '', { size: 12, color: this.screenPalette.inkQuiet, wrap: w });
    this.partInfo = text(this, 0, 187, '', { surface: this.contentSurface, kind: 'mono', size: 12, wrap: w });
    pane.add([this.draftTitle, this.editHint, dottedLine(this, 0, 176, w, this.screenPalette.divider), this.partInfo]);

    this.toolButtons.clear();
    this.toolButtons.set('select', button(w / 2, 66, w, TOOL_LABEL.select, () => this.setTool('select')));
    this.toolButtons.set('cube', button(half / 2, 108, half, TOOL_LABEL.cube, () => this.setTool('cube')));
    this.toolButtons.set('triangle', button(w - half / 2, 108, half, TOOL_LABEL.triangle, () => this.setTool('triangle')));
    const axisW = (w - 16) / 3;
    this.rotationButtons = ([0, 1, 2] as const).map((axis) => button(
      axisW / 2 + axis * (axisW + 8), 251, axisW, `${'XYZ'[axis]} +90°`, () => this.rotatePart(axis),
    ));
    this.deleteBtn = button(w / 2, 293, w, 'Удалить деталь', () => this.deletePart());
    this.undoBtn = button(half / 2, 335, half, 'Отменить', () => this.undoEdit());
    this.exportBtn = button(w - half / 2, 335, half, 'Скачать JSON', () => this.exportDraft());
  }

  private openDraft(seed?: { key: string; name: string; blocks: BlockGeometry[]; yaw?: number }) {
    const { id, name, kind } = this.current;
    const key = seed?.key ?? `${id}:${this.level}:${this.variant}`;
    const yaw = seed && this.draft?.key !== key ? seed.yaw ?? 0 : this.yaw();
    let draft = this.drafts.get(key);
    if (!draft) {
      const draftName = seed?.name ?? (kind === 'weapon' ? weaponLevelName(name, this.level) : name);
      const colorOf = seed ? undefined : this.colorOf();
      const saved = this.loadDraft(key);
      const blocks = saved?.blocks ?? (seed?.blocks ?? this.modelBlocks()).map((block, i) => {
        const color = colorOf?.(i);
        return color === undefined ? { ...block } : { ...block, color: `#${color.toString(16).padStart(6, '0')}` };
      });
      const slots = saved?.slots ?? (!seed && this.current.kind === 'character'
        ? this.current.slots.filter(isModelSlot).map((slot) => ({ ...slot, pos: [...slot.pos] as Vec3 }))
        : []);
      draft = { key, name: draftName, blocks, slots, undo: [], standalone: !!seed };
      this.drafts.set(key, draft);
    }
    this.draft = draft;
    this.editingSlots = false;
    this.tool = seed === CUSTOM_DRAFT ? 'cube' : 'select';
    this.selected = undefined;
    this.show(yaw);
  }

  private loadDraft(key: string) {
    try {
      const raw = this.storage?.getItem(DRAFT_PREFIX + key);
      if (raw) return decodeModelDraft(raw);
    } catch {
      // Повреждённый или недоступный черновик открывается с исходной геометрией.
    }
  }

  private toggleSlotEditor() {
    if (!this.draft) this.openDraft();
    if (!this.draft) return;
    this.editingSlots = !this.editingSlots;
    if (this.editingSlots) this.slotEditor.setSlots(this.draft.slots, !!this.draft.blocks.length);
    this.show(this.yaw());
  }

  private setTool(tool: ModelTool) {
    this.tool = tool;
    this.show(this.yaw());
  }

  private refreshEditor() {
    const draft = this.draft!;
    const shape = this.tool === 'select' ? 'cube' : this.tool;
    const selected = this.selected === undefined ? undefined : draft.blocks[this.selected];
    this.draftTitle.setText(`${draft.name}\nДеталей: ${draft.blocks.length}`);
    this.partInfo.setText(selected
      ? `${TOOL_LABEL[selected.shape]} · ${selected.pos.join(', ')}\nПоворот: ${selected.rot.map((n) => Math.round(n)).join('°, ')}°`
      : 'Деталь не выбрана');
    this.editHint.setText(!draft.blocks.length ? 'Поставь первую деталь в центре.'
      : this.tool === 'select' ? 'Нажми на деталь, чтобы выбрать её.' : 'Нажми на грань, чтобы добавить деталь.');
    this.startPart.setCaption(`Первый ${TOOL_LABEL[shape].toLowerCase()}`);
    for (const [tool, button] of this.toolButtons) button.setVariant(tool === this.tool ? 'wood' : 'beige');
    this.rotationButtons.forEach((b) => b.setEnabled(!!selected));
    this.deleteBtn.setEnabled(!!selected);
    this.undoBtn.setEnabled(draft.undo.length > 0);
    this.exportBtn.setEnabled(draft.blocks.length > 0);
    if (draft.saved === false) this.editHint.setText('Браузер не сохранил черновик. Можно скачать JSON.');
  }

  private placeFirstPart() {
    if (!this.draft || this.draft.blocks.length) return;
    const shape = this.tool === 'select' ? 'cube' : this.tool;
    this.commitEdit([{ shape, pos: [0, 0, 0], rot: [0, 0, 0] }], 0);
  }

  private editPart(index: number, normal: Vec3) {
    if (!this.draft) return;
    if (this.tool === 'select') {
      this.selected = index;
      this.view?.redraw();
      this.refreshEditor();
      return;
    }
    const part = adjacentPart(this.blocks, index, normal, this.tool);
    if (!part) {
      this.editHint.setText('Выбери ровную грань со свободной соседней клеткой.');
      return;
    }
    this.commitEdit([...this.blocks, part], this.blocks.length);
  }

  private rotatePart(axis: ModelAxis) {
    const index = this.selected;
    if (!this.draft || index === undefined) return;
    this.commitEdit(this.blocks.map((b, i) => i === index ? rotateModelPart(b, axis) : b), index);
  }

  private deletePart() {
    if (!this.draft || this.selected === undefined) return;
    this.commitEdit(this.blocks.filter((_, i) => i !== this.selected));
  }

  private commitEdit(blocks: BlockGeometry[], selected?: number) {
    const draft = this.draft!;
    draft.undo.push(draft.blocks);
    if (draft.undo.length > 50) draft.undo.shift();
    draft.blocks = blocks;
    this.selected = selected;
    this.saveDraft(draft);
    this.show(this.yaw());
  }

  private undoEdit() {
    const draft = this.draft;
    const previous = draft?.undo.pop();
    if (!draft || !previous) return;
    draft.blocks = previous;
    this.selected = undefined;
    this.saveDraft(draft);
    this.show(this.yaw());
  }

  private saveDraft(draft: ModelDraft) {
    draft.saved = false;
    try {
      if (!this.storage) return false;
      this.storage.setItem(DRAFT_PREFIX + draft.key, JSON.stringify({ blocks: draft.blocks, slots: draft.slots }));
      draft.saved = true;
    } catch {
      // Черновик остаётся в памяти и доступен для экспорта.
    }
    return draft.saved;
  }

  private exportDraft() {
    if (!this.draft?.blocks.length) return;
    const { key, blocks, slots } = this.draft;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ blocks, slots }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${key.replaceAll(':', '-')}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private yaw() {
    return (Math.round((this.view?.currentYaw ?? Number(this.yawText.text.slice(0, -1))) / 90) * 90) % 360;
  }

  private rotate(step: number) {
    if (isTyping(this)) return;
    const yaw = (this.yaw() + step * 90 + 360) % 360;
    this.view?.rotateBy(step);
    this.yawText.setText(`${yaw}°`);
  }

  private toggleColors() {
    this.statColors = !this.statColors;
    const colored = this.colored();
    this.view?.setColorOf(colored ? this.colorOf() : undefined).setNeutral(!colored);
    this.colorBtn.setCaption(this.colorCaption());
  }

  private colorCaption() {
    const owner = ownerOf(this.current);
    if (this.current.kind === 'character' && !owner) return 'Цвета: нет бойца';
    if (!this.statColors) return 'Цвета: чертёж';
    return owner ? `Цвета: ${owner.name}` : 'Цвета: предмет';
  }

  private toggleSlots() {
    this.slotsVisible = !this.slotsVisible;
    this.view?.setSlotsVisible(this.slotsVisible);
    this.slotBtn.setCaption(this.slotsVisible ? 'Слоты: показаны' : 'Слоты: скрыты');
  }
}
