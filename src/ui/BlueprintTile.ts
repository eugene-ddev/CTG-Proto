import Phaser from 'phaser';
import { itemOf } from '../core/character';
import { UNLOCK_COST, craftRecipe, craftYield, maxCraftCount } from '../core/craft';
import { itemCount, type PlayerState } from '../core/state';
import { blueprintCost } from '../data/catalog';
import { cubeItemId } from '../data/cubes';
import { STAT_LABEL, blueprintSummary, itemRows } from '../data/labels';
import { STATS, type Blueprint } from '../data/types';
import { recipeRows } from './CubeRecipe';
import { isDragRelease } from './dragGuard';
import { panel } from './Panel';
import { text } from './text';
import { WOOD_COLOR as COLOR } from './theme';
import { attachTooltip, type TooltipContent } from './Tooltip';
import { withUpgrade } from './upgradeTip';
import { voxelIcon } from './VoxelIcon';

function blueprintRecipes(bp: Exclude<Blueprint, { kind: 'character' }>) {
  if ('variants' in bp) return bp.variants.map((v) => craftRecipe(bp, v.key));
  return [craftRecipe(bp)];
}

export function canAffordBlueprint(bp: Blueprint, state: PlayerState) {
  if (bp.kind === 'character') {
    const available = STATS.reduce((total, stat) => total + itemCount(state, cubeItemId(stat)), 0);
    return available >= blueprintCost(bp);
  }
  return blueprintRecipes(bp).some((recipe) => maxCraftCount(state, recipe) > 0);
}

export function blueprintTooltip(bp: Blueprint, locked: boolean): TooltipContent {
  const cost = blueprintCost(bp);
  const unlockNote = `Чертёж закрыт. Открывается чистым пергаментом (нужно ${UNLOCK_COST}) — он выпадает за серию арены.`;
  if (bp.kind === 'character') {
    const base = STATS.filter((stat) => bp.baseStats[stat] > 0).map((stat) => `${STAT_LABEL[stat]} ${bp.baseStats[stat]}`);
    const selectionNote = 'Тип куба для каждого блока выбирается при сборке персонажа.';
    return {
      title: bp.name,
      rows: [
        ['Блоков', String(cost)],
        ['Категория', String(bp.category)],
        ['Слоты', `${bp.slots.filter((slot) => slot.type === 'Hand').length} руки, ${bp.slots.filter((slot) => slot.type === 'Artifact').length} артефакта`],
      ],
      note: locked ? `${unlockNote} ${selectionNote}` : `Базовые характеристики: ${base.join(', ')}. ${selectionNote}`,
    };
  }

  const recipes = blueprintRecipes(bp);
  const primary = recipes[0];
  let composition = primary ? recipeRows(primary) : [];
  if (bp.kind === 'potion') {
    composition = composition.filter((row) => row[3]?.id === 'cube-glass');
    for (const recipe of recipes) if (recipe) {
      const stat = recipeRows(recipe).find((row) => row[3]?.id !== 'cube-glass');
      if (stat) composition.push(stat);
    }
  }
  if (locked) return { title: bp.name, rows: composition, note: unlockNote };
  if ('variants' in bp) {
    const rows: NonNullable<TooltipContent['rows']> = [['Блоков', String(cost)]];
    if (bp.kind === 'potion') rows.push(
      ['Рецепт', ''], ...composition,
      ['В результате', `${craftYield(bp)} шт.`], ['За одно зелье', `до ${bp.restoreAmount} куб. своей характеристики`],
    );
    else rows.push([bp.variantLabel, bp.variants.map((v) => v.label).join(', ')]);
    return {
      title: bp.name,
      rows,
      note: `${bp.variantLabel} выбирается при сборке, каждый вариант — свой предмет.`,
    };
  }
  const item = itemOf({ itemId: bp.itemId, level: bp.craftLevel });
  return withUpgrade({
    title: item.name,
    rows: [['Рецепт', ''], ...composition, ...itemRows(item).map(({ label, value, color }): [string, string, string | undefined] => [label, value, color])],
    note: item.description,
  }, item);
}

export const BLUEPRINT_TILE_W = 186;
export const BLUEPRINT_TILE_H = 152;

interface BlueprintTileOpts {
  locked: boolean;
  onClick: () => void;
  stack?: number;
  showProgress?: boolean;
  prerequisite?: Blueprint;
}

export const BLUEPRINT_STACK_STEP = 6;

/** Кнопка чертежа с предпросмотром модели и статусом открытия. */
export class BlueprintTile extends Phaser.GameObjects.Container {
  private readonly costText: Phaser.GameObjects.Text;
  private readonly locked: boolean;

  constructor(scene: Phaser.Scene, x: number, y: number, blueprint: Blueprint, opts: BlueprintTileOpts) {
    super(scene, x, y);
    const w = BLUEPRINT_TILE_W;
    const h = BLUEPRINT_TILE_H;
    const inset = 26;
    const nameY = h - 52;
    const stack = Math.min(2, Math.max(0, (opts.stack ?? 1) - 1));
    const offset = stack * BLUEPRINT_STACK_STEP;
    this.locked = opts.locked;
    const cost = blueprintCost(blueprint);
    const available = opts.showProgress && opts.locked && !opts.prerequisite;
    const price = opts.locked ? available ? 'ОТКРЫТЬ' : 'ЗАКРЫТ' : `${cost} куб.`;
    this.costText = text(scene, w - inset, nameY + 3, price, {
      size: 12, weight: 700, color: available ? COLOR.win : opts.locked ? COLOR.lose : COLOR.ink,
    }).setOrigin(1, 0);

    const view = voxelIcon(scene, w / 2, 60, {
      blocks: blueprint.blocks, width: w - 2 * inset, height: 72, maxBlockPx: 24,
      neutral: blueprint.kind === 'character', yaw: blueprint.kind === 'character' ? 180 : 0,
    });
    const name = text(scene, inset, nameY, blueprint.name, { kind: 'display', size: 18 });
    const titleW = w - 2 * inset - this.costText.width - 8;
    if (name.width > titleW) name.setFontSize(Math.floor(18 * titleW / name.width));
    const detail = opts.prerequisite ? `Нужен: ${opts.prerequisite.name}`
      : opts.showProgress && !opts.locked ? `Открыт · ${blueprintSummary(blueprint)}` : blueprintSummary(blueprint);
    const summary = text(scene, inset, nameY + 22, detail, { size: 11, color: COLOR.inkQuiet });
    summary.setScale(Math.min(1, (w - 2 * inset) / summary.width));
    if (opts.locked) {
      view.setAlpha(available ? 0.75 : 0.35);
      if (!available) name.setColor(COLOR.inkQuiet);
    }

    const hover = scene.add.graphics().lineStyle(3, 0x4a2a12, 1).strokeRoundedRect(1, 1, w - 2, h - 2, 8).setVisible(false);
    const hit = scene.add.zone((w + offset) / 2, (h + offset) / 2, w + offset, h + offset).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => hover.setVisible(true)).on('pointerout', () => hover.setVisible(false));
    hit.on('pointerup', () => !isDragRelease(scene) && opts.onClick());
    attachTooltip(hit, () => {
      if (stack) return { title: blueprint.name, note: 'Нажми, чтобы развернуть группу.' };
      const tip = blueprintTooltip(blueprint, opts.locked);
      return opts.prerequisite ? { ...tip, note: `Сначала открой чертёж «${opts.prerequisite.name}».` } : tip;
    });
    for (let layer = stack; layer > 0; layer--) {
      const step = layer * BLUEPRINT_STACK_STEP;
      this.add(panel(scene, step, step, w, h, 'framedParchment'));
    }
    this.add([panel(scene, 0, 0, w, h, 'framedParchment'), view, name, summary, this.costText, hover, hit]);
    this.setSize(w + offset, h + offset);
    scene.add.existing(this);
  }

  setAffordable(affordable: boolean) {
    if (!this.locked) this.costText.setColor(affordable ? COLOR.ink : COLOR.lose);
  }
}
