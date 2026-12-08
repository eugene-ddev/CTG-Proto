import { VariantChip } from '../ui/VariantChip';
import Phaser from 'phaser';
import { cubeCount } from '../core/state';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData, type CraftSceneData } from './keys';
import { BLUEPRINT_KIND_LABEL, COMBAT, getBlueprint, getItem, hasBlueprint } from '../data/catalog';
import { STAT_LABEL, STAT_SHORT, variantDescription } from '../data/labels';
import { STATS, type Blueprint, type BlueprintVariant, type Stat } from '../data/types';
import { buildOrder, frontier, adjacency } from '../core/build';
import { layeredStats } from '../core/layout';
import { canAutoCraft, craftFailure, craftCost, craftResult } from '../core/craft';
import { NAME_MAX, validName } from '../core/character';
import { countsAfterPaint, countsAfterRepaint, defaultCounts, nextStat, totalCount, usedCounts, type StatCounts } from '../core/stats';
import { store } from '../game/store';
import { applyCharacterEdit, cellCounts, editChanges, editCost, editDelta, editLocked, rebalanceCells, type Cells } from '../core/edit';
import type { CharacterState } from '../core/state';
import { applyTarget, targetFit, targetLabel } from '../core/craftTarget';
import { Button } from '../ui/Button';
import { CraftStage, type CraftPile } from '../ui/CraftStage';
import { createItemIcon } from '../ui/ItemIcon';
import { Modal } from '../ui/Modal';
import { Card, dottedLine, panelHitArea } from '../ui/Panel';
import { ResourceBar } from '../ui/ResourceBar';
import { StatAllocator } from '../ui/StatAllocator';
import { TextField } from '../ui/TextField';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, GAME_W, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { uiIcon } from '../ui/UiIcon';
import { GHOST_ACCENT, NEUTRAL_BLOCK, hexToNum, lighten, type BlockLook } from '../ui/VoxelView';

const VARIANT_KEY = (id: string) => `craft.variant.${id}`;
const AUTO_STEP_MS = 45;
const PANEL_W = 416;
const PANEL_X = GAME_W - PANEL_W - 32;
const PANEL_Y = 88;
const PANEL_H = 602;

interface BlockFlight {
  color: number;
  /** При перекраске старый куб виден до прилёта нового. */
  previousColor?: number;
}

/**
 * Крафт по чертежу. Сборка начинается с одного куба; доступны только блоки,
 * примыкающие к поставленным. Кубы списываются при получении предмета или создании персонажа.
 * Первая сборка — вручную, после неё у чертежа открывается «Автосборка».
 * У персонажа — панель распределения кубов по статам: поставленный куб берёт стату «кисти».
 */
export class CraftScene extends BaseScene {
  private blueprintId?: string;
  private bp?: Blueprint;
  private adj: number[][] = [];
  private placed = new Set<number>();
  private inFlight = new Map<number, BlockFlight>();
  private open = new Set<number>();
  private variant?: BlueprintVariant;
  private counts?: StatCounts;
  private assigned = new Map<number, Stat>();
  private allocator?: StatAllocator;
  private stage?: CraftStage;
  private createBtn?: Button;
  private progress!: ResourceBar;
  private costText!: Phaser.GameObjects.Text;
  private autoBtn!: Button;
  private resetBtn!: Button;
  private autoHint!: Phaser.GameObjects.Text;
  private variantText?: Phaser.GameObjects.Text;
  private chips: Array<{ v: BlueprintVariant; chip: VariantChip }> = [];
  private busy = false;
  private done = false;
  private assembledAutomatically = false;
  /** Сколько штук собрать автосборкой за раз (ручная сборка — всегда одна). */
  private qty = 1;
  private qtyText?: Phaser.GameObjects.Text;
  private qtyMinus?: Button;
  private qtyPlus?: Button;

  // ── изменение готового персонажа (editCharUid) ──
  private editCharUid?: string;
  private editChar?: CharacterState;
  /** Исходные статы кубов персонажа. */
  private orig: Stat[] = [];
  /** Разбитые кубы — не меняются. */
  private locked = new Set<number>();
  /** Текущая модель в редакторе: стата куба или null — убран. */
  private cells: Cells = [];
  private deltaText?: Phaser.GameObjects.Text;
  private confirmBtn?: Button;

  constructor() {
    super(SCENE.craft);
  }

  init(data: CraftSceneData) {
    this.blueprintId = data?.blueprintId;
    this.editCharUid = data?.editCharUid;
  }

  create() {
    this.placed = new Set();
    this.inFlight = new Map();
    this.open = new Set();
    this.assigned = new Map();
    this.chips = [];
    this.busy = false;
    this.done = false;
    this.assembledAutomatically = false;
    // количество для автосборки запоминается по чертежу — «Ещё раз» соберёт столько же
    this.qty = (this.registry.get(`craft.qty.${this.blueprintId}`) as number | undefined) ?? 1;
    this.stage = undefined;
    this.createBtn = undefined;
    this.allocator = undefined;
    this.variant = undefined;
    this.variantText = undefined;
    this.counts = undefined;
    this.editChar = undefined;
    if (this.editCharUid) return this.createEdit(this.editCharUid);
    this.bp = this.blueprintId && hasBlueprint(this.blueprintId) ? getBlueprint(this.blueprintId) : undefined;
    this.setupWorkshop(this.bp?.name ?? 'Сборка', `СБОРКА${this.bp ? this.forWhom(this.bp) : ''}`);
    if (!this.bp) return this.noBlueprint();
    this.adj = adjacency(this.bp.blocks);
    this.updateOpen();
    this.buildStage(this.bp);
    this.buildPanel(this.bp);
    this.onBrushChanged();
    this.watch(() => this.refresh());
  }

  private noBlueprint() {
    const w = 700;
    const card = new Card(this, (GAME_W - w) / 2, 185, w, 330, { title: 'Выбери чертёж', aside: 'Кубы' });
    this.bindCubes(card);
    card.content.add(text(this, card.innerW / 2, 50, 'Сборка идёт по чертежу: открой список и кликни по чертежу.', { size: 17 }).setOrigin(0.5));
    card.content.add(new Button(this, card.innerW / 2, 140, 'К чертежам', { width: 260, height: 56, onClick: () => this.go(SCENE.blueprints) }));
  }

  private isChar(): boolean {
    return this.bp?.kind === 'character';
  }

  private get view() {
    return this.stage?.view;
  }

  /** Поставлен — обычный, доступен — силуэт, остальное — еле заметный контур конечной фигуры. */
  private lookOf = (i: number): BlockLook => {
    const flight = this.inFlight.get(i);
    if (flight) return flight.previousColor === undefined ? 'ghost' : 'solid';
    if (this.editChar) return this.cells[i] && !this.locked.has(i) ? 'solid' : 'ghost';
    return this.placed.has(i) ? 'solid' : this.open.has(i) ? 'ghost' : 'faint';
  };

  private updateOpen() {
    this.open = new Set(frontier(this.bp!.blocks, this.placed, this.adj));
  }

  private setupWorkshop(title: string, kicker: string) {
    this.setupScreen({ title, kicker, back: null });
    const leave = () => {
      if (!this.children.list.some((o) => o instanceof Modal)) this.back();
    };
    new Button(this, 96, 52, 'Назад', { variant: 'beige', width: 150, height: 46, onClick: leave });
    this.input.keyboard?.on('keydown-ESC', leave);
  }

  private buildStage(bp: Blueprint) {
    const character = bp.kind === 'character';
    this.stage = new CraftStage(this, {
      blocks: bp.blocks,
      width: 468,
      height: 326,
      maxBlockPx: 77,
      yaw: character ? 180 : 0,
      showFront: character,
      faintOutline: { color: 0xe6c799, opacity: 0.25 },
      colorOf: (i) => {
        const previousColor = this.inFlight.get(i)?.previousColor;
        if (previousColor !== undefined) return previousColor;
        const stat = this.editChar ? this.cells[i] ?? this.orig[i] : this.assigned.get(i);
        return stat ? STAT_COLOR[stat] : character ? undefined : this.itemBlockColor(bp, i);
      },
      lookOf: this.lookOf,
      ghostColor: (i) => {
        const flight = this.inFlight.get(i);
        if (flight) return lighten(flight.color, 0.25);
        if (!character) return bp.blocks[i].tinted ? lighten(this.itemBlockColor(bp, i), 0.25) : GHOST_ACCENT;
        const stat = this.editChar
          ? (this.locked.has(i) ? this.orig[i] : this.allocator?.currentBrush ?? this.orig[i])
          : this.nextBrush();
        return stat ? lighten(STAT_COLOR[stat], 0.32) : GHOST_ACCENT;
      },
    }, this.stagePiles(bp), PANEL_X, (i) => this.editChar ? this.editClick(i) : this.place(i), character
      ? { label: this.editChar ? 'Убрать / вернуть' : 'Автоцвет', run: () => this.allocator?.setBrush(null) }
      : undefined);
    for (const key of ['LEFT', 'Q']) this.input.keyboard?.on(`keydown-${key}`, () => this.view?.rotateBy(-1));
    for (const key of ['RIGHT', 'E']) this.input.keyboard?.on(`keydown-${key}`, () => this.view?.rotateBy(1));
  }

  private stagePiles(bp: Blueprint): CraftPile[] {
    if (bp.kind === 'character') return STATS.map((stat) => ({
      color: STAT_COLOR[stat],
      label: STAT_LABEL[stat],
      onPick: () => this.allocator?.setBrush(this.allocator.currentBrush === stat ? null : stat),
    }));
    const piles = new Map<number, CraftPile>();
    if ('variants' in bp) {
      for (const variant of bp.variants) {
        const color = hexToNum(variant.tint);
        piles.set(color, { color, label: variant.label, onPick: () => this.chooseVariant(variant) });
      }
    }
    bp.blocks.forEach((block, i) => {
      if (block.tinted && 'variants' in bp) return;
      const color = this.itemBlockColor(bp, i);
      if (!piles.has(color)) piles.set(color, { color });
    });
    return [...piles.values()];
  }

  private itemBlockColor(bp: Blueprint, i: number) {
    const block = bp.blocks[i];
    if (block.tinted && this.variant) return hexToNum(this.variant.tint);
    return block.color ? hexToNum(block.color) : NEUTRAL_BLOCK;
  }

  private nextBrush(): Stat | null {
    return this.allocator?.currentBrush ?? (this.counts ? nextStat(this.counts, this.assigned, STATS[0]) : null);
  }

  private updatePiles() {
    const colors = new Set([...this.inFlight.values()].map(({ color }) => color));
    const stat = this.busy ? this.allocator?.currentBrush : this.nextBrush();
    if (stat) colors.add(STAT_COLOR[stat]);
    if (this.variant) colors.add(hexToNum(this.variant.tint));
    this.stage?.highlight(colors);
  }

  private rightPanel(title: string) {
    const card = new Card(this, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, { title });
    card.setDepth(10);
    card.addAt(panelHitArea(this, PANEL_W, PANEL_H), 0);
    const badge = new Button(this, PANEL_X + PANEL_W / 2, PANEL_Y + PANEL_H, 'Свернуть ▾', {
      variant: 'danger', width: 160, height: 38, size: 14,
      onClick: () => {
        const open = !card.visible;
        card.setVisible(open);
        badge.setCaption(open ? 'Свернуть ▾' : `${title} ▴`);
        this.stage?.setWidth(open ? PANEL_X : GAME_W);
      },
    }).setDepth(11);
    return card;
  }

  private buildPanel(bp: Blueprint) {
    const panel = this.rightPanel('Сборка');
    const w = panel.innerW;
    const c = panel.content;
    c.add(text(this, 0, 0, BLUEPRINT_KIND_LABEL[bp.kind].toUpperCase(), { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    this.costText = text(this, 0, 20, '', { kind: 'mono', size: 15, weight: 700 });
    c.add(this.costText);
    this.progress = new ResourceBar(this, 0, 48, w, 24, 0x9a6a3a, 'СОБРАНО');
    c.add(this.progress);

    let y = 86;
    if (bp.kind === 'character') {
      c.add(dottedLine(this, 0, y, w));
      this.counts = defaultCounts(bp);
      this.allocator = new StatAllocator(this, 0, y + 8, w, {
        total: bp.blocks.length,
        initial: this.counts,
        minOf: (s) => usedCounts(this.assigned)[s],
        onChange: (v) => {
          if (this.busy || this.done) {
            this.allocator?.setCounts(this.counts!);
            return;
          }
          this.counts = v;
          this.refresh();
          this.onBrushChanged();
        },
        onBrush: () => this.onBrushChanged(),
      });
      c.add(this.allocator);
      y += 8 + 22 + 6 * 32 + 4;
    } else if ('variants' in bp) {
      c.add(dottedLine(this, 0, y, w));
      c.add(text(this, 0, y + 10, bp.variantLabel.toUpperCase(), { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
      const saved = this.registry.get(VARIANT_KEY(bp.id)) as string | undefined;
      this.variant = bp.variants.find((v) => v.key === saved) ?? bp.variants[0];
      const cols = 3;
      const cw = (w - 16) / cols;
      bp.variants.forEach((v, i) => {
        const cx = (i % cols) * (cw + 8);
        const cy = y + 32 + Math.floor(i / cols) * 38;
        const chip = new VariantChip(this, cx, cy, cw, v.label, hexToNum(v.tint), () => this.chooseVariant(v));
        c.add(chip);
        this.chips.push({ v, chip });
      });
      y += 32 + Math.ceil(bp.variants.length / cols) * 38;
      // что делает выбранный вариант
      this.variantText = text(this, 0, y + 2, '', { size: 12, color: COLOR.ink, wrap: w });
      this.variantText.setLineSpacing(2);
      c.add(this.variantText);
      y += 88;
    }

    c.add(dottedLine(this, 0, y, w));
    // количество для автосборки: − N +
    this.qtyMinus = new Button(this, 20, y + 34, '', {
      variant: 'beige', width: 40, height: 48, icon: uiIcon(this, 'minus', 'dark', 18), onClick: () => this.setQty(this.qty - 1),
    });
    this.qtyText = text(this, 64, y + 32, '1', { kind: 'mono', size: 20, weight: 700 }).setOrigin(0.5);
    this.qtyPlus = new Button(this, 108, y + 34, '', {
      variant: 'beige', width: 40, height: 48, icon: uiIcon(this, 'plus', 'dark', 18), onClick: () => this.setQty(this.qty + 1),
    });
    c.add([this.qtyMinus, this.qtyText, this.qtyPlus]);
    this.autoBtn = new Button(this, 136 + (w - 136) / 2, y + 34, 'Автосборка', {
      variant: 'success', width: w - 136, height: 48, size: 20, onClick: () => this.autoAssemble(),
    });
    this.autoHint = text(this, w / 2, y + 64, '', { size: 12, color: COLOR.inkQuiet, align: 'center', wrap: w }).setOrigin(0.5, 0);
    const resetW = bp.kind === 'character' ? 104 : w;
    this.resetBtn = new Button(this, resetW / 2, y + 110, 'Сбросить', { variant: 'beige', width: resetW, height: 40, size: 18, onClick: () => this.resetPlacement() });
    c.add([this.autoBtn, this.autoHint, this.resetBtn]);
    if (bp.kind === 'character') {
      const createW = w - resetW - 8;
      this.createBtn = new Button(this, w - createW / 2, y + 110, 'Создать персонажа', {
        width: createW, height: 40, size: 18, onClick: () => this.finish(!this.assembledAutomatically),
      });
      c.add(this.createBtn);
    }
    if (this.variant) this.chooseVariant(this.variant);
  }

  private chooseVariant(v?: BlueprintVariant) {
    if (!v || this.busy || this.done || this.inFlight.size) return;
    this.variant = v;
    if (this.bp) this.registry.set(VARIANT_KEY(this.bp.id), v.key);
    for (const ch of this.chips) ch.chip.setSelected(ch.v === v);
    this.variantText?.setText(`${getItem(v.itemId).name}. ${variantDescription(v)}`);
    this.onBrushChanged();
  }

  private enough(n = 1) {
    return !!this.bp && cubeCount(store.state) >= craftCost(this.bp) * n;
  }

  /** Сколько штук хватает кубов собрать автосборкой. */
  private maxQty() {
    return this.bp ? Math.max(1, Math.floor(cubeCount(store.state) / craftCost(this.bp))) : 1;
  }

  private setQty(n: number) {
    if (this.busy || this.done) return;
    this.qty = Phaser.Math.Clamp(n, 1, this.maxQty());
    if (this.bp) this.registry.set(`craft.qty.${this.bp.id}`, this.qty);
    this.refresh();
  }

  /** Сколько кубов ещё не распределено по статам (только персонаж). */
  private unallocated() {
    return this.isChar() && this.counts ? this.bp!.blocks.length - totalCount(this.counts) : 0;
  }

  private refresh() {
    if (!this.bp) return;
    const cost = craftCost(this.bp);
    const have = cubeCount(store.state);
    this.costText.setText(`Стоимость ${cost} куб. · есть ${have}`).setColor(have >= cost ? COLOR.ink : COLOR.lose);
    const arriving = [...this.inFlight.values()].filter(({ previousColor }) => previousColor === undefined).length;
    this.progress.set(this.placed.size - arriving, cost);
    const unlocked = canAutoCraft(store.state, this.bp.id);
    const left = this.unallocated();
    const ready = this.placed.size === cost;
    const idle = !this.busy && !this.done && !this.inFlight.size;
    this.qty = Phaser.Math.Clamp(this.qty, 1, this.maxQty());
    const createCount = this.assembledAutomatically ? this.qty : 1;
    this.qtyText?.setText(String(this.qty));
    this.qtyMinus?.setEnabled(unlocked && this.qty > 1 && idle);
    this.qtyPlus?.setEnabled(unlocked && this.qty < this.maxQty() && idle);
    this.autoBtn.setCaption(this.qty > 1 ? `Автосборка ×${this.qty}` : 'Автосборка');
    this.autoBtn.setEnabled(unlocked && this.enough(this.qty) && left === 0 && idle && !this.assembledAutomatically);
    this.resetBtn.setEnabled(this.placed.size > 0 && idle);
    this.createBtn?.setCaption(createCount > 1 ? `Создать ×${createCount}` : 'Создать персонажа')
      .setEnabled(ready && idle && this.enough(createCount));
    this.autoHint.setText(
      !this.enough()
        ? `Не хватает ${cost - have} куб.`
        : this.qty > 1
          ? `${this.qty} шт. за ${cost * this.qty} куб. — собирается как одна`
        : !unlocked
          ? 'Откроется после первой ручной сборки'
          : left > 0
            ? `Распредели ещё ${left} куб. по статам`
            : 'Чертёж уже собирался вручную',
    );
  }

  private place(i: number) {
    if (this.busy || this.done || this.inFlight.has(i)) return;
    if (this.placed.has(i)) return this.repaint(i);
    if (!this.open.has(i)) return;
    if (!this.enough()) return this.cameras.main.shake(120, 0.003);
    if (this.isChar()) {
      const brush = this.allocator!.currentBrush;
      if (brush) {
        // цвет выбран вручную — куб этим цветом, ползунки подстраиваются
        const next = countsAfterPaint(this.counts!, this.assigned, brush, this.bp!.blocks.length);
        if (!next) return this.cameras.main.shake(120, 0.003);
        this.setCounts(next);
        this.assigned.set(i, brush);
      } else {
        const s = nextStat(this.counts!, this.assigned, STATS[0]);
        if (!s) {
          this.autoHint.setText(`Распредели ещё ${this.unallocated()} куб. по статам`).setColor(COLOR.lose);
          this.time.delayedCall(1200, () => this.autoHint.setColor(COLOR.inkQuiet));
          return this.cameras.main.shake(120, 0.003);
        }
        this.assigned.set(i, s);
      }
      this.allocator!.refresh();
    }
    this.queuePlacement(i, true, () => {
      if (!this.inFlight.size && this.placed.size === this.bp!.blocks.length && !this.isChar()) this.finish(true);
    });
  }

  private queuePlacement(i: number, shake: boolean, onLand: () => void) {
    this.placed.add(i);
    this.updateOpen();
    const stat = this.assigned.get(i);
    const color = stat ? STAT_COLOR[stat] : this.itemBlockColor(this.bp!, i);
    this.launchBlock(i, { color }, shake, () => {
      this.refresh();
      onLand();
    });
    this.refresh();
  }

  private launchBlock(i: number, flight: BlockFlight, shake: boolean, onLand: () => void) {
    this.inFlight.set(i, flight);
    this.view?.setLookOf(this.lookOf);
    this.onBrushChanged();
    this.stage!.fly(i, this.bp!.blocks[i], flight.color, shake, () => {
      this.inFlight.delete(i);
      this.view?.setLookOf(this.lookOf);
      this.onBrushChanged();
      onLand();
    });
  }

  /** Цвет выбран вручную: клик по поставленному кубу перекрашивает его, квота переходит к новой стате. */
  private repaint(i: number) {
    const brush = this.allocator?.currentBrush;
    const old = this.assigned.get(i);
    if (!this.isChar() || !brush || !old || old === brush) return;
    this.assigned.set(i, brush);
    this.launchBlock(i, { color: STAT_COLOR[brush], previousColor: STAT_COLOR[old] }, true, () => this.refresh());
    this.setCounts(countsAfterRepaint(this.counts!, old, brush));
  }

  private setCounts(c: StatCounts) {
    this.counts = c;
    this.allocator?.setCounts(c);
    this.refresh();
  }

  private onBrushChanged() {
    const brush = this.allocator?.currentBrush;
    this.updatePiles();
    this.stage?.hint.setText(
      this.editChar
        ? brush
          ? `${STAT_LABEL[brush]} · перекрасить куб или заполнить пустое место`
          : 'Нажми на куб, чтобы убрать его, или на пустое место, чтобы вернуть'
        : this.isChar() && this.placed.size === this.bp?.blocks.length
          ? 'Выбери цвет и нажми на куб, чтобы его перекрасить'
          : 'Нажми на подсвеченное место, чтобы поставить куб',
    );
    this.view?.redraw();
  }

  private resetPlacement() {
    this.assembledAutomatically = false;
    this.placed.clear();
    this.assigned.clear();
    this.updateOpen();
    this.allocator?.refresh();
    this.view?.setLookOf(this.lookOf);
    if (this.isChar()) this.onBrushChanged();
    this.refresh();
  }

  /** Достроить модель с анимацией. Персонаж создаётся по кнопке после сборки. */
  private autoAssemble() {
    if (!this.bp || this.busy || this.done || this.inFlight.size || this.assembledAutomatically || !canAutoCraft(store.state, this.bp.id) || !this.enough(this.qty) || this.unallocated() > 0) return;
    this.busy = true;
    this.refresh();
    const finishAssembly = () => {
      this.busy = false;
      if (this.isChar()) {
        this.assembledAutomatically = true;
        this.onBrushChanged();
        this.refresh();
      } else this.finish(false);
    };
    const order = buildOrder(this.bp.blocks, this.placed);
    // модель уже собрана (игрок поправлял статы) — достраивать нечего
    if (!order.length) return finishAssembly();
    // статы оставшихся кубов — слоями спереди назад (combat.json → layout.autoBuild): броня закрывает перёд
    let plan: Map<number, Stat> | null = null;
    if (this.isChar()) {
      const used = usedCounts(this.assigned);
      const left = Object.fromEntries(STATS.map((s) => [s, Math.max(0, this.counts![s] - used[s])])) as Record<Stat, number>;
      plan = layeredStats(this.bp.blocks, left, COMBAT.layout.autoBuild, (i) => !this.placed.has(i));
    }
    let remaining = order.length;
    order.forEach((i, k) => {
      this.time.delayedCall(k * AUTO_STEP_MS, () => {
        if (this.isChar()) this.assigned.set(i, plan?.get(i) ?? nextStat(this.counts!, this.assigned, this.allocator!.currentBrush ?? STATS[0])!);
        this.allocator?.refresh();
        this.queuePlacement(i, k % 6 === 0 || k === order.length - 1, () => {
          if (--remaining === 0) finishAssembly();
        });
      });
    });
  }

  private finish(manual: boolean) {
    if (this.busy || this.done || this.inFlight.size) return;
    const bp = this.bp!;
    const blockStats = this.isChar() ? bp.blocks.map((_, i) => this.assigned.get(i)!) : undefined;
    const opts = { manual, variantKey: this.variant?.key, maxStack: store.maxStack, blockStats };
    // автосборка собирает qty штук: модель одна, результат — qty предметов (персонажей)
    const count = manual ? 1 : this.qty;
    const before = store.state;
    const result = craftResult(bp, opts.variantKey);
    this.done = true;
    if (!result || !store.act('craft', { blueprintId: bp.id, manual, variantKey: opts.variantKey, blockStats, count })) {
      this.done = false;
      // раньше сборка молча сбрасывалась — теперь говорим почему, кубы не тратятся
      const why = craftFailure(store.state, bp, opts) ?? 'Неизвестная ошибка.';
      console.error('[craft] не удалось завершить', bp.id, why);
      const modal = new Modal(this, { title: 'Не собралось', width: 480, height: 240 });
      const w = modal.card.innerW;
      modal.card.content.add(text(this, w / 2, 30, `${why}\nКубы не потрачены.`, { size: 16, align: 'center', wrap: w }).setOrigin(0.5, 0));
      modal.card.content.add(new Button(this, w / 2, 130, 'Понятно', { width: 180, height: 48, size: 20, onClick: () => modal.close() }));
      this.resetPlacement();
      return;
    }
    this.cameras.main.flash(180, 255, 236, 180);
    if (result.kind === 'character') {
      const created = store.state.characters.slice(before.characters.length);
      this.askCharacterName(created, () => this.go(SCENE.characters, { charUid: created[0]?.uid } satisfies CharactersSceneData));
    } else {
      this.time.delayedCall(250, () => this.showItemResult(result.itemId, manual, count));
    }
  }

  private askCharacterName(characters: readonly CharacterState[], onDone: () => void, index = 0) {
    const character = characters[index];
    if (!character) return onDone();
    const title = characters.length > 1 ? `Имя персонажа · ${index + 1} из ${characters.length}` : 'Имя персонажа';
    const modal = new Modal(this, { title, width: 500, height: 250, onClose: onDone });
    const c = modal.card.content;
    const w = modal.card.innerW;
    const next = () => {
      modal.destroy();
      this.askCharacterName(characters, onDone, index + 1);
    };
    const hint = text(this, 0, 62, `Стандартное имя · ${character.name}`, { size: 15, color: COLOR.inkQuiet, wrap: w });
    const submit = (value: string) => {
      const name = validName(value);
      if (!name) return;
      if (name !== character.name && !store.act('renameCharacter', character.uid, name)) {
        hint.setText('Не удалось сохранить имя.').setColor(COLOR.lose);
        return;
      }
      next();
    };
    const field = new TextField(this, 0, 6, {
      width: w, height: 46, maxLength: NAME_MAX, placeholder: 'Введи имя',
      onChange: (value) => save.setEnabled(validName(value) !== null),
      onSubmit: submit,
    });
    const keep = new Button(this, w / 4, 122, 'Оставить имя', {
      variant: 'beige', width: w / 2 - 6, height: 48, size: 18, onClick: next,
    });
    const save = new Button(this, 3 * w / 4, 122, 'Сохранить', {
      width: w / 2 - 6, height: 48, size: 18, onClick: () => submit(field.text),
    }).setEnabled(false);
    c.add([field, hint, keep, save]);
    field.focus();
  }

  // ───────────── изменение готового персонажа ─────────────

  private back() {
    if (this.busy || this.inFlight.size) return;
    if (this.editChar) return this.go(SCENE.characters, { charUid: this.editChar.uid } satisfies CharactersSceneData);
    this.go(SCENE.blueprints);
  }

  private createEdit(charUid: string) {
    const c = store.state.characters.find((x) => x.uid === charUid);
    if (!c || !hasBlueprint(c.blueprintId) || editLocked(store.state, charUid)) return this.go(SCENE.characters, (c ? { charUid } : {}) satisfies CharactersSceneData);
    const bp = getBlueprint(c.blueprintId);
    this.bp = bp;
    this.blueprintId = bp.id;
    this.editChar = c;
    this.orig = [...c.blockStats];
    this.locked = new Set(c.brokenBlocks);
    this.cells = [...c.blockStats];
    this.setupWorkshop(c.name, 'ИЗМЕНЕНИЕ');
    this.buildStage(bp);
    this.buildEditPanel(bp);
    this.onBrushChanged();
    this.watch(() => this.refreshEdit());
  }

  private buildEditPanel(bp: Blueprint) {
    const panel = this.rightPanel('Изменение');
    const w = panel.innerW;
    const c = panel.content;
    c.add(text(this, 0, 0, `ПЕРСОНАЖ · ${bp.blocks.length} КУБ.`, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    this.costText = text(this, 0, 20, '', { kind: 'mono', size: 15, weight: 700 });
    c.add(this.costText);
    let y = 50;
    c.add(dottedLine(this, 0, y, w));
    this.allocator = new StatAllocator(this, 0, y + 8, w, {
      total: bp.blocks.length,
      initial: cellCounts(this.cells),
      // ниже разбитых кубов статы ползунок не опускается
      minOf: (s) => [...this.locked].filter((i) => this.orig[i] === s).length,
      onChange: (v) => {
        if (this.inFlight.size || this.done) {
          this.allocator?.setCounts(cellCounts(this.cells));
          return;
        }
        this.setEditCells(rebalanceCells(bp.blocks, this.orig, this.cells, this.locked, v, COMBAT.layout.autoBuild));
      },
      onBrush: () => this.onBrushChanged(),
    });
    c.add(this.allocator);
    y += 8 + 22 + 6 * 32 + 6;
    c.add(dottedLine(this, 0, y, w));
    this.deltaText = text(this, 0, y + 8, '', { size: 13, wrap: w });
    this.deltaText.setLineSpacing(3);
    c.add(this.deltaText);
    this.autoHint = text(this, 0, y + 42, '', { size: 12, color: COLOR.inkQuiet, wrap: w });
    c.add(this.autoHint);
    const by = panel.innerH - 72;
    this.confirmBtn = new Button(this, w / 2, by, 'Подтвердить', { width: w, height: 52, size: 20, onClick: () => this.confirmEdit() });
    this.resetBtn = new Button(this, w / 4 - 4, by + 54, 'Сбросить', { variant: 'beige', width: w / 2 - 8, height: 40, size: 18, onClick: () => this.resetEdit() });
    const cancel = new Button(this, (3 * w) / 4 + 4, by + 54, 'Отмена', { variant: 'beige', width: w / 2 - 8, height: 40, size: 18, onClick: () => this.back() });
    c.add([this.confirmBtn, this.resetBtn, cancel]);
  }

  /** Клик по модели: кисть — перекрасить / поставить этим цветом; «убрать» — убрать куб / вернуть исходный. */
  private editClick(i: number) {
    if (this.done || this.inFlight.has(i)) return;
    if (this.locked.has(i)) {
      this.autoHint.setText('Разбитый куб не меняется — сначала почини его.').setColor(COLOR.lose);
      this.time.delayedCall(1400, () => this.refreshEdit());
      return this.cameras.main.shake(120, 0.003);
    }
    const brush = this.allocator?.currentBrush ?? null;
    const cur = this.cells[i];
    const next = brush ?? (cur ? null : this.orig[i]);
    if (next === cur) return;
    const cells = [...this.cells];
    cells[i] = next;
    this.setEditCells(cells);
  }

  private setEditCells(cells: Cells) {
    const before = this.cells;
    this.cells = cells;
    cells.forEach((stat, i) => {
      const previous = before[i];
      if (stat && stat !== previous) {
        const previousColor = previous ? STAT_COLOR[previous] : undefined;
        this.launchBlock(i, { color: STAT_COLOR[stat], previousColor }, true, () => this.refreshEdit());
      }
    });
    this.editChanged();
  }

  private editChanged() {
    this.allocator?.setCounts(cellCounts(this.cells));
    this.view?.setLookOf(this.lookOf);
    this.view?.redraw();
    this.refreshEdit();
  }

  private resetEdit() {
    if (this.inFlight.size || this.done) return;
    this.cells = [...this.orig];
    this.editChanged();
  }

  private refreshEdit() {
    if (!this.editChar || !this.costText) return;
    const holes = this.cells.filter((x) => !x).length;
    const changed = editChanges(this.orig, this.cells);
    const cost = editCost(this.orig, this.cells);
    const have = cubeCount(store.state);
    this.costText.setText(`Цена ${cost} куб. · есть ${have}`).setColor(have >= cost ? COLOR.ink : COLOR.lose);
    const delta = editDelta(this.orig, this.cells);
    const changes = delta.map(([s, d]) => `${STAT_SHORT[s]} ${d > 0 ? '+' : '−'}${Math.abs(d)}`).join(' · ');
    this.deltaText?.setText(changed || holes ? `Изменено кубов: ${changed}${changes ? `\n${changes}` : ''}` : 'Без изменений');
    this.autoHint
      .setText(
        holes
          ? `Пустых мест: ${holes} — поставь кубы (клик по месту или ползунок вверх).`
          : have < cost
            ? `Не хватает ${cost - have} куб.`
            : changed
              ? 'Подтверди, чтобы сохранить изменения.'
              : 'Ползунок влево убирает кубы, вправо заполняет пустые места.',
      )
      .setColor(holes || have < cost ? COLOR.lose : COLOR.inkQuiet);
    this.confirmBtn?.setCaption(cost ? `Подтвердить · ${cost} куб.` : 'Подтвердить');
    const idle = !this.inFlight.size && !this.done;
    this.confirmBtn?.setEnabled(idle && !holes && changed > 0 && have >= cost);
    this.resetBtn.setEnabled(idle && (changed > 0 || holes > 0));
  }

  private confirmEdit() {
    const c = this.editChar;
    if (!c || this.inFlight.size || this.done) return;
    if (!applyCharacterEdit(store.state, c.uid, this.cells)) return this.cameras.main.shake(120, 0.003);
    this.done = store.act('editCharacter', c.uid, [...this.cells]);
    if (!this.done) return this.cameras.main.shake(120, 0.003);
    this.refreshEdit();
    this.cameras.main.flash(180, 255, 236, 180);
    this.time.delayedCall(200, () => this.go(SCENE.characters, { charUid: c.uid } satisfies CharactersSceneData));
  }

  /** « · для Варан 1 · Левая рука», если чертёж подходит под ячейку, из которой пришли. */
  private forWhom(bp: Blueprint): string {
    const t = this.craftTarget;
    if (!t || bp.kind === 'character') return '';
    const itemId = 'variants' in bp ? bp.variants[0]?.itemId : bp.itemId;
    if (!itemId || !targetFit(store.state, t, getItem(itemId))) return '';
    return ` · для ${targetLabel(store.state, t)}`;
  }

  private showItemResult(itemId: string, manual: boolean, count: number) {
    const bp = this.bp!;
    // закрыть итог крестиком — сразу новая сборка этого чертежа (вариант и количество можно сменить)
    const modal = new Modal(this, { title: 'Готово', width: 560, height: 390, onClose: () => this.scene.restart({ blueprintId: bp.id } satisfies CraftSceneData) });
    const c = modal.card.content;
    const w = modal.card.innerW;
    const item = getItem(itemId);
    const icon = createItemIcon(this, item, 120) as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
    icon.setPosition(w / 2, 70);
    c.add(icon);
    c.add(text(this, w / 2, 150, count > 1 ? `${item.name} ×${count}` : item.name, { kind: 'display', size: 24 }).setOrigin(0.5, 0));
    c.add(text(this, w / 2, 184, 'Готово, в инвентаре.', { size: 15, align: 'center', wrap: w }).setOrigin(0.5, 0));
    if (manual) c.add(text(this, w / 2, 210, 'Для этого чертежа открыта «Автосборка».', { size: 13, color: COLOR.inkQuiet }).setOrigin(0.5, 0));
    const again = new Button(this, w / 2 - 170, 270, 'Ещё раз', {
      variant: 'beige', width: 160, height: 48, size: 20,
      onClick: () => this.scene.restart({ blueprintId: bp.id } satisfies CraftSceneData),
    });
    const toList = new Button(this, w / 2, 270, 'Чертежи', { variant: 'beige', width: 160, height: 48, size: 20, onClick: () => this.go(SCENE.blueprints) });
    // снаряжение надевается / кладётся в рюкзак в «Персонажах»; камни пока только лежат в инвентаре
    const toInventory = item.kind === 'gem';
    const toChars = (charUid?: string) => this.go(SCENE.characters, (charUid ? { charUid } : {}) satisfies CharactersSceneData);
    // пришли из ячейки бойца — вместо «Персонажи» сразу «Надеть» / «В рюкзак»
    const target = this.craftTarget;
    const fit = target ? targetFit(store.state, target, item) : null;
    let toResult: Button;
    if (target && fit === 'ok') {
      const label = 'bagCell' in target ? 'В рюкзак' : 'Надеть';
      toResult = new Button(this, w / 2 + 170, 270, label, {
        width: 160, height: 48, size: 20,
        onClick: () => {
          const next = applyTarget(store.state, target, itemId);
          if (next) store.act('craftToTarget', target, itemId);
          this.setCraftTarget(null);
          toChars(target.charUid);
        },
      });
      c.add(text(this, w / 2, 230, `${label}: ${targetLabel(store.state, target)}`, { size: 13, color: COLOR.inkQuiet }).setOrigin(0.5, 0));
    } else {
      if (target && fit) c.add(text(this, w / 2, 230, `${fit} (${targetLabel(store.state, target)}).`, { size: 13, color: COLOR.lose }).setOrigin(0.5, 0));
      toResult = new Button(this, w / 2 + 170, 270, toInventory ? 'Инвентарь' : 'Персонажи', {
        width: 160, height: 48, size: 20,
        onClick: () => (toInventory ? this.go(SCENE.inventory) : toChars(target?.charUid)),
      });
    }
    c.add([again, toList, toResult]);
  }
}
