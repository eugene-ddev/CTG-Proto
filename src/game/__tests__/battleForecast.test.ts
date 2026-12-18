import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_TARGET } from '../../core/battle';
import type { PlayerState } from '../../core/state';
import { battleForecastInput, estimateWinPercent } from '../battleForecast';
import { opponentPreviewState } from '../characterPreviewState';
import { watchBattleForecast } from '../watchBattleForecast';

const { jobs } = vi.hoisted(() => ({
  jobs: [] as Array<Pick<Worker, 'onmessage' | 'onerror' | 'postMessage' | 'terminate'>>,
}));

vi.mock('../battleForecast.worker?worker&inline', () => ({
  default: class {
    onmessage = null;
    onerror = null;
    postMessage = vi.fn();
    terminate = vi.fn();

    constructor() { jobs.push(this); }
  },
}));

afterEach(() => {
  vi.useRealTimers();
  jobs.length = 0;
});

it.each([1, 3, 5] as const)('показывает оценку до десятой победы над ботами в серии из %i боёв', (length) => {
  const state = opponentPreviewState(length);
  const run = state.arenaRun!;
  const input = battleForecastInput(state);
  expect(input?.firstTurn).toBe('player');
  expect(battleForecastInput({ ...state, arenaRun: { ...run, retriesUsed: 1 } })).toEqual(input);
  expect(battleForecastInput({ ...state, botVictories: 9 })).toEqual(input);
  expect(battleForecastInput({ ...state, botVictories: 10 })).toBeNull();
  expect(battleForecastInput({ ...state, arenaRun: { ...run, mode: 'players' } })).toBeNull();
  expect(battleForecastInput({ ...state, arenaRun: { ...run, inBattle: true } })).toBeNull();
});

it('сравнивает подготовку на одинаковых seed без изменения входного состояния', () => {
  const state = opponentPreviewState(1);
  const saved = structuredClone(state);
  const input = battleForecastInput(state)!;
  const intact = { ...input.player, brokenBlocks: [] };
  const healthy = { ...input, player: intact, enemy: intact };
  const nearlyDefeated = { ...healthy, player: { ...healthy.player, brokenBlocks: healthy.player.blockStats.slice(1).map((_, i) => i + 1) } };
  const percent = estimateWinPercent(healthy);
  expect(percent).toBeGreaterThan(estimateWinPercent(nearlyDefeated));
  expect(estimateWinPercent(healthy)).toBe(percent);
  expect(state).toEqual(saved);
});

it('объединяет быстрые правки, отбрасывает старые ответы и освобождает воркер', () => {
  vi.useFakeTimers();
  const state = opponentPreviewState(1);
  let update!: (state: PlayerState) => void;
  const unsubscribe = vi.fn();
  const show = vi.fn();
  const stop = watchBattleForecast({ state, subscribe: (listener) => { update = listener; return unsubscribe; } }, show);
  expect(show).toHaveBeenLastCalledWith('pending');
  vi.advanceTimersByTime(150);
  const first = jobs[0];

  const char = state.characters[0];
  update({ ...state, characters: [{ ...char, name: 'Новое имя' }] });
  expect(first.terminate).not.toHaveBeenCalled();

  const target = [...DEFAULT_TARGET].reverse();
  update({ ...state, characters: [{ ...char, target }] });
  vi.advanceTimersByTime(100);
  const healed = { ...state, characters: [{ ...char, target, brokenBlocks: [] }] };
  update(healed);
  first.onmessage?.call(first as Worker, new MessageEvent('message', { data: 10 }));
  expect(show).toHaveBeenLastCalledWith('pending');
  expect(first.terminate).toHaveBeenCalledOnce();
  expect(jobs).toHaveLength(1);

  vi.advanceTimersByTime(150);
  const second = jobs[1];
  expect(second.postMessage).toHaveBeenCalledWith(battleForecastInput(healed));
  second.onmessage?.call(second as Worker, new MessageEvent('message', { data: 65 }));
  expect(show).toHaveBeenLastCalledWith(65);
  expect(second.terminate).toHaveBeenCalledOnce();

  update(state);
  update({ ...state, botVictories: 10 });
  expect(show).toHaveBeenLastCalledWith(null);
  stop();
  vi.advanceTimersByTime(150);
  expect(jobs).toHaveLength(2);
  expect(unsubscribe).toHaveBeenCalledOnce();
});
