import { writeFileSync } from 'node:fs';
import { simulationReportPath } from './reportPath';
import { it } from 'vitest';
import { COMBAT, ITEMS, equipmentAbility, getBlueprint, outOfRotation, weaponPerk, weaponStrike } from '../../src/data/catalog';
import type { CharacterBlueprint, EquipmentItem, Stat } from '../../src/data/types';
import { createBattle, runToEnd, type FighterInput } from '../../src/core/battle';
import { opponentDraws } from '../../src/core/arena';
import { layeredStats } from '../../src/core/layout';
import { generateOpponent, recordOpponent } from '../../src/core/opponent';
import { createRng } from '../../src/core/rng';
import { bypassFor, chainDepth, spreadCells } from '../../src/core/spread';
import type { Bags } from '../../src/core/bag';

const weapons = ITEMS.filter((item): item is EquipmentItem => item.kind === 'weapon' && !outOfRotation(item.id));
const shapes = ['bp-waran', 'bp-lobster'].map((id) => getBlueprint(id) as CharacterBlueprint);
const levels = [1, 2, 3];
const samples = Number(process.env.LOADOUT_N ?? 360);
const opponentPairs = weapons.length ** 2;
const seedAt = (i: number, offset: number) => Math.imul(i + offset, 0x9e3779b1) >>> 0;
const number = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 3, useGrouping: false });
const percent = (rate: number) => `${number(Math.round(rate * 1000) / 10)}%`;
const table = (head: string[], rows: string[][]) => [head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');

const loadouts = [
  { name: 'Одно оружие', equip: (w: EquipmentItem) => [w] },
  { name: 'Первое в паре', equip: (w: EquipmentItem, partner: EquipmentItem) => [w, partner] },
  { name: 'Второе в паре', equip: (w: EquipmentItem, partner: EquipmentItem) => [partner, w] },
  { name: 'Два одинаковых', equip: (w: EquipmentItem) => [w, w] },
];

function fighter(bp: CharacterBlueprint, weaponsInHand: EquipmentItem[], level: number, layout: Stat[], variant: number): FighterInput {
  const scaleStats = new Set(weaponsInHand.map((item) => item.scalingStat));
  const size = bp.blocks.length;
  const small = size <= 22;
  const armor = small ? 3 : 6;
  const luck = small ? 3 : 6;
  const attack = (small ? 8 : 14) + variant * (small ? 1 : 2);
  const secondary = small ? 1 : 2;
  let strength = scaleStats.has('Strength') ? attack : secondary;
  let dexterity = scaleStats.has('Dexterity') ? attack : secondary;
  if (scaleStats.size > 1) {
    const budget = attack + secondary;
    strength = Math.floor(budget / 2);
    dexterity = budget - strength;
  }
  const placement = layeredStats(bp.blocks, {
    Strength: strength, Dexterity: dexterity, Armor: armor, Luck: luck,
    Stamina: size - strength - dexterity - armor - luck,
  }, layout);
  let hand = 0;
  return {
    name: weaponsInHand.map((item) => item.name).join(' + '),
    blueprintId: bp.id,
    blockStats: bp.blocks.map((_, i) => placement.get(i) ?? 'Stamina'),
    equipment: bp.slots.map((slot) => {
      const item = slot.type === 'Hand' ? weaponsInHand[hand++] : undefined;
      return item ? { ...item, itemLevel: level } : null;
    }),
  };
}

function specs(weapon: EquipmentItem): string[] {
  const pattern = weapon.pattern ?? 'carry';
  const values = levels.map((level) => {
    const item = { ...weapon, itemLevel: level };
    const perk = weaponPerk(item);
    const strike = weaponStrike(item);
    const depth = chainDepth(pattern, perk);
    const cells = depth === Infinity ? '∞' : String(1 + spreadCells(pattern, perk).length);
    const damage = number(weapon.ability.damage * strike.multiplier);
    const extra = spreadCells(pattern, perk).some((cell) => cell.extra)
      ? number(perk.extraShare ?? COMBAT.weaponLevels.extraShare) : '—';
    const stamina = number(equipmentAbility(item).staminaCost);
    return { cells, multiplier: number(strike.multiplier), damage: strike.hits === 1 ? damage : `${strike.hits}×${damage}`, stamina, extra };
  });
  const special: string[] = [];
  if (bypassFor(pattern)) special.push(`Минует до ${bypassFor(pattern)} кубов перед целью`);
  if (pattern === 'precise') special.push('Игнорирование брони 50/100/100%, крит ×3 на ур. 3');
  if (weaponStrike(weapon).hits > 1) special.push('Один бросок на уворот за серию');
  if (pattern === 'pierce' && weaponPerk({ id: weapon.id, itemLevel: 3 }).armorIgnore) special.push('−50% брони на ур. 3');
  const stun = levels.map((itemLevel) => weaponPerk({ id: weapon.id, itemLevel }).stun ?? 0);
  if (stun.some(Boolean)) special.push(`Оглушение ${stun.map((chance) => Math.round(chance * 100)).join('/') }%`);
  return [
    weapon.name, values.map((x) => x.cells).join(' / '), values.map((x) => x.multiplier).join(' / '),
    values.map((x) => x.damage).join(' / '), values.map((x) => x.stamina).join(' / '), values.map((x) => x.extra).join(' / '),
    special.join(', ') || '—',
  ];
}

it('сравнивает оружие на всех уровнях и в обоих слотах', () => {
  const matchups = shapes.flatMap((bp, shape) => levels.map((level) => {
    const options = { level, exactLevel: true, category: bp.category };
    const bags: Bags = {};
    const profiles = createRng(1501 + shape);
    const layouts = COMBAT.layout.bots;
    return Array.from({ length: samples }, (_, i) => {
      const opponentSeed = seedAt(i, 1101 + shape * samples);
      const draws = recordOpponent(bags, opponentSeed, options);
      return {
        bp, level, i, options, opponentSeed, draws,
        battleSeed: seedAt(i, 4101 + shape * samples),
        first: (i + Math.floor(i / opponentPairs) + shape) % 2 === 0 ? 'player' as const : 'enemy' as const,
        layout: profiles.pick(layouts), rivalLayout: profiles.pick(layouts),
        variant: profiles.int(-1, 1), rivalVariant: profiles.int(-1, 1),
        rivalHand1: weapons[i % weapons.length],
        rivalHand2: weapons[Math.floor(i / weapons.length) % weapons.length],
      };
    });
  })).flat();

  const pvpRows: string[][] = [];
  const pveRows: string[][] = [];
  for (const weapon of weapons) {
    const partners = weapons.filter((item) => item.id !== weapon.id);
    const pvp: string[] = [], pve: string[] = [];
    for (const [role, { equip }] of loadouts.entries()) {
      const pvpWins = [0, 0, 0], pveWins = [0, 0, 0];
      for (const match of matchups) {
        const { bp, i, level, battleSeed, first, layout, variant, rivalLayout, rivalVariant, rivalHand1, rivalHand2, options, opponentSeed, draws } = match;
        const me = fighter(bp, equip(weapon, partners[i % partners.length]), level, layout, variant);
        const enemy = fighter(bp, role === 0 ? [rivalHand1] : [rivalHand1, rivalHand2], level, rivalLayout, rivalVariant);
        const bot = generateOpponent(opponentSeed, { ...options, player: me, draws: opponentDraws({ seed: opponentSeed, draws }) });
        pvpWins[level - 1] += Number(runToEnd(createBattle(battleSeed, me, enemy, first)).over?.winner === 'player');
        pveWins[level - 1] += Number(runToEnd(createBattle(battleSeed, me, bot)).over?.winner === 'player');
      }
      pvp.push(pvpWins.map((wins) => percent(wins / (samples * shapes.length))).join(' / '));
      pve.push(pveWins.map((wins) => percent(wins / (samples * shapes.length))).join(' / '));
    }
    pvpRows.push([weapon.name, ...pvp]);
    pveRows.push([weapon.name, ...pve]);
  }

  const head = ['Оружие', ...loadouts.map(({ name }) => name)];
  const report = [
    '# Паттерны оружия и баланс', '',
    'В каждой ячейке показатели идут по уровням 1 / 2 / 3. Число клеток включает цель, а ∞ обозначает остаток до конца столбика. Пропущенные копьём кубы в счёт не входят. Множитель меняет базовый урон одного удара. Доля остатка в дополнительных клетках считается от доли одной базовой клетки.', '',
    table(['Оружие', 'Клеток', 'Множитель', 'Базовый урон за применение', 'Выносливость за применение', 'Доля в доп. клетках', 'Особые свойства'], weapons.map(specs)), '',
    '## PvP', '',
    table(head, pvpRows), '',
    '## PvE', '',
    table(head, pveRows), '',
    '## Методика', '',
    `На уровень, оружие и вариант экипировки — ${samples * shapes.length} боёв отдельно в каждом режиме. Модели — Варан и Лобстер, противник того же размера и уровня. У каждого бойца варьируются состав и раскладка кубов. Фокус игрока по умолчанию. Другое оружие в смешанной паре равномерно выбирается из оставшихся типов. В PvP первый ход делится поровну и сравниваются сборки с одинаковым числом вооружённых рук. В PvE игрок начинает первым, у бота обычно два оружия и генерация арены на заданном уровне. Бойцы игрока без камней и артефактов, боты используют штатную генерацию камней. Каждый бой начинается без накопленных повреждений.`, '',
  ].join('\n');
  writeFileSync(simulationReportPath('weapon-loadouts.md'), report, 'utf8');
  console.log(report);
}, 600_000);
