import { writeFileSync } from 'node:fs';
import { simulationReportPath } from './reportPath';
import { expect, it } from 'vitest';
import { ARTIFACT_ITEMS, ARTIFACT_MANA_COST, ARTIFACT_RADII, ARTIFACT_TARGET_LIMITS, MAX_ARTIFACT_LEVEL, artifactCharges } from '../../src/data/artifacts';
import { OPPONENTS, getBlueprint } from '../../src/data/catalog';
import { ARTIFACT_TRIGGERS, type CharacterBlueprint, type EquipmentItem, type Stat } from '../../src/data/types';
import { ARTIFACT_TRIGGER_LABEL, effectDescription } from '../../src/data/labels';
import { DEFAULT_TARGET, createBattle, runToEnd, type FighterInput, type Side } from '../../src/core/battle';
import { opponentDraws } from '../../src/core/arena';
import type { Bags } from '../../src/core/bag';
import { botTarget, generateOpponent, recordOpponent } from '../../src/core/opponent';

const samples = Number(process.env.ARTIFACT_N ?? 240);
const shapes = ['bp-waran', 'bp-lobster'].map((id) => getBlueprint(id) as CharacterBlueprint);
const noMana = { ...OPPONENTS, allowMana: false };
const seedAt = (index: number, salt: number) => Math.imul(index + salt, 0x9e3779b1) >>> 0;
const percent = (value: number) => `${(100 * value).toFixed(1).replace('.', ',')}%`;
const delta = (value: number) => `${value > 0 ? '+' : ''}${(100 * value).toFixed(1).replace('.', ',')} п.п.`;

const levels = Array.from({ length: MAX_ARTIFACT_LEVEL }, (_, i) => i + 1);
const variants = levels.flatMap((itemLevel) => ARTIFACT_ITEMS.flatMap((item) => ARTIFACT_TRIGGERS.map((trigger) => ({
  item: { ...item, itemLevel }, trigger, wins: 0, fired: 0, expired: 0,
}))));

function investInMana(fighter: FighterInput, bp: CharacterBlueprint, main: Stat, cost: number): FighterInput {
  let left = Math.max(1, Math.ceil(cost - (bp.baseStats.Intelligence ?? 0)));
  const blockStats = [...fighter.blockStats];
  for (let i = blockStats.length - 1; i >= 0 && left > 0; i--) {
    if (blockStats[i] !== main) continue;
    blockStats[i] = 'Intelligence';
    left--;
  }
  return { ...fighter, blockStats };
}

function tryArtifact(
  player: FighterInput, slot: number, item: EquipmentItem, trigger: (typeof ARTIFACT_TRIGGERS)[number],
  triggerStat: Stat,
): FighterInput {
  const equipment = [...player.equipment];
  equipment[slot] = item;
  return {
    ...player, equipment,
    artifactSettings: { [slot]: { trigger, stat: triggerStat } },
  };
}

it('сравнивает артефакты, триггеры и новые сборки ботов', () => {
  expect(samples).toBeGreaterThan(0);
  let trials = 0;
  let plainWins = 0, plainAgainstSilentBots = 0;
  const controlWins = { first: 0, half: 0, all: 0 };
  const botLoadouts = [0, 0, 0];
  const botStats = new Map(ARTIFACT_ITEMS.map((item) => [item.name, { equipped: 0, fired: 0 }]));
  for (const [shape, bp] of shapes.entries()) for (const level of [1, 2, 3]) {
    const bags: Bags = {};
    const opts = { level, exactLevel: true, category: bp.category };
    const slot = bp.slots.findIndex((s) => s.type === 'Artifact');
    for (let i = 0; i < samples; i++) {
      const trial = trials++;
      const plain = generateOpponent(seedAt(trial, 173), { ...opts, cfg: noMana });
      const main = plain.equipment.find((item) => item?.kind === 'weapon')!.scalingStat;
      const opponentSeed = seedAt(trial, 2041);
      const draws = recordOpponent(bags, opponentSeed, opts);
      const enemy = generateOpponent(opponentSeed, { ...opts, player: plain, draws: opponentDraws({ seed: opponentSeed, draws }) });
      const target = botTarget(enemy);
      const seed = seedAt(trial, 9043);
      const first: Side = (i + shape) % 2 === 0 ? 'player' : 'enemy';

      const baseline = runToEnd(createBattle(seed, { ...plain, target }, enemy, first));
      plainWins += Number(baseline.over?.winner === 'player');
      const silentEnemy = { ...enemy, equipment: enemy.equipment.map((item) => item?.kind === 'artifact' ? null : item) };
      plainAgainstSilentBots += Number(runToEnd(createBattle(seed, { ...plain, target }, silentEnemy, first)).over?.winner === 'player');
      const items = enemy.equipment.filter((item) => item?.kind === 'artifact');
      botLoadouts[items.length]++;
      for (const item of items) if (item) botStats.get(item.name)!.equipped++;
      for (const e of baseline.log) if (e.t === 'artifact' && e.side === 'enemy') botStats.get(e.item)!.fired++;

      for (const trigger of ARTIFACT_TRIGGERS) {
        const control = { ...investInMana(plain, bp, main, ARTIFACT_MANA_COST[trigger]), target };
        controlWins[trigger] += Number(runToEnd(createBattle(seed, control, enemy, first)).over?.winner === 'player');
        const threatOrder = (enemy.target ?? DEFAULT_TARGET).filter((s) => s !== 'Intelligence' && control.blockStats.includes(s));
        const triggerStat = threatOrder[0] ?? main;
        for (const v of variants.filter((variant) => variant.trigger === trigger)) {
          const player = tryArtifact(control, slot, v.item, trigger, triggerStat);
          const battle = runToEnd(createBattle(seed, player, enemy, first));
          v.wins += Number(battle.over?.winner === 'player');
          v.fired += Number(battle.log.some((e) => e.t === 'artifact' && e.side === 'player'));
          v.expired += Number(battle.log.some((e) => e.t === 'artifactExpire' && e.side === 'player'));
        }
      }
    }
  }

  const lines = [
    '# Артефакты в боях с ботами', '',
    `По ${trials.toLocaleString('ru-RU')} боёв на вариант. Варан и Лобстер, уровни оружия 1–3, первый ход поровну у обеих сторон. В каждом испытании совпадают зерно, противник и оружие.`, '',
    'Игрок перекрашивает кубы основной характеристики в Интеллект на стоимость выбранного триггера. Для каждой цены контроль использует ту же раскладку и пустой слот. Тип для триггера — первая доступная характеристика из приоритета атаки бота, кроме Интеллекта.', '',
    `Зеркало и Сердце получают ${levels.map((level) => artifactCharges('reflect', level)).join(' / ')} зарядов, Руна — ${levels.map((level) => artifactCharges('damageBoost', level)).join(' / ')}. Руна усиливает урон оружия по всем типам кубов. Стихии действуют в радиусе ${ARTIFACT_RADII.join(' / ')} от куба в фокусе атаки, до ${ARTIFACT_TARGET_LIMITS.join(' / ')} кубов, с параметрами оружейных эффектов. У ботов артефакты первого уровня.`, '',
    ...ARTIFACT_ITEMS.flatMap(({ name, artifact }) => {
      if (artifact?.kind !== 'inflict') return [];
      return [`- ${name} — ${effectDescription(artifact.element)}`];
    }),
    ...ARTIFACT_ITEMS.flatMap(({ name, artifact }) => {
      if (artifact?.kind === 'reflect') return [`- ${name} — перенаправляет ${Math.round(artifact.fraction * 100)}% входящего урона противнику и получает остальное. Отражения между зеркалами расходуют заряд за каждый отскок.`];
      if (artifact?.kind === 'lifesteal') return [`- ${name} — лечит на ${Math.round(artifact.fraction * 100)}% урона атаки до ограничения прочностью цели.`];
      return [];
    }), '',
    `- Боец без маны и артефакта выиграл ${percent(plainWins / trials)} боёв против нового состава ботов.`,
    `- Победы бойца с маной и пустым слотом по ценам триггеров — ${ARTIFACT_TRIGGERS.map((trigger) => `${ARTIFACT_MANA_COST[trigger]} МН: ${percent(controlWins[trigger] / trials)}`).join(', ')}.`,
    `- Если снять артефакты с тех же ботов и сохранить их кубы, игрок без маны выигрывает ${percent(plainAgainstSilentBots / trials)}.`, '',
    '| Артефакт | Уровень | Триггер | Мана | Срабатывания | Победы | К контролю |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: |',
    ...variants.map((v) => `| ${v.item.name} | ${v.item.itemLevel} | ${ARTIFACT_TRIGGER_LABEL[v.trigger]} | ${ARTIFACT_MANA_COST[v.trigger]} | ${percent(v.fired / trials)} | ${percent(v.wins / trials)} | ${delta((v.wins - controlWins[v.trigger]) / trials)} |`), '',
    '## Боты с маной', '',
    `Без артефактов — ${percent(botLoadouts[0] / trials)}, с одним — ${percent(botLoadouts[1] / trials)}, с двумя — ${percent(botLoadouts[2] / trials)}.`, '',
    '| Артефакт бота | Надет | Сработал из числа надетых |',
    '| --- | ---: | ---: |',
    ...[...botStats].map(([name, stat]) => `| ${name} | ${stat.equipped} | ${percent(stat.fired / Math.max(1, stat.equipped))} |`), '',
    `Всего ${(trials * (variants.length + ARTIFACT_TRIGGERS.length + 2)).toLocaleString('ru-RU')} боёв. Руна первого уровня с триггером первого куба потратила все заряды в ${percent(variants.find((v) => v.item.itemLevel === 1 && v.item.artifact?.kind === 'damageBoost' && v.trigger === 'first')!.expired / trials)} боёв.`, '',
  ];
  console.log(lines.join('\n'));
  writeFileSync(simulationReportPath('artifacts.md'), lines.join('\n'));
});
