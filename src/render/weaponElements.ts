import type { BlockGeometry, EffectId } from '../data/types';

export type ElementEffect = Exclude<EffectId, 'shield'>;
export type FireSource = 'block' | 'group' | 'weapon';

export const WEAPON_POISON_DRIP_MS = 620;
export const FIRE_MOTE_COLORS = [0xff5418, 0xffa329, 0xffdf55] as const;
export const FIRE_SMOKE_COLOR = 0x171719;
export const SINGLE_BURN_PARTICLE_SCALE = 0.76;

export function weaponFireParticleScale(sample: number) {
  if (sample < 0.48) return 0.52;
  return sample < 0.90 ? 0.87 : 1.24;
}

export interface WeaponElementMount {
  effects: ElementEffect[];
  ice: boolean;
}

/** Белая сталь в моделях оружия. */
export function isWeaponSteel(block: BlockGeometry): boolean {
  return block.color === '#f2f2f2';
}

/** Размещаем источники стихий и кристаллы на белых стальных деталях. */
export function weaponElements(blocks: readonly BlockGeometry[], effects: readonly EffectId[] = []): Map<number, WeaponElementMount> {
  const ice = effects.includes('freeze');
  const continuous = [...new Set(effects.filter((effect) => effect === 'burn' || effect === 'poison'))];
  const mounts = new Map<number, WeaponElementMount>();
  if (!ice && !continuous.length) return mounts;
  const blade = blocks.flatMap((block, index) => isWeaponSteel(block) ? [{ index, y: block.pos[1] }] : []).sort((a, b) => a.y - b.y);
  for (const [order, { index }] of blade.entries()) {
    const emitters: ElementEffect[] = [...continuous];
    // Кристаллы покрывают всю сталь, а снежинки и пар идут с концов.
    if (ice && (order === 0 || order === blade.length - 1)) emitters.push('freeze');
    mounts.set(index, { effects: emitters, ice });
  }
  return mounts;
}
