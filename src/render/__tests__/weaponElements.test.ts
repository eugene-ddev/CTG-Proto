import { expect, it } from 'vitest';
import { itemModel } from '../../data/catalog';
import { weaponElements, weaponFireParticleScale, type ElementEffect } from '../weaponElements';

it('крупные частицы огня на оружии появляются примерно в одном случае из десяти', () => {
  const sizes = Array.from({ length: 100 }, (_, i) => weaponFireParticleScale((i + 0.5) / 100));
  expect(new Set(sizes).size).toBe(3);
  const largest = Math.max(...sizes);
  expect(sizes.filter((size) => size === largest)).toHaveLength(10);
});

it.each([1, 2, 3])('у молота уровня %i источники стихий и покрытие льдом привязаны к белой стали', (level) => {
  const { blocks } = itemModel('rustyHammer', level)!;
  const elements: ElementEffect[] = ['burn', 'poison', 'freeze'];
  for (const effects of [...elements.map((effect) => [effect]), elements]) {
    const mounts = weaponElements(blocks, effects);
    const emitters = [...mounts].filter(([, mount]) => mount.effects.length);
    expect(emitters.map(([i]) => blocks[i].color)).toEqual(Array(emitters.length).fill('#f2f2f2'));
    expect(new Set(emitters.flatMap(([, mount]) => mount.effects))).toEqual(new Set(effects));
    for (const [i, block] of blocks.entries()) {
      const mount = mounts.get(i);
      const ice = effects.includes('freeze') && block.color === '#f2f2f2';
      expect(mount?.ice ?? false).toBe(ice);
    }
  }
});

it('лёд, яд и огонь покрывают все белые клинья и кубы булавы третьего уровня', () => {
  const { blocks } = itemModel('rustyClub', 3)!;
  const mounts = weaponElements(blocks, ['burn', 'freeze', 'poison']);
  const icyBlocks = blocks.filter((_, i) => mounts.get(i)?.ice);
  const poisonBlocks = blocks.filter((_, i) => mounts.get(i)?.effects.includes('poison'));
  const burningBlocks = blocks.filter((_, i) => mounts.get(i)?.effects.includes('burn'));
  expect(icyBlocks.filter(({ shape }) => shape === 'triangle')).toHaveLength(9);
  expect(icyBlocks).toEqual(blocks.filter(({ color }) => color === '#f2f2f2'));
  expect(poisonBlocks).toEqual(icyBlocks);
  expect(burningBlocks).toEqual(icyBlocks);
});
