import Phaser from 'phaser';
import { itemCount, type PlayerState } from '../core/state';
import { CUBES, type CubeAmounts } from '../data/cubes';
import type { CubeType } from '../data/types';
import { cubeItemIcon } from './ItemIcon';
import { panel } from './Panel';
import { Slot } from './Slot';
import { text } from './text';
import { WOOD_COLOR } from './theme';

const CELL_WIDTH = 100;
const SLOT_SIZE = 52;
const PADDING_Y = 14;
const SLOT_Y = PADDING_Y + SLOT_SIZE / 2;
const LABEL_Y = PADDING_Y + SLOT_SIZE + 10;
const COUNT_Y = LABEL_Y + 16;
export const CRAFT_CUBE_PANEL_HEIGHT = COUNT_Y + 8 + PADDING_Y;

export interface CraftCubeOption {
  type: CubeType;
  label?: string;
  /** Цвет в модели может отличаться от цвета иконки инвентаря. */
  color?: number;
  minStock?: number;
  onPick?: () => void;
}

/** Кубы чертежа с запасом и выбором цвета для ручной сборки. */
export class CraftCubePanel extends Phaser.GameObjects.Container {
  private readonly cells: Array<{
    type: CubeType;
    slot: Slot;
    count: Phaser.GameObjects.Text;
    available: number;
    need: number;
    minStock: number;
  }> = [];

  constructor(scene: Phaser.Scene, x: number, y: number, options: readonly CraftCubeOption[]) {
    super(scene, x, y);
    const width = options.length * CELL_WIDTH + 24;
    this.add(panel(scene, -width / 2, 0, width, CRAFT_CUBE_PANEL_HEIGHT, 'leather'));
    options.forEach(({ type, color, label, minStock = 0, onPick }, index) => {
      const item = CUBES[type];
      const x = (index - (options.length - 1) / 2) * CELL_WIDTH;
      const slot = new Slot(scene, x, SLOT_Y, {
        size: SLOT_SIZE,
        onClick: onPick,
        tooltip: () => ({ title: item.name, rows: [['Доступно', String(cell.available)], ['В рецепте', String(cell.need)]] }),
      });
      slot.setContent(cubeItemIcon(scene, item, 40, color));
      const count = text(scene, x, COUNT_Y, '', { kind: 'mono', size: 12, weight: 700 }).setOrigin(0.5);
      const cell = { type, slot, count, available: 0, need: 0, minStock };
      this.cells.push(cell);
      this.add([slot, text(scene, x, LABEL_Y, label ?? item.name, { size: 12, color: WOOD_COLOR.light }).setOrigin(0.5), count]);
    });
    this.setSize(width, CRAFT_CUBE_PANEL_HEIGHT);
    scene.add.existing(this);
  }

  setStocks(state: Pick<PlayerState, 'inventory'>, recipe: CubeAmounts | null,
    { placed, canPick }: { placed?: CubeAmounts; canPick?: (type: CubeType) => boolean } = {}) {
    for (const cell of this.cells) {
      const have = itemCount(state, CUBES[cell.type].id);
      cell.need = Math.max(recipe?.[cell.type] ?? 0, cell.minStock);
      cell.available = Math.max(0, have - (placed?.[cell.type] ?? 0));
      const short = placed !== undefined && (cell.available < 1 || have < cell.minStock);
      cell.slot.setEnabled(!short && (canPick?.(cell.type) ?? true));
      cell.count.setText(String(cell.available)).setColor(short || have < cell.need ? '#ff9290' : WOOD_COLOR.lightQuiet);
    }
  }

  setSelected(type: CubeType | null) {
    for (const cell of this.cells) cell.slot.setSelected(cell.type === type);
  }

  choiceArea(type: CubeType) {
    return this.cells.find(cell => cell.type === type)?.slot.hit.getBounds();
  }
}
