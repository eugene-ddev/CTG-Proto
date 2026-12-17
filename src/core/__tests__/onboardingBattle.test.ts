import { expect, it } from 'vitest';
import { BLUEPRINTS, START, getBlueprint, getItem, maxStackOf } from '../../data/catalog';
import { STATS, type CharacterBlueprint, type Stat } from '../../data/types';
import { drinkPotion, equipFromBag, lootTake, retriesLeft, snapshotOf, startFight, startRun, takeLoot } from '../arena';
import { createBattle, runToEnd, type BattleState } from '../battle';
import { artifactSettingsOf, bagSlots, characterStats, itemOf, requirementGap, setArtifactSettings, setCharacterTarget, slotAccepts } from '../character';
import { fighterInputOf, replayFight, resolveFight } from '../fight';
import { createOnboardingBattleV1 } from '../onboardingBattle';
import { createInitialState, type CharacterState, type PlayerState } from '../state';

type Encounter = ReturnType<typeof createOnboardingBattleV1>['encounters'][number];

function newBattle(player: CharacterState, encounter: Encounter) {
  return createBattle(encounter.seed, fighterInputOf(player), fighterInputOf(encounter.opponent), 'player');
}

/** PvE-режим задаёт первый ход и повторы. Поле фиксированного соперника подаёт снимок вместо генератора. */
function meet(s: PlayerState, encounter: Encounter) {
  const bot = encounter.opponent;
  const fixed = { userId: bot.uid, name: bot.name, rating: 0, myRating: 0, snapshot: snapshotOf(bot) };
  const opp = { seed: encounter.seed, level: 1, player: fixed };
  return play({ ...s, arenaRun: { ...s.arenaRun!, opp } }, encounter.seed);
}

/** При повторе соперник и зерно берутся из состояния после поражения. */
function play(s: PlayerState, seed = s.arenaRun!.battleSeed!) {
  const run = s.arenaRun!;
  const initialOpponent = structuredClone(run.opp);
  const started = startFight(s, seed)!;
  expect(started.arenaRun?.mode).toBe('bots');
  const played = replayFight(started, {})!;
  expect(played.battle.log[0]).toMatchObject({ t: 'turn', turn: 1, side: 'player' });
  const resolved = resolveFight(started, {})!;
  expect(resolved.result).toEqual(played.result);
  if (!resolved.result.win) {
    expect(resolved.retry).toBe(true);
    expect(resolved.state.characters[0]).toEqual(s.characters[0]);
    expect(resolved.state.arenaRun?.fight).toBe(run.fight);
    expect(resolved.state.arenaRun?.opp).toEqual(initialOpponent);
    expect(resolved.state.arenaRun?.battleSeed).toBe(seed);
  }
  return { battle: played.battle, state: resolved.state };
}

function collect(s: PlayerState, itemId: string, cell: number) {
  const index = s.loot!.entries.findIndex(e => e.itemId === itemId);
  const taken = lootTake(s, index, cell)!;
  expect(taken.left).toBe(0);
  return taken.state;
}

function heal(s: PlayerState, colors: readonly Stat[]) {
  for (const stat of colors) {
    const before = s.characters[0];
    s = drinkPotion(s, before.uid, stat)!;
    expect(s.characters[0].brokenBlocks.length).toBe(before.brokenBlocks.length - 3);
    const itemId = `restore${stat}Vial`;
    expect(s.characters[0].consumables.find(entry => entry?.itemId === itemId)?.count)
      .toBe(before.consumables.find(entry => entry?.itemId === itemId)!.count - 1);
  }
  return s;
}

const outcome = (b: BattleState) => [b.over?.winner, b.turn, b.player.aliveBlocks, b.enemy.aliveBlocks];
const contents = (s: PlayerState) => bagSlots(s.characters[0]).map(e => e?.itemId ?? null);

function eventsAt(b: BattleState, turn: number) {
  const start = b.log.findIndex(e => e.t === 'turn' && e.turn === turn);
  const end = b.log.findIndex(e => e.t === 'turn' && e.turn === turn + 1);
  return b.log.slice(start, end === -1 ? undefined : end);
}

it('раскладки заполняют чертёж, слоты законны, Варан может носить меч и будущий топор', () => {
  const { player, encounters } = createOnboardingBattleV1();
  for (const c of [player, ...encounters.map(e => e.opponent)]) {
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const stats = characterStats(bp, c.blockStats);
    expect(c.blockStats).toHaveLength(bp.blocks.length);
    expect(c.blockStats.every(stat => STATS.includes(stat))).toBe(true);
    expect(c.equipment).toHaveLength(bp.slots.length);
    c.equipment.forEach((entry, slot) => {
      if (!entry) return;
      expect(slotAccepts(bp, slot, itemOf(entry))).toBe(true);
      expect(requirementGap(itemOf(entry), stats)).toBe(0);
    });
  }
  const stats = characterStats(getBlueprint(player.blueprintId) as CharacterBlueprint, player.blockStats);
  expect(requirementGap(getItem('rustyAxe'), stats)).toBe(0);
  expect(stats.maxMana).toBe(5);
});

it('проходит шесть боёв с тремя повторами, лечит раны и забирает оба трофея', () => {
  const scenario = createOnboardingBattleV1();
  const { player, encounters: [first, second, third], swordSlot, artifactSlot } = scenario;
  const s0 = createInitialState(START, BLUEPRINTS.map(bp => bp.id), maxStackOf);
  const run = startRun({ ...s0, characters: [player] }, player.uid, first.seed, 3)!;
  expect(retriesLeft(run.arenaRun)).toBe(3);
  const opening = meet(run, first);
  expect(outcome(opening.battle)).toEqual(['player', 73, 16, 0]);
  let s = collect(opening.state, scenario.firstTrophy, 0);
  expect(contents(s)).toEqual(['jewelerKit', null, null]);
  s = heal(s, scenario.healAfterFirst);
  expect(s.characters[0].brokenBlocks).toEqual([1, 11, 16]);

  const ordinaryFocus = meet(s, second);
  expect(outcome(ordinaryFocus.battle)).toEqual(['enemy', 62, 0, 2]);
  expect(retriesLeft(ordinaryFocus.state.arenaRun)).toBe(2);
  const focus = [scenario.focusStat, ...player.target!.filter(stat => stat !== scenario.focusStat)];
  s = setCharacterTarget(ordinaryFocus.state, player.uid, focus)!;
  expect(s.characters[0]).toEqual({ ...ordinaryFocus.state.characters[0], target: focus });
  const correctedFocus = play(s);
  expect(outcome(correctedFocus.battle)).toEqual(['player', 69, 3, 0]);
  const strengthOff = { t: 'disable', side: 'enemy', stat: 'Strength' };
  expect(eventsAt(ordinaryFocus.battle, 61)).toContainEqual(strengthOff);
  expect(eventsAt(correctedFocus.battle, 29)).toContainEqual(strengthOff);
  const nextAxeHit = (b: BattleState) => eventsAt(b, 30).find(e => e.t === 'attack' && e.side === 'enemy');
  expect(nextAxeHit(ordinaryFocus.battle)).toMatchObject({ damage: expect.closeTo(243.90, 2), outcome: 'hit' });
  expect(nextAxeHit(correctedFocus.battle)).toMatchObject({ damage: expect.closeTo(131.71, 2), outcome: 'hit' });

  s = heal(correctedFocus.state, scenario.healAfterSecond);
  const beforeThird = s.characters[0];
  expect(beforeThird.brokenBlocks).toHaveLength(13);
  expect(beforeThird.consumables.map(entry => entry?.count ?? 0)).toEqual([1, 1, 1, 0, 0, 0]);
  const plainSword = meet(s, third);
  expect(outcome(plainSword.battle)).toEqual(['enemy', 34, 0, 11]);
  expect(retriesLeft(plainSword.state.arenaRun)).toBe(1);
  expect(eventsAt(plainSword.battle, 1)).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'enemy', slot: 2 }));
  expect(eventsAt(plainSword.battle, 2)).toContainEqual(expect.objectContaining({ t: 'damage', side: 'player', boost: 4 }));

  s = takeLoot(plainSword.state, player.uid, scenario.swordGrant, 1)!.state;
  s = equipFromBag(s, player.uid, 1, swordSlot)!;
  expect(contents(s)).toEqual(['jewelerKit', 'rustySword', null]);
  expect(s.characters[0].bag[1]).toMatchObject(beforeThird.equipment[swordSlot]!);
  const socketed = s.characters[0].equipment[swordSlot]!;
  expect(socketed).toMatchObject({ itemId: beforeThird.equipment[swordSlot]!.itemId, level: 1, cells: 1, gems: ['fireGem'] });
  const gemSword = play(s);
  expect(outcome(gemSword.battle)).toEqual(['enemy', 34, 0, 2]);
  expect(retriesLeft(gemSword.state.arenaRun)).toBe(0);
  expect(eventsAt(gemSword.battle, 1)).toContainEqual(expect.objectContaining({ t: 'effect', side: 'enemy', effect: 'burn' }));

  s = takeLoot(gemSword.state, player.uid, scenario.artifactGrant, 2)!.state;
  s = equipFromBag(s, player.uid, 2, artifactSlot)!;
  expect(contents(s)).toEqual(['jewelerKit', 'rustySword', null]);
  const originalSettings = artifactSettingsOf(s.characters[0], artifactSlot);
  expect(originalSettings).toEqual({ stat: 'Dexterity', trigger: 'first' });
  const defaultTrigger = runToEnd(newBattle(s.characters[0], third));
  expect(outcome(defaultTrigger)).toEqual(['enemy', 34, 0, 2]);
  expect(defaultTrigger.log.some(e => e.t === 'artifact' && e.side === 'player')).toBe(false);
  const late = setArtifactSettings(s, player.uid, artifactSlot, { ...scenario.artifactSettings, trigger: 'all' })!;
  const lateBattle = runToEnd(newBattle(late.characters[0], third));
  expect(outcome(lateBattle)).toEqual(['enemy', 34, 0, 2]);
  expect(eventsAt(lateBattle, 18)).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'player' }));

  s = setArtifactSettings(s, player.uid, artifactSlot, scenario.artifactSettings)!;
  expect(s.characters[0].brokenBlocks).toEqual(beforeThird.brokenBlocks);
  const armed = newBattle(s.characters[0], third).player;
  expect(armed.cubeBroken.Dexterity).toBe(3);
  expect(armed.slots[artifactSlot].artifact).toMatchObject({ threshold: 4, spent: false });
  expect(armed.disabled).not.toContain('Intelligence');
  expect(armed.mana).toBe(3);
  expect(armed.slots[artifactSlot].ability?.manaCost).toBe(3);
  // Контроль из того же состояния: убираем только камень, сохраняя ячейку, руку, раны и триггер.
  const ungemmed = { ...s.characters[0], equipment: s.characters[0].equipment.map((e, i) => i === swordSlot ? { ...socketed, gems: [] } : e) };
  expect(outcome(runToEnd(newBattle(ungemmed, third)))).toEqual(['enemy', 34, 0, 9]);
  const final = play(s);
  expect(outcome(final.battle)).toEqual(['player', 33, 1, 0]);
  expect(eventsAt(final.battle, 2)).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'player', slot: artifactSlot }));
  expect(eventsAt(final.battle, 2)).toContainEqual(expect.objectContaining({ t: 'effect', side: 'enemy', effect: 'poison', source: 'artifact' }));
  expect(final.state.arenaRun).toBeNull();
  s = collect(final.state, scenario.finalTrophy, 2);
  expect(contents(s)).toEqual(['jewelerKit', 'rustySword', 'doubleDamageArtifact']);

  const played = [opening, ordinaryFocus, correctedFocus, plainSword, gemSword, final];
  expect(scenario.attempts).toHaveLength(played.length);
  scenario.attempts.forEach((attempt, i) => {
    const { battle } = played[i];
    expect(battle.seed).toBe(scenario.encounters[attempt.encounter - 1].seed);
    for (const cue of attempt.cues) {
      expect(eventsAt(battle, cue.turn)).toContainEqual(expect.objectContaining(cue.event));
    }
  });
});
