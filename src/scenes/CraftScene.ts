import { CUBES, cubeEntries, cubeItemId, cubeList, type CubeAmounts } from '../data/cubes';
import Phaser from 'phaser';
import { itemOf } from '../core/character';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData, type CraftSceneData } from './keys';
import { BLUEPRINT_KIND_LABEL, COMBAT, getBlueprint, getItem, hasBlueprint } from '../data/catalog';
import { STAT_LABEL, STAT_SHORT, variantDescription } from '../data/labels';
import { STATS, type Blueprint, type BlueprintVariant, type CubeType, type Stat, type VariantBlueprint } from '../data/types';
import { frontier, adjacency } from '../core/build';
import { craftFailure, craftCost, craftRecipe, craftResult, craftShortage, craftYield, maxCraftCount } from '../core/craft';
import { NAME_MAX, validName } from '../core/character';
import { countsAfterPaint, countsAfterRepaint, defaultCounts, totalCount, usedCounts, type StatCounts } from '../core/stats';
import { store } from '../game/store';
import { practiceBlueprintId, practiceFighter, practiceModuleActive } from '../core/onboardingPractice';
import { practiceGuide, practiceRequest } from '../game/practiceGuide';
import { comparisonFighter, practiceEquipRequirement } from '../game/practiceCraftView';
import { cellCounts, editChanges, editCost, editDelta, editLocked, editRecipe, rebalanceCells, type Cells } from '../core/edit';
import { itemCount, type CharacterState } from '../core/state';
import { applyTarget, targetFit, targetLabel } from '../core/craftTarget';
import { Button } from '../ui/Button';
import { CraftPreview } from '../ui/CraftPreview';
import { craftResultModal } from '../ui/CraftResultModal';
import { CRAFT_STAGE_MARGIN, CraftStage } from '../ui/CraftStage';
import type { CraftCubeOption } from '../ui/CraftCubePanel';
import { Modal } from '../ui/Modal';
import { Card, dottedLine, panelHitArea } from '../ui/Panel';
import { ResourceBar } from '../ui/ResourceBar';
import { StatAllocator } from '../ui/StatAllocator';
import { TextField } from '../ui/TextField';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, GAME_W, SCREEN_CONTENT_BOTTOM, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { anchorToEdge, contentEdgeOffset, watchViewport } from '../ui/viewport';
import { GHOST_ACCENT, NEUTRAL_BLOCK, hexToNum, lighten, type BlockLook } from '../ui/VoxelView';

const VARIANT_KEY = (id: string) => `craft.variant.${id}`;
const PANEL_W = 416;
const PANEL_MARGIN = 32;
const PANEL_X = GAME_W - PANEL_W - PANEL_MARGIN;
const PANEL_Y = 88;
const PANEL_TOGGLE_H = 38;
const PANEL_H = SCREEN_CONTENT_BOTTOM - PANEL_Y - PANEL_TOGGLE_H - 8;

/**
 * Крафт по чертежу. Сборка начинается с одного куба; доступны только блоки,
 * примыкающие к поставленным. Кубы списываются при получении предмета или создании персонажа.
 * У персонажа — панель распределения кубов по характеристикам: поставленный куб берёт характеристику «кисти».
 */
export class CraftScene extends BaseScene {
  private blueprintId?: string;
  private pickerCharUid?: string;
  private bp?: Blueprint;
  private adj: number[][] = [];
  private placed = new Set<number>();
  private holdingBlock = false;
  private open = new Set<number>();
  private variant?: BlueprintVariant;
  private activeCube: CubeType | null = null;
  private itemPreview?: CraftPreview;
  private counts?: StatCounts;
  private assigned = new Map<number, Stat>();
  private allocator?: StatAllocator;
  private stage?: CraftStage;
  private createBtn?: Button;
  private progress!: ResourceBar;
  private costText!: Phaser.GameObjects.Text;
  private resetBtn!: Button;
  private statusHint!: Phaser.GameObjects.Text;
  private variantText?: Phaser.GameObjects.Text;
  private done = false;
  private guide?: ReturnType<typeof practiceGuide>;
  private guideStep = '';

  // ── изменение готового персонажа (editCharUid) ──
  private editCharUid?: string;
  private editChar?: CharacterState;
  /** Исходные характеристики кубов персонажа. */
  private orig: Stat[] = [];
  /** Разбитые кубы — не меняются. */
  private locked = new Set<number>();
  /** Текущая модель в редакторе: характеристика куба или null — убран. */
  private cells: Cells = [];
  private deltaText?: Phaser.GameObjects.Text;
  private confirmBtn?: Button;

  constructor() {
    super(SCENE.craft);
  }

  init(data: CraftSceneData) {
    this.blueprintId = data?.blueprintId;
    this.pickerCharUid = data?.pickerCharUid;
    this.editCharUid = data?.editCharUid;
  }

  create() {
    this.placed = new Set();
    this.holdingBlock = false;
    this.open = new Set();
    this.assigned = new Map();
    this.done = false;
    this.guide = undefined;
    this.guideStep = '';
    this.stage = undefined;
    this.createBtn = undefined;
    this.allocator = undefined;
    this.variant = undefined;
    this.activeCube = null;
    this.itemPreview = undefined;
    this.variantText = undefined;
    this.counts = undefined;
    this.editChar = undefined;
    if (this.editCharUid) return this.createEdit(this.editCharUid);
    this.bp = this.blueprintId && hasBlueprint(this.blueprintId) ? getBlueprint(this.blueprintId) : undefined;
    this.setupWorkshop(this.bp?.name ?? 'Сборка', `СБОРКА${this.bp ? this.forWhom(this.bp) : ''}`);
    if (!this.bp) return this.noBlueprint();
    if ('variants' in this.bp) {
      const saved = this.registry.get(VARIANT_KEY(this.bp.id)) as string | undefined;
      this.variant = this.bp.variants.find((v) => v.key === saved) ?? this.bp.variants[0];
    }
    this.adj = adjacency(this.bp.blocks);
    this.updateOpen();
    this.buildStage(this.bp);
    this.buildPanel(this.bp);
    this.onBrushChanged();
    this.watch(() => {
      this.refresh();
      this.onBrushChanged();
    });
  }

  private noBlueprint() {
    const w = 700;
    const card = new Card(this, (GAME_W - w) / 2, 185, w, 330, { title: 'Выбери чертёж', aside: 'Кубы', transparent: true });
    this.bindCubes(card);
    card.content.add(text(this, card.innerW / 2, 50, 'Сборка идёт по чертежу: открой список и кликни по чертежу.', { surface: this.contentSurface, size: 17 }).setOrigin(0.5));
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
    anchorToEdge(new Button(this, 96, 52, 'Назад', { variant: 'beige', width: 150, height: 46, onClick: leave }), 'left', 21);
    this.input.keyboard?.on('keydown-ESC', leave);
  }

  private buildStage(bp: Blueprint) {
    const character = bp.kind === 'character';
    const changeBlock = (i: number, hold = false) => this.editChar ? this.editClick(i, hold) : this.place(i, hold);
    this.stage = new CraftStage(this, {
      blocks: bp.blocks,
      width: 468,
      height: 326,
      maxBlockPx: 77,
      yaw: character ? 180 : 0,
      showFront: character,
      colorOf: (i) => {
        const stat = this.editChar ? this.cells[i] ?? this.orig[i] : this.assigned.get(i);
        return stat ? STAT_COLOR[stat] : character ? undefined : this.itemBlockColor(bp, i);
      },
      lookOf: this.lookOf,
      ghostColor: (i) => {
        if (!character) {
          const type = this.itemMaterial(bp, i);
          return type ? lighten(hexToNum(CUBES[type].tint), 0.25) : GHOST_ACCENT;
        }
        const stat = this.editChar
          ? (this.locked.has(i) ? this.orig[i] : this.allocator?.currentBrush ?? this.orig[i])
          : this.nextBrush();
        return stat ? lighten(STAT_COLOR[stat], 0.32) : GHOST_ACCENT;
      },
    }, this.adj, this.cubeOptions(bp), PANEL_X, changeBlock, character
      ? { label: this.editChar ? 'Убрать / вернуть' : 'Автоцвет', run: () => this.allocator?.setBrush(null) }
      : undefined, (i) => changeBlock(i, true));
    for (const key of ['LEFT', 'Q']) this.input.keyboard?.on(`keydown-${key}`, () => this.view?.rotateBy(-1));
    for (const key of ['RIGHT', 'E']) this.input.keyboard?.on(`keydown-${key}`, () => this.view?.rotateBy(1));
  }

  private cubeOptions(bp: Blueprint): CraftCubeOption[] {
    if (bp.kind === 'character') return STATS.map((stat) => ({
      type: stat,
      color: STAT_COLOR[stat],
      label: STAT_LABEL[stat],
      onPick: () => {
        if (!this.done && !this.holdingBlock && this.allocator) {
          this.allocator.setBrush(this.allocator.currentBrush === stat ? null : stat);
        }
      },
    }));
    if (!('variants' in bp)) return cubeEntries(craftRecipe(bp) ?? {}).map(([type]) => ({
      type, onPick: () => this.selectCube(type),
    }));
    const options: CraftCubeOption[] = bp.kind === 'potion' ? [{ type: 'glass', onPick: () => this.selectCube('glass') }] : [];
    bp.variants.forEach((variant) => {
      const ingredient = this.variantIngredient(bp, variant);
      if (!ingredient) return;
      const [type, minStock] = ingredient;
      options.push({ type, minStock, label: variant.label, onPick: () => this.chooseVariant(variant) });
    });
    return options;
  }

  private variantIngredient(bp: VariantBlueprint, variant: BlueprintVariant) {
    return cubeEntries(craftRecipe(bp, variant.key) ?? {}).find(([type]) => type !== 'glass');
  }

  private itemBlockColor(bp: Blueprint, i: number) {
    const block = bp.blocks[i];
    if (block.tinted && this.variant) return hexToNum(this.variant.tint);
    return block.color ? hexToNum(block.color) : NEUTRAL_BLOCK;
  }

  private itemMaterial(bp: Blueprint, i: number): CubeType | undefined {
    const block = bp.blocks[i];
    if (!('variants' in bp)) return block.cubeMaterial;
    if (bp.kind === 'potion' && !block.tinted) return 'glass';
    return this.variant && this.variantIngredient(bp, this.variant)?.[0];
  }

  private nextBrush(): Stat | null {
    if (!this.counts) return null;
    const brush = this.allocator?.currentBrush;
    const used = usedCounts(this.assigned);
    if (brush && used[brush] < this.statStock(brush)) return brush;
    const target = this.counts;
    return STATS.find((stat) => used[stat] < target[stat] && used[stat] < this.statStock(stat)) ?? null;
  }

  private statStock(stat: Stat) {
    return itemCount(store.state, cubeItemId(stat));
  }

  private canUseBrush(stat: Stat) {
    return this.statStock(stat) > usedCounts(this.assigned)[stat];
  }

  private placedCubes(bp: Blueprint): CubeAmounts {
    if (bp.kind === 'character') return usedCounts(this.assigned);
    const counts: CubeAmounts = {};
    for (const i of this.placed) {
      const type = this.itemMaterial(bp, i);
      if (type) counts[type] = (counts[type] ?? 0) + 1;
    }
    return counts;
  }

  private rightPanel(title: string) {
    const card = new Card(this, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, { title, transparent: true });
    anchorToEdge(card, 'right', PANEL_MARGIN);
    card.setDepth(10);
    card.addAt(panelHitArea(this, PANEL_W, PANEL_H), 0);
    const badge = new Button(this, PANEL_X + PANEL_W / 2, SCREEN_CONTENT_BOTTOM - PANEL_TOGGLE_H / 2, 'Свернуть ▾', {
      variant: 'danger', width: 160, height: PANEL_TOGGLE_H, size: 14,
      onClick: () => {
        const open = !card.visible;
        card.setVisible(open);
        badge.setCaption(open ? 'Свернуть ▾' : `${title} ▴`);
        updateStage(true);
      },
    }).setDepth(11);
    anchorToEdge(badge, 'right', PANEL_MARGIN);
    const updateStage = (animate: boolean) => {
      const left = contentEdgeOffset(this, CRAFT_STAGE_MARGIN);
      this.stage?.setRegion(left, card.visible ? card.x : GAME_W - left, animate);
    };
    watchViewport(this, () => updateStage(false), card);
    return card;
  }

  private buildPanel(bp: Blueprint) {
    const panel = this.rightPanel('Сборка');
    const w = panel.innerW;
    const c = panel.content;
    c.add(text(this, 0, 0, BLUEPRINT_KIND_LABEL[bp.kind].toUpperCase(), { size: 12, color: this.screenPalette.inkQuiet, letterSpacing: 1 }));
    this.costText = text(this, 0, 20, '', { surface: this.contentSurface, kind: 'mono', size: 15, weight: 700 });
    c.add(this.costText);
    this.progress = new ResourceBar(this, 0, 48, w, 24, 0x9a6a3a, 'СОБРАНО');
    c.add(this.progress);

    let y = 86;
    if (bp.kind === 'character') {
      c.add(dottedLine(this, 0, y, w, this.screenPalette.divider));
      this.counts = defaultCounts(bp);
      this.allocator = new StatAllocator(this, 0, y + 8, w, {
        surface: this.contentSurface,
        total: bp.blocks.length,
        initial: this.counts,
        minOf: (s) => usedCounts(this.assigned)[s],
        canPickBrush: (s) => this.canUseBrush(s),
        onChange: (v) => {
          if (this.done || this.holdingBlock) {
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
    } else {
      this.itemPreview = new CraftPreview(this, y, w);
      c.add(this.itemPreview);
      y += this.itemPreview.height + 16;
      if ('variants' in bp) {
        this.variantText = text(this, 0, y, '', { size: 13, color: this.screenPalette.ink, wrap: w });
        this.variantText.setLineSpacing(2);
        c.add(this.variantText);
        y += 68;
      }
      this.updateItemPreview(bp);
    }

    c.add(dottedLine(this, 0, y, w, this.screenPalette.divider));
    this.statusHint = text(this, 0, y + 62, '', { size: 12, color: this.screenPalette.inkQuiet, wrap: w });
    const resetW = bp.kind === 'character' ? 104 : w;
    this.resetBtn = new Button(this, resetW / 2, y + 30, 'Сбросить', { variant: 'beige', width: resetW, height: 40, size: 18, onClick: () => this.resetPlacement() });
    c.add([this.resetBtn, this.statusHint]);
    if (bp.kind === 'character') {
      const createW = w - resetW - 8;
      this.createBtn = new Button(this, w - createW / 2, y + 30, 'Создать персонажа', {
        width: createW, height: 40, size: 18, edgeShine: true, onClick: () => this.finish(),
      });
      c.add(this.createBtn);
    }
    if (this.isPracticeWeapon(bp)) {
      const fighter = comparisonFighter(store.state, bp);
      const requirement = practiceEquipRequirement(bp, practiceFighter(store.state));
      const notice = text(this, 0, y + 112, fighter ? `${requirement}\nОружие уже собрано.` : requirement, { surface: this.contentSurface, size: 15, wrap: w });
      c.add(notice);
      if (fighter) {
        const compare = new Button(this, w / 2, notice.y + notice.height + 34, 'Сравнить оружие', {
          width: w, height: 48, size: 18, onClick: () => this.compareWeapons(fighter.uid),
        });
        c.add(compare);
        this.watch(s => compare.setVisible(!!comparisonFighter(s, bp)));
      }
      this.watch(() => notice.setVisible(this.isPracticeWeapon(bp)));
    }
  }

  private updateItemPreview(bp: Blueprint) {
    const result = craftResult(bp, this.variant?.key);
    if (result?.kind === 'item') this.itemPreview?.setItem(itemOf(result));
    if (this.variant) this.variantText?.setText(`${getItem(this.variant.itemId).name}. ${variantDescription(this.variant)}`);
  }

  private selectCube(type: CubeType) {
    if (this.done || this.holdingBlock) return;
    this.activeCube = type;
    this.onBrushChanged();
    this.updateGuide();
  }

  private chooseVariant(v: BlueprintVariant) {
    const bp = this.bp;
    if (!bp || !('variants' in bp) || this.done || this.holdingBlock) return;
    const ingredient = this.variantIngredient(bp, v)?.[0];
    if (!ingredient || (v !== this.variant && this.variantPlaced(bp))) return;
    if (v !== this.variant) {
      this.variant = v;
      this.registry.set(VARIANT_KEY(bp.id), v.key);
      this.updateItemPreview(bp);
    }
    this.selectCube(ingredient);
    this.refresh();
  }

  private variantPlaced(bp: VariantBlueprint) {
    if (bp.kind === 'gem') return this.placed.size > 0;
    return Array.from(this.placed).some(i => bp.blocks[i].tinted);
  }

  private recipe() {
    if (!this.bp) return null;
    return this.bp.kind === 'character' ? this.counts ?? null : craftRecipe(this.bp, this.variant?.key);
  }

  private enough() {
    return maxCraftCount(store.state, this.recipe()) > 0;
  }

  /** Сколько кубов ещё не распределено по характеристикам (только персонаж). */
  private unallocated() {
    return this.isChar() && this.counts ? this.bp!.blocks.length - totalCount(this.counts) : 0;
  }

  private refresh() {
    const bp = this.bp;
    if (!bp) return;
    const cost = craftCost(bp);
    const recipe = this.recipe();
    const shortage = !this.done && recipe ? craftShortage(store.state, recipe) : '';
    const potion = bp.kind === 'potion';
    this.costText.setText(potion ? `${craftYield(bp)} шт. за ${cost} куб.` : `${cost} куб.`)
      .setColor(shortage ? this.screenPalette.lose : this.screenPalette.ink);
    this.progress.set(this.placed.size, cost);
    const left = this.unallocated();
    const ready = this.placed.size === cost;
    const idle = !this.done && !this.holdingBlock;
    if (!this.done) {
      const lockedVariant = 'variants' in bp && this.variant && this.variantPlaced(bp)
        ? this.variantIngredient(bp, this.variant)?.[0] : undefined;
      this.stage?.cubes.setStocks(store.state, recipe, {
        placed: this.placedCubes(bp), canPick: type => !lockedVariant || type === lockedVariant || type === 'glass',
      });
      const brush = this.allocator?.currentBrush;
      if (brush && !this.canUseBrush(brush)) this.allocator?.setBrush(null);
    }
    this.resetBtn.setEnabled(this.placed.size > 0 && idle);
    this.createBtn?.setEnabled(ready && idle && this.enough());
    this.statusHint.setText(
      shortage
        ? `Не хватает: ${shortage}`
        : left > 0 ? `Распредели ещё ${left} куб. по характеристикам` : '',
    );
    this.updateGuide();
  }

  private updateGuide() {
    const state = store.state;
    const bp = this.bp;
    const stage = this.stage;
    const active = !this.done && bp && stage && practiceModuleActive(state, 'craft') && bp.id === practiceBlueprintId(state);
    const recipe = this.recipe();
    const shortage = active && recipe ? craftShortage(state, recipe) : '';
    const first = active ? this.open.values().next().value : undefined;
    const firstCube = first === undefined ? undefined : this.itemMaterial(bp!, first);
    const step = !active ? '' : shortage ? `short-${shortage}` : this.placed.size ? 'building'
      : this.activeCube === firstCube ? 'first-place' : 'first-pick';
    if (step === this.guideStep) return;
    this.guideStep = step;
    this.guide?.destroy();
    this.guide = undefined;
    if (!active) return;
    if (shortage) {
      this.guide = practiceGuide(this, 'craft', {
        message: `Не хватает: ${shortage}. Пройди обычную серию арены за кубы и вернись к этому чертежу.`,
        targets: () => [this.costText.getBounds()],
        nextLabel: 'В лобби', onNext: () => this.go(SCENE.menu),
      });
    } else if (!this.placed.size && firstCube) {
      this.guide = practiceGuide(this, 'craft', {
        panels: [
          { id: 'craft.model', message: 'Контур показывает готовую модель. Подсвеченное место доступно для установки детали.',
            targets: () => [stage.modelArea()] },
          { id: 'craft.rotate', message: 'Поверни модель стрелками или перетащи её в сторону, чтобы увидеть места с другой стороны.',
            targets: () => stage.rotationAreas() },
        ],
        message: step === 'first-pick' ? `Выбери «${CUBES[firstCube].name}» над моделью.`
          : 'Нажми на подсвеченное место, чтобы поставить первую деталь.',
        targets: () => {
          if (step === 'first-place') return Array.from(this.open, index => stage.blockArea(index));
          const slot = stage.cubes.choiceArea(firstCube);
          return slot ? [slot] : [];
        },
      });
    } else {
      this.guide = practiceGuide(this, 'craft', {
        message: 'Выбирай подходящие кубы над моделью и ставь их в подсвеченные места. Последний куб завершит сборку.',
        targets: () => [], passive: true,
      });
    }
  }

  private place(i: number, hold = false): (() => void) | undefined {
    if (this.done || this.holdingBlock) return;
    if (this.placed.has(i)) return this.repaint(i, hold);
    if (!this.open.has(i)) return;
    if (!this.isChar()) {
      const type = this.itemMaterial(this.bp!, i);
      if (!type || this.activeCube !== type || itemCount(store.state, cubeItemId(type)) <= (this.placedCubes(this.bp!)[type] ?? 0)) return;
    } else {
      const brush = this.allocator!.currentBrush;
      if (brush) {
        if (!this.canUseBrush(brush)) return;
        // цвет выбран вручную — куб этим цветом, ползунки подстраиваются
        const next = countsAfterPaint(this.counts!, this.assigned, brush, this.bp!.blocks.length);
        if (!next) {
          this.cameras.main.shake(120, 0.003);
          return;
        }
        this.assigned.set(i, brush);
        this.setCounts(next);
      } else {
        const s = this.nextBrush();
        if (!s) {
          const left = this.unallocated();
          if (left > 0) this.statusHint.setText(`Распредели ещё ${left} куб. по характеристикам`);
          this.statusHint.setColor(this.screenPalette.lose);
          this.time.delayedCall(1200, () => this.statusHint.setColor(this.screenPalette.inkQuiet));
          this.cameras.main.shake(120, 0.003);
          return;
        }
        this.assigned.set(i, s);
      }
      this.allocator!.refresh();
    }
    this.addBlock(i);
    return this.finishBlockChange(i, hold, () => {
      if (this.placed.size === this.bp!.blocks.length && !this.isChar()) this.finish();
    });
  }

  private finishBlockChange(i: number, hold: boolean, complete?: () => void) {
    const refresh = () => this.editChar ? this.refreshEdit() : this.refresh();
    if (hold) {
      this.holdingBlock = true;
      const release = this.stage!.pressBlock(i);
      refresh();
      return () => {
        this.holdingBlock = false;
        release();
        refresh();
        complete?.();
      };
    }
    this.stage!.placementFeedback(i);
    refresh();
    complete?.();
  }

  private addBlock(i: number) {
    this.placed.add(i);
    this.updateOpen();
    this.view?.setLookOf(this.lookOf);
    this.onBrushChanged();
  }

  /** Цвет выбран вручную: клик по поставленному кубу перекрашивает его, квота переходит к новой характеристике. */
  private repaint(i: number, hold: boolean) {
    const brush = this.allocator?.currentBrush;
    const old = this.assigned.get(i);
    if (!this.isChar() || !brush || !old || old === brush || !this.canUseBrush(brush)) return;
    this.assigned.set(i, brush);
    this.setCounts(countsAfterRepaint(this.counts!, old, brush));
    this.onBrushChanged();
    return this.finishBlockChange(i, hold);
  }

  private setCounts(c: StatCounts) {
    this.counts = c;
    this.allocator?.setCounts(c);
  }

  private onBrushChanged() {
    const brush = this.allocator?.currentBrush;
    this.stage?.cubes.setSelected(this.editChar ? brush ?? null : this.isChar() ? this.nextBrush() : this.activeCube);
    this.stage?.hint.setText(
      this.editChar
        ? brush
          ? `${STAT_LABEL[brush]} · перекрасить куб или заполнить пустое место`
          : 'Нажми на куб, чтобы убрать его, или на пустое место, чтобы вернуть'
        : this.isChar() && this.placed.size === this.bp?.blocks.length
          ? 'Выбери цвет и нажми на куб, чтобы его перекрасить'
          : this.isChar() || this.activeCube
            ? 'Нажми на подсвеченное место, чтобы поставить куб'
            : 'Выбери куб над моделью',
    );
    this.view?.redraw();
  }

  private resetPlacement() {
    this.placed.clear();
    this.assigned.clear();
    this.updateOpen();
    this.allocator?.refresh();
    this.view?.setLookOf(this.lookOf);
    if (this.isChar()) this.onBrushChanged();
    this.refresh();
  }

  private isPracticeWeapon(bp: Blueprint) {
    const state = store.state;
    return bp.kind === 'weapon' && (practiceModuleActive(state, 'craft') || practiceModuleActive(state, 'assembly'))
      && bp.id === practiceBlueprintId(state);
  }

  private compareWeapons(charUid: string) {
    this.go(SCENE.characters, { charUid, practiceModule: 'assembly' } satisfies CharactersSceneData);
  }

  private async finish() {
    const bp = this.bp;
    if (!bp || this.done || this.holdingBlock || this.placed.size !== bp.blocks.length) return;
    const blockStats = this.isChar() ? bp.blocks.map((_, i) => this.assigned.get(i)!) : undefined;
    const args = { blueprintId: bp.id, manual: true, variantKey: this.variant?.key, blockStats };
    const opts = { ...args, maxStack: store.maxStack };
    const before = store.state;
    const result = craftResult(bp, opts.variantKey);
    const practice = this.isPracticeWeapon(bp);
    this.done = true;
    this.createBtn?.setEnabled(false);
    this.updateGuide();
    const confirmed = result && (practice ? await practiceRequest(this, 'craft', args) : store.act('craft', args));
    if (!this.scene.isActive()) return;
    if (!result || !confirmed) {
      this.done = false;
      if (practice) {
        // Запрос мог уступить место параллельному действию. Повторную сборку запускает игрок.
        this.resetPlacement();
        return;
      }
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
    this.stage?.cubes.setStocks(store.state, this.recipe());
    this.cameras.main.flash(180, 255, 236, 180);
    if (result.kind === 'character') {
      const character = store.state.characters[before.characters.length];
      const openCharacter = () => this.go(SCENE.characters, { charUid: character?.uid } satisfies CharactersSceneData);
      if (character) this.askCharacterName(character, openCharacter);
      else openCharacter();
    } else {
      const previous = new Set(before.inventory.map((entry) => entry.uid));
      const created = store.state.inventory.find((entry) => entry.itemId === result.itemId && !previous.has(entry.uid));
      this.time.delayedCall(250, () => this.showItemResult(result.itemId, craftYield(bp), practice, result.level, created?.uid));
    }
  }

  private askCharacterName(character: CharacterState, onDone: () => void) {
    const modal = new Modal(this, { title: 'Имя персонажа', width: 500, height: 250, onClose: onDone });
    const c = modal.card.content;
    const w = modal.card.innerW;
    const next = () => modal.close();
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
    if (this.holdingBlock) return;
    if (this.editChar) return this.go(SCENE.characters, { charUid: this.editChar.uid } satisfies CharactersSceneData);
    if (this.pickerCharUid) return this.go(SCENE.characters, { charUid: this.pickerCharUid } satisfies CharactersSceneData);
    this.go(SCENE.blueprints);
  }

  private createEdit(charUid: string) {
    const c = store.state.characters.find((x) => x.uid === charUid);
    if (!c || !hasBlueprint(c.blueprintId) || editLocked(store.state, charUid)) return this.go(SCENE.characters, (c ? { charUid } : {}) satisfies CharactersSceneData);
    const bp = getBlueprint(c.blueprintId);
    this.bp = bp;
    this.blueprintId = bp.id;
    this.editChar = c;
    this.adj = adjacency(bp.blocks);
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
    c.add(text(this, 0, 0, `ПЕРСОНАЖ · ${bp.blocks.length} КУБ.`, { size: 12, color: this.screenPalette.inkQuiet, letterSpacing: 1 }));
    this.costText = text(this, 0, 20, '', { surface: this.contentSurface, kind: 'mono', size: 15, weight: 700 });
    c.add(this.costText);
    let y = 50;
    c.add(dottedLine(this, 0, y, w, this.screenPalette.divider));
    this.allocator = new StatAllocator(this, 0, y + 8, w, {
      surface: this.contentSurface,
      total: bp.blocks.length,
      initial: cellCounts(this.cells),
      // ниже разбитых кубов характеристики ползунок не опускается
      minOf: (s) => [...this.locked].filter((i) => this.orig[i] === s).length,
      onChange: (v) => {
        if (this.holdingBlock || this.done) {
          this.allocator?.setCounts(cellCounts(this.cells));
          return;
        }
        this.setEditCells(rebalanceCells(bp.blocks, this.orig, this.cells, this.locked, v, COMBAT.layout.autoBuild));
      },
      onBrush: () => this.onBrushChanged(),
    });
    c.add(this.allocator);
    y += 8 + 22 + 6 * 32 + 6;
    c.add(dottedLine(this, 0, y, w, this.screenPalette.divider));
    this.deltaText = text(this, 0, y + 8, '', { surface: this.contentSurface, size: 13, wrap: w });
    this.deltaText.setLineSpacing(3);
    c.add(this.deltaText);
    this.statusHint = text(this, 0, y + 42, '', { size: 12, color: this.screenPalette.inkQuiet, wrap: w });
    c.add(this.statusHint);
    const by = panel.innerH - 74;
    this.confirmBtn = new Button(this, w / 2, by, 'Подтвердить', {
      width: w, height: 52, size: 20, edgeShine: true, onClick: () => this.confirmEdit(),
    });
    this.resetBtn = new Button(this, w / 4 - 4, by + 54, 'Сбросить', { variant: 'beige', width: w / 2 - 8, height: 40, size: 18, onClick: () => this.resetEdit() });
    const cancel = new Button(this, (3 * w) / 4 + 4, by + 54, 'Отмена', { variant: 'beige', width: w / 2 - 8, height: 40, size: 18, onClick: () => this.back() });
    c.add([this.confirmBtn, this.resetBtn, cancel]);
  }

  /** Клик по модели: кисть — перекрасить / поставить этим цветом; «убрать» — убрать куб / вернуть исходный. */
  private editClick(i: number, hold: boolean) {
    if (this.done || this.holdingBlock) return;
    if (this.locked.has(i)) {
      if (hold) return;
      this.statusHint.setText('Разбитый куб не меняется — сначала почини его.').setColor(this.screenPalette.lose);
      this.time.delayedCall(1400, () => this.refreshEdit());
      return;
    }
    const brush = this.allocator?.currentBrush ?? null;
    const cur = this.cells[i];
    const next = brush ?? (cur ? null : this.orig[i]);
    if (next === cur || (hold && !next)) return;
    this.cells[i] = next;
    this.updateEditModel();
    if (next) return this.finishBlockChange(i, hold);
    this.refreshEdit();
  }

  private setEditCells(cells: Cells) {
    const before = this.cells;
    this.cells = cells;
    this.updateEditModel();
    cells.forEach((stat, i) => {
      if (stat && stat !== before[i]) {
        this.stage!.placementFeedback(i, (other) => Boolean(before[other]) && this.lookOf(other) === 'solid');
      }
    });
    this.refreshEdit();
  }

  private updateEditModel() {
    this.allocator?.setCounts(cellCounts(this.cells));
    this.view?.setLookOf(this.lookOf);
  }

  private resetEdit() {
    if (this.holdingBlock || this.done) return;
    this.cells = [...this.orig];
    this.updateEditModel();
    this.refreshEdit();
  }

  private refreshEdit() {
    if (!this.editChar || !this.costText) return;
    const holes = this.cells.filter((x) => !x).length;
    const changed = editChanges(this.orig, this.cells);
    const cost = editCost(this.orig, this.cells);
    const recipe = editRecipe(this.orig, this.cells);
    const shortage = craftShortage(store.state, recipe);
    this.stage?.cubes.setStocks(store.state, recipe);
    this.costText.setText(cost ? `Цена ${cost} куб.` : 'Цена 0 куб.').setColor(shortage ? this.screenPalette.lose : this.screenPalette.ink);
    const delta = editDelta(this.orig, this.cells);
    const changes = delta.map(([s, d]) => `${STAT_SHORT[s]} ${d > 0 ? '+' : '−'}${Math.abs(d)}`).join(' · ');
    this.deltaText?.setText(changed || holes ? `Изменено кубов: ${changed}${changes ? `\n${changes}` : ''}` : 'Без изменений');
    this.statusHint
      .setText(
        holes
          ? `Пустых мест: ${holes} — поставь кубы (клик по месту или ползунок вверх).`
          : shortage
            ? `Не хватает: ${shortage}`
            : changed
              ? 'Подтверди, чтобы сохранить изменения.'
              : 'Ползунок влево убирает кубы, вправо заполняет пустые места.',
      )
      .setColor(holes || shortage ? this.screenPalette.lose : this.screenPalette.inkQuiet);
    this.confirmBtn?.setCaption(cost ? `Подтвердить · ${cost} куб.` : 'Подтвердить');
    const idle = !this.holdingBlock && !this.done;
    this.confirmBtn?.setEnabled(idle && !holes && changed > 0 && !shortage);
    this.resetBtn.setEnabled(idle && (changed > 0 || holes > 0));
  }

  private confirmEdit() {
    const c = this.editChar;
    if (!c || this.holdingBlock || this.done) return;
    this.done = store.act('editCharacter', c.uid, [...this.cells]);
    this.refreshEdit();
    if (!this.done) {
      this.statusHint.setText('Не удалось сохранить изменения.').setColor(this.screenPalette.lose);
      return;
    }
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

  private showItemResult(itemId: string, pieces: number, practice: boolean, level?: number, entryUid?: string) {
    const bp = this.bp!;
    const item = itemOf({ itemId, level });
    const toChars = (charUid?: string) => this.go(SCENE.characters, (charUid ? { charUid } : {}) satisfies CharactersSceneData);
    const target = this.craftTarget;
    const fit = target ? targetFit(store.state, target, item) : null;
    let action = item.kind === 'gem'
      ? { label: 'Инвентарь', run: () => this.go(SCENE.inventory) }
      : { label: 'Персонаж', run: () => toChars(target?.charUid ?? this.pickerCharUid) };
    const recipe = practice ? this.recipe() : null;
    const notes = recipe ? [`Списано: ${cubeList(recipe)}.`] : [];
    if (target && fit === 'ok') {
      action = {
        label: 'consumableCell' in target ? 'В ячейку' : 'bagCell' in target ? 'В рюкзак' : 'Надеть',
        run: () => {
          const next = applyTarget(store.state, target, itemId, entryUid);
          if (next) store.act('craftToTarget', target, itemId, entryUid);
          this.setCraftTarget(null);
          toChars(target.charUid);
        },
      };
      notes.push(targetLabel(store.state, target)!);
    } else if (target && fit) {
      notes.push(`${fit} (${targetLabel(store.state, target)}).`);
    }
    const { modal, primary } = craftResultModal(this, {
      item, pieces, action, note: notes.join('\n'), onClose: () => this.back(),
    });
    if (!practice || !comparisonFighter(store.state, bp)) return;
    this.watch(state => {
      const fighter = comparisonFighter(state, bp);
      primary.setCaption(fighter ? 'Сравнить оружие' : action.label)
        .setOnClick(fighter ? () => this.compareWeapons(fighter.uid) : action.run);
    });
    this.guide = practiceGuide(this, 'assembly', {
      message: 'Оружие готово. Перейди к Варану, чтобы сравнить его с мечом.',
      targets: () => [modal.card.getBounds()], passive: true,
    });
  }
}
