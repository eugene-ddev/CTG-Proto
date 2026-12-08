import { COMBAT, equipmentAbility } from '../data/catalog';
import { MAX_ARTIFACT_LEVEL } from '../data/artifacts';
import { artifactUpgradeText, weaponPerkText } from '../data/labels';
import type { Item } from '../data/types';
import { perkOf } from '../core/battle';
import type { TooltipContent } from './Tooltip';

/**
 * Описание прокачки оружия — тултип под зажатым Alt: каждый уровень — подпись, схема удара кубами и что он даёт;
 * взятые уровни тёмные, ещё не взятые бледнее (как блок «Прокачка» в карточке предмета).
 */
export function upgradeTip(item: Item | null | undefined): TooltipContent | undefined {
  if (!item) return undefined;
  if (item.kind === 'artifact' && item.artifact) {
    const artifact = item.artifact;
    const levels = Array.from({ length: MAX_ARTIFACT_LEVEL }, (_, i) => ({
      label: `Уровень ${i + 1}`, desc: artifactUpgradeText(artifact, i + 1), on: i < item.itemLevel,
      icon: { ...item, itemLevel: i + 1 },
    }));
    return { title: `${item.name} · прокачка`, levels };
  }
  if (item.kind !== 'weapon') return undefined;
  const { max } = COMBAT.weaponLevels;
  const pattern = item.pattern ?? 'carry';
  const cur = Math.min(item.itemLevel, max);
  const levels: NonNullable<TooltipContent['levels']> = [];
  const hasStaminaUpgrade = COMBAT.weaponLevels.perks[item.id]?.some((perk) => perk.staminaCost !== undefined);
  for (let lvl = 1; lvl <= max; lvl++) {
    const atLevel = { ...item, itemLevel: lvl };
    const cost = hasStaminaUpgrade ? ` · расход выносливости ${equipmentAbility(atLevel).staminaCost}` : '';
    const desc = weaponPerkText(item.id, pattern, lvl) + cost;
    levels.push({ label: `Уровень ${lvl}`, desc: desc.charAt(0).toUpperCase() + desc.slice(1), on: lvl <= cur, pattern, perk: perkOf({ id: item.id, itemLevel: lvl }) });
  }
  return { title: `${item.name} · прокачка`, levels };
}

/** Схема удара оружия для тултипа: перк текущего уровня и описание (база + что даёт уровень). */
export function strikeOf(item: Item): TooltipContent['strike'] | undefined {
  if (item.kind !== 'weapon') return undefined;
  const pattern = item.pattern ?? 'carry';
  const lvl = Math.min(item.itemLevel, COMBAT.weaponLevels.max);
  const desc = weaponPerkText(item.id, pattern, lvl);
  return { pattern, perk: perkOf(item), desc: `${desc.charAt(0).toUpperCase()}${desc.slice(1)}.` };
}

/**
 * Добавить к тултипу предмета Alt-вариант с прокачкой и схему удара кубами (только у оружия);
 * строка «Удар» текстом убирается — её заменяет схема.
 */
export function withUpgrade<T extends TooltipContent>(content: T, item: Item | null | undefined): T {
  const alt = upgradeTip(item);
  if (!alt || !item) return content;
  return { ...content, rows: content.rows?.filter(([label]) => label !== 'Удар'), strike: strikeOf(item), alt, altLabel: 'прокачка' };
}
