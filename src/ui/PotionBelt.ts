import type Phaser from 'phaser';
import { canDrinkPotion, potionEffect, potionInCell } from '../core/arena';
import { CONSUMABLE_SLOTS, type CharacterState } from '../core/state';
import type { PotionItem, Stat } from '../data/types';
import { store } from '../game/store';
import { createItemIcon } from './ItemIcon';
import { Slot, type SlotOpts } from './Slot';
import { Tooltip } from './Tooltip';

export const CONSUMABLE_SLOT_SIZE = 58;
export const potionBeltWidth = (size = 54, gap = 8) => CONSUMABLE_SLOTS * (size + gap) - gap;
export const potionBeltHeight = (size = 54) => size + 8;
export const POTION_BELT_HEIGHT = potionBeltHeight();

export function consumableSlot(scene: Phaser.Scene, x: number, y: number, opts: Pick<SlotOpts, 'size' | 'tooltip' | 'onClick'> & {
  potion: { item: PotionItem; entry: { count: number } } | null;
  selected?: boolean;
}) {
  const { potion, selected, size = CONSUMABLE_SLOT_SIZE, tooltip, onClick } = opts;
  const slot = new Slot(scene, x, y, { size, alternate: true, tooltip, onClick });
  if (potion) slot.setContent(createItemIcon(scene, potion.item, size - 10), potion.entry.count);
  return slot.setSelected(!!selected);
}

interface PotionBeltOptions {
  size?: number;
  onDrink?: (stat: Stat) => void;
  onButton?: (stat: Stat, hit: Phaser.GameObjects.Zone) => void;
  playerStore?: typeof store;
}

/** Ячейки расходников для применения зелий между боями. */
export function potionBelt(scene: Phaser.Scene, c: CharacterState, x: number, y: number, onChange?: () => void, opts: PotionBeltOptions = {}): Phaser.GameObjects.Container {
  const size = opts.size ?? 54;
  const out = scene.add.container(x, y);
  c.consumables.forEach((_, cell) => {
    const potion = potionInCell(c, cell);
    const heal = potionEffect(c, cell);
    const slot = consumableSlot(scene, size / 2 + cell * (size + 8), size / 2, {
      size, potion,
      tooltip: () => potion ? {
        title: potion.item.name,
        rows: [['В стаке', `${potion.entry.count}/${potion.item.maxStack}`], ['За одно зелье', `до ${potion.item.restoreAmount} куб.`]],
        note: heal > 0 ? `Клик — выпить и восстановить ${heal} куб.` : 'Кубы этой характеристики целы.',
      } : { title: `Расходники · ячейка ${cell + 1}`, note: 'Выбери расходник на экране персонажа.' },
      onClick: potion && (opts.onDrink || (heal > 0 && canDrinkPotion((opts.playerStore ?? store).state, c.uid))) ? () => {
        Tooltip.for(scene).hide();
        if (opts.onDrink) opts.onDrink(potion.item.restoreStat);
        else (opts.playerStore ?? store).act('drinkPotionAt', c.uid, cell);
        onChange?.();
      } : undefined,
    });
    out.add(slot);
    if (potion) opts.onButton?.(potion.item.restoreStat, slot.hit);
  });
  return out;
}
