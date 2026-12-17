import { characterStats } from '../core/character';
import { craftRecipe, craftShortage } from '../core/craft';
import { cubeList } from '../data/cubes';
import { practiceBlueprintId, practiceFighter, practiceModuleActive, practiceWeapons } from '../core/onboardingPractice';
import type { CharacterState, PlayerState } from '../core/state';
import { getBlueprint, getItem } from '../data/catalog';
import { STAT_LABEL_GEN } from '../data/labels';
import type { Blueprint } from '../data/types';

/** Экипировка проверяет базовую характеристику персонажа, включая очки его чертежа. */
export function practiceEquipRequirement(bp: Blueprint, fighter?: CharacterState) {
  if (bp.kind !== 'weapon') return '';
  const item = getItem(bp.itemId);
  if (item.kind !== 'weapon') return '';
  if (!item.minStatRequired) return 'Можно надеть при любых характеристиках.';
  const need = `Чтобы надеть, нужно ${item.minStatRequired} ${STAT_LABEL_GEN[item.scalingStat]}`;
  const model = fighter && getBlueprint(fighter.blueprintId);
  if (!fighter || model?.kind !== 'character') return `${need}.`;
  const have = characterStats(model, fighter.blockStats).base[item.scalingStat];
  return `${need}. У бойца «${fighter.name}» — ${have}.`;
}

export function practiceWeaponTerms(bp: Blueprint, fighter: CharacterState | undefined, state: PlayerState) {
  const recipe = craftRecipe(bp);
  const cost = recipe ? `Сборка — ${cubeList(recipe)}.` : '';
  const shortage = recipe ? craftShortage(state, recipe) : '';
  return [cost, shortage && `Не хватает: ${shortage}.`, practiceEquipRequirement(bp, fighter)].filter(Boolean).join(' ');
}

/** Освоенный чертёж сам по себе ещё не означает, что оружие осталось у Варана. */
export function comparisonFighter(state: PlayerState, bp: Blueprint) {
  if (bp.kind !== 'weapon' || !practiceModuleActive(state, 'assembly') || practiceBlueprintId(state) !== bp.id) return;
  if (practiceWeapons(state).craftedUid) return practiceFighter(state);
}
