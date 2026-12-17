import { bagSlots } from '../core/character';
import { replayFight } from '../core/fight';
import type { BattleEvent, BattleState } from '../core/battle';
import type { OnboardingSession } from '../core/onboarding';
import { createOnboardingBattleV1 } from '../core/onboardingBattle';
import type { CharacterState, PlayerState } from '../core/state';
import { STAT_LABEL_GEN } from '../data/labels';

const scenario = createOnboardingBattleV1();
const damageFormat = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** После финала живой Варан уже исцелён, а серия закрыта. Журнал строим из снимков самой попытки. */
export function replaySavedBattle(view: PlayerState, session: OnboardingSession) {
  const result = session.result;
  if (!result) return null;
  const fight = scenario.attempts[session.attempt].encounter;
  return replayFight({ ...view, characters: [result.fighter], arenaRun: {
    charUid: result.fighter.uid, opp: result.opponent, battleSeed: result.seed,
    fight, wins: fight - 1, mode: 'bots', length: 3, inBattle: true,
  } }, {})?.battle ?? null;
}

/** Ищем именно показанное событие. Один эффект по площади порождает несколько событий той же метки. */
export function battleCue(attempt: number, turn: number, event: BattleEvent, battle: BattleState) {
  const index = scenario.attempts[attempt].cues.findIndex(cue => cue.turn === turn
    && Object.entries(cue.event).every(([key, value]) => event[key as keyof BattleEvent] === value));
  if (index < 0) return null;
  let message: string;
  switch (event.t) {
    case 'attack':
      message = attempt === 0 ? 'Варан сам выбирает готовый слот и атакует мечом.'
        : attempt === 1 ? `Сила Дровосека ещё действует. Топор наносит ${damageFormat.format(event.damage)} урона.`
        : 'Варан бьёт мечом с Камнем огня.';
      break;
    case 'disable':
      message = 'Фокус на Силе сработал. Дровосек потерял бонус Силы к урону топора.';
      break;
    case 'artifact': {
      if (event.side === 'enemy') {
        message = `Хранитель потерял куб Удачи и активировал «${event.item}».`;
      } else {
        const slot = battle.player.slots[event.slot];
        const ar = slot.artifact!;
        message = `Варан потерял ${ar.threshold} из ${battle.player.cubeTotals[ar.settings.stat]} своих кубов ${STAT_LABEL_GEN[ar.settings.stat]}. «${event.item}» расходует ${slot.ability!.manaCost} маны.`;
      }
      break;
    }
    case 'damage':
      message = `Руна усилила удар топора Хранителя в ${event.boost} раза.`;
      break;
    case 'effect':
      message = event.effect === 'burn' ? 'Камень огня поджёг куб Хранителя. Горение продолжает наносить урон после удара.'
        : 'Фиал отравил кубы Хранителя. Яд продолжает повреждать их между ударами.';
      break;
    default: return null;
  }
  return { index, message };
}

export function resultLesson(session: OnboardingSession, battle: BattleState | null) {
  const result = session.result!;
  const cues: string[] = [];
  let nextAxeHit = '';
  let turn = 0;
  const poisoned = new Set<number>();
  for (const event of battle?.log ?? []) {
    if (event.t === 'turn') turn = event.turn;
    const cue = battleCue(session.attempt, turn, event, battle!);
    if (cue && !cues[cue.index]) cues[cue.index] = `Ход ${turn}. ${cue.message}`;
    if (session.attempt === 2 && cues[0] && !nextAxeHit && event.t === 'attack'
      && event.side === 'enemy' && event.slot === 0 && event.outcome === 'hit') {
      nextAxeHit = `На ходу ${turn} топор нанёс ${damageFormat.format(event.damage)} урона.`;
    }
    if (event.t === 'damage' && event.source === 'poison' && event.side === 'enemy') poisoned.add(event.block);
  }
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ');
  switch (session.attempt) {
    case 0: return join(cues[0], 'Разбитые кубы Варана переходят в следующую встречу.');
    case 1: return join(cues[0], 'Перед повтором подними Силу в фокусе атаки.');
    case 2: return join(cues[0], nextAxeHit, 'Теперь восстанови кубы Варана пузырьками.');
    case 3: return join(...cues, `У Хранителя осталось кубов: ${result.enemyCubes}. Перед повтором надень меч с Камнем огня.`);
    case 4: return join(cues[1], `У Хранителя осталось кубов: ${result.enemyCubes}. В прошлый раз было ${session.previousEnemyCubes}. Перед последним повтором настрой Фиал яда.`);
    default: return join(cues[0], poisoned.size ? `Яд нанёс урон кубам Хранителя. Поражено кубов: ${poisoned.size}.` : cues[1]);
  }
}

export function onboardingLootTask(session: OnboardingSession, fighter: CharacterState) {
  const trophy = session.attempt === 0 ? scenario.firstTrophy : session.attempt === 5 ? scenario.finalTrophy : undefined;
  const bagIndex = trophy ? bagSlots(fighter).findIndex(e => e?.itemId === trophy) : -1;
  return {
    trophy, bagIndex, lootIndex: trophy ? session.loot?.entries.findIndex(e => e.itemId === trophy) ?? -1 : -1,
    canClose: session.attempt !== 0 || bagIndex >= 0,
  };
}
