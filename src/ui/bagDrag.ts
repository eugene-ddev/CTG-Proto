import Phaser from 'phaser';
import { equipFromBag, stowToBagCell } from '../core/arena';
import { moveInBag } from '../core/character';
import type { Store } from '../game/store';
import { setDragging } from './dragGuard';
import type { Item } from '../data/types';
import { createItemIcon } from './ItemIcon';
import type { Slot } from './Slot';
import { Tooltip } from './Tooltip';
import { DEPTH } from './theme';

/**
 * Перетаскивание предметов между ячейками (рюкзак): тянешь занятую ячейку, отпускаешь над другой.
 * slots — ячейки по порядку, items — что в них (null — пусто, не тянется), iconSize — размер иконки-призрака.
 * targets — куда можно бросить (по умолчанию те же ячейки); onDrop получает индекс в targets.
 * canDrop — проверка совместимости для подсветки цели и отпускания.
 * Клик по ячейке работает как раньше: жест начинается только после сдвига на несколько пикселей.
 */
export function enableSlotDrag(
  scene: Phaser.Scene,
  slots: Slot[],
  items: ReadonlyArray<Item | null>,
  iconSize: number,
  onDrop: (from: number, to: number) => void,
  targets: Slot[] = slots,
  canDrop?: (from: number, to: number) => boolean,
) {
  const same = targets === slots;
  scene.input.dragDistanceThreshold = Math.max(scene.input.dragDistanceThreshold, 6);
  const under = ({ x, y }: Phaser.Math.Vector2) => targets.findIndex((s) => s.active && s.hit.getBounds().contains(x, y));

  slots.forEach((slot, from) => {
    let ghost: Phaser.GameObjects.Container | null = null;
    let target = -1;
    const valid = (to: number) => to >= 0 && !(same && to === from) && (canDrop?.(from, to) ?? true);
    const mark = (k: number) => {
      if (k === target) return;
      if (target >= 0 && targets[target]?.active) targets[target].setDropTarget(false);
      target = k;
      if (valid(k)) targets[k].setDropTarget(true);
    };
    const cleanup = () => {
      mark(-1);
      ghost?.destroy();
      ghost = null;
      if (slot.active) slot.setAlpha(1);
      scene.time.delayedCall(0, () => setDragging(scene, false));
    };

    const item = items[from];
    if (!item) return;
    slot.hit.on('dragstart', () => {
      const ic = createItemIcon(scene, item, iconSize);
      setDragging(scene, true);
      Tooltip.for(scene).hide();
      ghost = scene.add.container(0, 0, [ic]).setDepth(DEPTH.tooltip - 1).setAlpha(0.85);
      slot.setAlpha(0.45);
    });
    slot.hit.on('drag', (p: Phaser.Input.Pointer) => {
      if (!ghost) return;
      const world = scene.cameras.main.getWorldPoint(p.x, p.y);
      ghost.setPosition(world.x, world.y);
      mark(under(world));
    });
    slot.hit.on('dragend', (p: Phaser.Input.Pointer) => {
      if (!ghost) return;
      const to = under(scene.cameras.main.getWorldPoint(p.x, p.y));
      cleanup();
      if (valid(to)) onDrop(from, to);
    });
    slot.once(Phaser.GameObjects.Events.DESTROY, () => ghost?.destroy());
    scene.input.setDraggable(slot.hit, true);
  });
}

interface RucksackDragCell {
  cell: Slot;
  item: Item | null;
}

/** Перетаскивание в окне рюкзака, в том числе между ячейками и руками. */
export function enableRucksackDrag(
  scene: Phaser.Scene, store: Store, uid: string,
  hands: Array<RucksackDragCell & { ref: number }>, bag: RucksackDragCell[], iconSize: number,
  onMove: () => void,
) {
  const cells = [...hands, ...bag];
  const slots = cells.map(({ cell }) => cell);
  const move = (from: number, to: number, dry: boolean) => {
    const fromHand = hands[from];
    const toHand = hands[to];
    if (fromHand && toHand) return false;
    const state = store.state;
    const fromCell = from - hands.length;
    const toCell = to - hands.length;
    if (fromHand) return dry ? !!stowToBagCell(state, uid, fromHand.ref, toCell) : store.act('stowToBagCell', uid, fromHand.ref, toCell);
    if (toHand) return dry ? !!equipFromBag(state, uid, fromCell, toHand.ref) : store.act('equipFromBag', uid, fromCell, toHand.ref);
    return dry ? !!moveInBag(state, uid, fromCell, toCell) : store.act('moveInBag', uid, fromCell, toCell);
  };
  enableSlotDrag(scene, slots, cells.map(({ item }) => item), iconSize, (from, to) => {
    onMove();
    move(from, to, false);
  }, slots, (from, to) => move(from, to, true));
}
