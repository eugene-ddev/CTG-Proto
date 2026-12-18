import { createBattle, runToEnd, type FighterInput, type Side } from '../core/battle';
import { fightSetup } from '../core/fight';
import { createRng } from '../core/rng';
import type { PlayerState } from '../core/state';

const SAMPLE_COUNT = 200;
export const FORECAST_BOT_WINS = 10;

type CombatInput = Omit<FighterInput, 'name' | 'skinId'>;

export interface BattleForecastInput {
  player: CombatInput;
  enemy: CombatInput;
  firstTurn: Side;
}

function combatInput({ blueprintId, blockStats, brokenBlocks, equipment, target, artifactSettings }: FighterInput): CombatInput {
  return { blueprintId, blockStats, brokenBlocks, equipment, target, artifactSettings };
}

export function battleForecastInput(state: PlayerState): BattleForecastInput | null {
  const run = state.arenaRun;
  if (!run?.opp || run.inBattle || run.mode === 'players' || run.opp.player ||
      (state.botVictories ?? 0) >= FORECAST_BOT_WINS || state.onboarding?.session) return null;

  const setup = fightSetup(state);
  if (!setup) return null;
  return { player: combatInput(setup.me), enemy: combatInput(setup.opp), firstTurn: run.firstTurn ?? 'player' };
}

/** Одинаковые пробные seed позволяют сравнивать варианты подготовки без случайного скачка оценки. */
export function estimateWinPercent({ player, enemy, firstTurn }: BattleForecastInput): number {
  const seeds = createRng(0x435447);
  const me = { ...player, name: 'Игрок' };
  const opp = { ...enemy, name: 'Бот' };
  let wins = 0;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const seed = seeds.int(0, 0xffffffff);
    if (runToEnd(createBattle(seed, me, opp, firstTurn)).over?.winner === 'player') wins++;
  }
  return 100 * wins / SAMPLE_COUNT;
}
