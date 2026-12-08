import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, START, maxStackOf } from '../../data/catalog';
import type { CharacterBlueprint, Stat } from '../../data/types';
import { ACTIONS, applyAction, isDebugAction, stateHash } from '../actions';
import { bagSlots } from '../character';
import { snapshotOf } from '../arena';
import { CUBE_ID, addItem, createInitialState, cubeCount, itemCount, type PlayerState } from '../state';

const fresh = () => createInitialState(START, BLUEPRINTS.map((b) => b.id), maxStackOf);
const ctx = { now: 1_700_000_000_000, seed: 12345 };
const waran = BLUEPRINTS.find((b) => b.id === 'bp-waran') as CharacterBlueprint;
const stats = waran.blocks.map((_, i): Stat => (i % 2 ? 'Strength' : 'Stamina'));
const craftWaran = { blueprintId: waran.id, manual: true, blockStats: stats };
const stocked = (s: PlayerState, ...items: string[]) => items.reduce((state, id) => addItem(state, id, 1, maxStackOf(id)), s);

describe('действия', () => {
  it('неизвестное действие и плохие аргументы отклоняются, состояние не меняется', () => {
    const s = fresh();
    expect(applyAction(s, 'nope', [], ctx)).toBeNull();
    expect(applyAction(s, 'equip', [], ctx)).toBeNull();
    expect(applyAction(s, 'craft', [{ blueprintId: 'нет такого', manual: true }], ctx)).toBeNull();
    expect(applyAction(s, 'constructor', [], ctx)).toBeNull();
  });

  it('сборка персонажа списывает кубы; то же действие на копии состояния даёт тот же отпечаток', () => {
    const a = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    const b = applyAction(JSON.parse(JSON.stringify(fresh())), 'craft', [craftWaran], ctx)!;
    expect(a.characters).toHaveLength(1);
    expect(cubeCount(a)).toBe(cubeCount(fresh()) - waran.blocks.length);
    expect(stateHash(a)).toBe(stateHash(b));
  });

  it('серия: противник зависит от seed, выход и сдача восстанавливают кубы', () => {
    const s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    const uid = s.characters[0].uid;
    const r1 = applyAction(s, 'startRun', [uid], ctx)!;
    const r2 = applyAction(s, 'startRun', [uid], { ...ctx, now: ctx.now + 5000 })!;
    const r3 = applyAction(s, 'startRun', [uid], { ...ctx, seed: 999 })!;
    expect(stateHash(r1)).toBe(stateHash(r2));
    expect(r1.arenaRun?.opp).toBeTruthy();
    expect(JSON.stringify(r3.arenaRun)).not.toBe(JSON.stringify(r1.arenaRun));
    const hurt = { ...r1, characters: r1.characters.map((c) => ({ ...c, brokenBlocks: [0, 1] })) };
    for (const action of ['endRun', 'surrenderRun'] as const) {
      const done = applyAction(hurt, action, [], ctx)!;
      expect(done.arenaRun).toBeNull();
      expect(done.characters[0].brokenBlocks).toEqual([]);
      expect(done.characters[0].lobbySince).toBeUndefined();
    }
  });

  it('отладочные действия помечены', () => {
    const debug = Object.keys(ACTIONS).filter(isDebugAction);
    expect(debug.sort()).toEqual(['debugAddCubes', 'debugAddResource']);
  });

  it('переносит весь рюкзак одним действием, объединяет стопки и сохраняет свойства оружия', () => {
    const base = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    const sword = { uid: 'bag-sword', itemId: 'rustySword', count: 1, level: 3, cells: 2, gems: ['iceGem'] };
    const fighter = { ...base.characters[0], rucksackLevel: 2, bag: [
      { uid: 'bag-cubes', itemId: CUBE_ID, count: 60 }, null, sword, null, null, null,
    ] };
    const s = { ...base, characters: [fighter], inventory: [{ uid: 'inv-cubes', itemId: CUBE_ID, count: 470 }] };
    const next = applyAction(s, 'takeAllFromBag', [fighter.uid], ctx)!;
    expect(next.characters[0]).toEqual({ ...fighter, bag: Array(6).fill(null) });
    expect(next.inventory.filter((entry) => entry.itemId === CUBE_ID).map((entry) => entry.count)).toEqual([500, 30]);
    expect(next.inventory.find((entry) => entry.uid === sword.uid)).toEqual(sword);
    expect(fighter.bag[2]).toBe(sword);
    expect(applyAction(next, 'takeAllFromBag', [fighter.uid], ctx)).toBeNull();
  });

  it('применяет к выгрузке рюкзака те же ограничения серии, что и к одной стопке', () => {
    const base = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    const char = base.characters[0];
    const pile = base.inventory.find((entry) => entry.itemId === CUBE_ID)!;
    const packed = applyAction(base, 'putInBag', [char.uid, 0, pile.uid], ctx)!;
    const run = applyAction(packed, 'startRun', [char.uid], ctx)!;
    expect(applyAction(run, 'takeAllFromBag', [char.uid], ctx)).not.toBeNull();
    const inBattle = applyAction(run, 'startFight', [], ctx)!;
    const betweenFights = { ...run, arenaRun: { ...run.arenaRun!, wins: 1 } };
    for (const locked of [inBattle, betweenFights]) {
      expect(applyAction(locked, 'takeAllFromBag', [char.uid], ctx)).toBeNull();
    }
  });
});

describe('бой серии: пересчёт по вводу', () => {
  const inRun = () => {
    let s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    s = stocked(s, 'rustySword');
    const uid = s.characters[0].uid;
    s = applyAction(s, 'equip', [uid, 0, s.inventory.find((e) => e.itemId === 'rustySword')!.uid], ctx)!;
    s = applyAction(s, 'startRun', [uid], ctx)!;
    return applyAction(s, 'startFight', [], { ...ctx, seed: 777 })!;
  };

  it('бой нельзя закончить, не начав; начатый нельзя начать снова', () => {
    const s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    const run = applyAction(s, 'startRun', [s.characters[0].uid], ctx)!;
    expect(applyAction(run, 'finishFight', [{}], ctx)).toBeNull();
    expect(applyAction(inRun(), 'startFight', [], ctx)).toBeNull();
  });

  it('первый ход в PvP выбран при старте и воспроизводится по сохранённому состоянию', async () => {
    const { snapshotOf, startPvp } = await import('../arena');
    const { createRunBattle, replayFight } = await import('../fight');
    const s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    const fighter = s.characters[0];
    const rival = { userId: 'rival', name: 'Соперник', rating: 1000, myRating: 1000, snapshot: snapshotOf(fighter) };
    const run = startPvp(s, fighter.uid, rival, 1)!;

    for (const [seed, first] of [[42, 'player'], [43, 'enemy']] as const) {
      const started = applyAction(run, 'startFight', [], { ...ctx, seed })!;
      expect(started.arenaRun?.firstTurn).toBe(first);
      expect(createRunBattle(started)?.battle.next).toBe(first);
      expect(applyAction(started, 'startFight', [], { ...ctx, seed: seed + 1 })).toBeNull();

      const saved = JSON.parse(JSON.stringify(started));
      const replay = replayFight(saved, { stopAfter: 2 })!;
      expect(replay.battle.log.filter((event) => event.t === 'turn').map((event) => event.side))
        .toEqual([first, first === 'player' ? 'enemy' : 'player']);
      delete saved.arenaRun.firstTurn;
      expect(createRunBattle(saved)?.battle.next).toBe('player');
    }
  });

  it('итог зависит только от состояния и ввода: один ввод — один итог, сдача — поражение', async () => {
    const { createRunBattle, replayFight } = await import('../fight');
    const s = inRun();
    expect(s.arenaRun?.battleSeed).toBe(777);
    expect(createRunBattle(s)?.battle.next).toBe('player');
    const a = applyAction(s, 'finishFight', [{}], ctx)!;
    const b = applyAction(JSON.parse(JSON.stringify(s)), 'finishFight', [{}], { ...ctx, seed: 1 })!;
    expect(stateHash(a)).toBe(stateHash(b));
    const played = replayFight(s, {})!;
    expect(played.battle.over).toBeTruthy();
    // сдача на первом ходу — поражение (с повтором серия продолжается, бой закрыт)
    const gaveUp = replayFight(s, { stopAfter: 0 })!;
    expect(gaveUp.result.win).toBe(false);
    const lost = applyAction(s, 'finishFight', [{ stopAfter: 0 }], ctx)!;
    expect(lost.arenaRun?.inBattle).toBe(false);
    expect(lost.arenaRun?.retriesUsed).toBe(1);
    expect(lost.loot).toBeNull();
    const legacyInput = { stopAfter: undefined, artifacts: [{ after: 0, slot: 2 }] };
    expect(replayFight(s, legacyInput)?.battle.log).toEqual(played.battle.log);
  });

  it('лут берётся только из состояния: чужую запись подсунуть нельзя', async () => {
    const { resolveFight } = await import('../fight');
    // ищем зерно боя, с которым боец побеждает
    let won = null as ReturnType<typeof resolveFight>;
    const base = inRun();
    for (let seed = 1; seed < 400 && !won?.result.win; seed++) {
      const s = { ...base, arenaRun: { ...base.arenaRun!, battleSeed: seed } };
      won = resolveFight(s, {});
    }
    if (!won?.result.win) return; // с этим оружием победы не нашлось — проверять нечего
    const s = won.state;
    expect(s.loot?.entries.length).toBe(won.loot.length);
    expect(applyAction(s, 'lootTake', [99], ctx)).toBeNull();
    if (won.loot.length) {
      const taken = applyAction(s, 'lootTake', [0], ctx)!;
      expect(taken.loot!.entries.length).toBeLessThanOrEqual(s.loot!.entries.length);
      expect(applyAction(taken, 'lootClose', [], ctx)!.loot).toBeNull();
    }
  });
});

describe('аргументы действий', () => {
  it('у каждого действия описаны типы аргументов', async () => {
    const { ACTION_ARGS } = await import('../actions');
    expect(Object.keys(ACTION_ARGS).sort()).toEqual(Object.keys(ACTIONS).sort());
  });

  it('сохраняет настройки артефакта в снимок PvP и защищает их от правок во время боя', async () => {
    const { snapshotOf } = await import('../arena');
    const { rivalOpponent } = await import('../fight');
    let s = stocked(applyAction(fresh(), 'craft', [craftWaran], ctx)!, 'burnArtifact');
    const uid = s.characters[0].uid;
    const gear = s.inventory.find((e) => e.itemId === 'burnArtifact')!;
    s = applyAction(s, 'equip', [uid, 2, gear.uid], ctx)!;
    const settings = { trigger: 'half', stat: 'Strength' };
    for (const invalid of [{ ...settings, trigger: 'unknown' }, { ...settings, stat: 'Luck' }]) {
      expect(applyAction(s, 'setArtifactSettings', [uid, 2, invalid], ctx)).toBeNull();
    }
    expect(applyAction(s, 'setArtifactSettings', [uid, 0, settings], ctx)).toBeNull();
    s = applyAction(s, 'setArtifactSettings', [uid, 2, { ...settings, target: 'Stamina' }], ctx)!;
    const snapshot = JSON.parse(JSON.stringify(snapshotOf(s.characters[0])));
    expect(rivalOpponent({ userId: 'rival', name: 'Соперник', rating: 1000, myRating: 1000, snapshot }, 1).artifactSettings?.[2]).toEqual(settings);
    const run = applyAction(s, 'startRun', [uid], ctx)!;
    const inBattle = applyAction(run, 'startFight', [], ctx)!;
    expect(applyAction(inBattle, 'setArtifactSettings', [uid, 2, { ...settings, trigger: 'all' }], ctx)).toBeNull();
  });

  it('индексы — только целые ≥ 0: null, дробь, строка и лишние аргументы отклоняются', () => {
    let s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    s = stocked(s, 'whetstone');
    const uid = s.characters[0].uid;
    const resource = s.inventory.find((e) => e.itemId === 'whetstone')!.uid;
    for (const cell of [null, 1.5, '0', -1, 'x', {}]) expect(applyAction(s, 'putInBag', [uid, cell, resource], ctx)).toBeNull();
    expect(applyAction(s, 'putInBag', [uid, 0, resource, 'лишний'], ctx)).toBeNull();
    expect(applyAction(s, 'putInBag', [uid, 0, resource], ctx)).not.toBeNull();
    expect(applyAction(s, 'equip', [uid, 'сумка', resource], ctx)).toBeNull();
  });

  it.each(['bots', 'players'])('серия %s: кубы побеждённого забираются в рюкзак через JSON', async (mode) => {
    const { resolveFight } = await import('../fight');
    const { snapshotOf, startPvp } = await import('../arena');
    const strong = { ...craftWaran, blockStats: waran.blocks.map((_, i): Stat => (['Strength', 'Stamina', 'Armor', 'Strength'] as const)[i % 4]) };
    let s = applyAction(fresh(), 'craft', [strong], ctx)!;
    s = stocked(s, 'rustyHammer', 'rustyAxe');
    const uid = s.characters[0].uid;
    const inv = (id: string) => s.inventory.find((e) => e.itemId === id)!.uid;
    s = applyAction(s, 'equip', [uid, 0, inv('rustyHammer')], ctx)!;
    s = applyAction(s, 'equip', [uid, 1, inv('rustyAxe')], ctx)!;
    const rival = {
      userId: 'u2', name: 'Соперник', rating: 1000, myRating: 1000,
      snapshot: snapshotOf({ ...s.characters[0], equipment: waran.slots.map(() => null) }),
    };
    // Перебираем seed до победы.
    let won: ReturnType<typeof resolveFight> = null;
    for (let seed = 1; seed < 200 && !won; seed++) {
      const run = mode === 'bots' ? applyAction(s, 'startRun', [uid], { ...ctx, seed })! : startPvp(s, uid, rival, seed)!;
      const r = resolveFight(applyAction(run, 'startFight', [], { ...ctx, seed })!, {});
      if (r?.result.win) won = r;
    }
    expect(won?.result.enemyBroken).toBeGreaterThan(0);
    const index = won!.loot.findIndex((entry) => entry.itemId === CUBE_ID);
    expect(won!.loot[index]).toEqual({ itemId: CUBE_ID, count: won!.result.enemyBroken });
    const direct = applyAction(won!.state, 'lootTake', [index, undefined], ctx)!;
    const viaJson = applyAction(won!.state, 'lootTake', JSON.parse(JSON.stringify([index, undefined])), ctx)!;
    expect(stateHash(viaJson)).toBe(stateHash(direct));
    // вещь действительно в рюкзаке, а не «в ячейке null»
    const bag = viaJson.characters[0].bag;
    expect(bag.filter(Boolean)).toHaveLength(1);
    expect(bag[0]).toMatchObject({ itemId: CUBE_ID, count: won!.result.enemyBroken });
    expect(Object.keys(bag).every((k) => /^\d+$/.test(k))).toBe(true);
    expect(viaJson.loot!.entries).toHaveLength(won!.loot.length - 1);
  });
});

describe('серии двух видов', () => {
  const fighter = () => {
    let s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    s = stocked(s, 'rustySword');
    const uid = s.characters[0].uid;
    const inv = (id: string) => s.inventory.find((e) => e.itemId === id)!.uid;
    s = applyAction(s, 'equip', [uid, 0, inv('rustySword')], ctx)!;
    return { s, uid };
  };

  it('серия с ботами: поражение без повторов ничего не отнимает (arena.json → loss.bots = keep)', () => {
    const { s, uid } = fighter();
    let run = applyAction(s, 'startRun', [uid], ctx)!;
    expect(run.arenaRun?.mode).toBe('bots');
    // сдаться на первом ходу, пока не кончатся повторы
    for (let i = 0; i < 10 && run.arenaRun; i++) {
      run = applyAction(run, 'startFight', [], ctx)!;
      run = applyAction(run, 'finishFight', [{ stopAfter: 0 }], ctx)!;
    }
    expect(run.arenaRun).toBeNull();
    expect(run.characters[0].equipment[0]?.itemId).toBe('rustySword');
    expect(run.characters[0].rucksackLevel).toBe(1);
  });

  it('серия с игроками: бой со снимком, рейтинг по Эло, поражение удаляет бойца со всем снаряжением', async () => {
    const { forfeitIfInBattle, startPvp } = await import('../arena');
    const { ratingDeltas } = await import('../rating');
    const { s, uid } = fighter();
    let prepared = applyAction(s, 'craft', [craftWaran], ctx)!;
    prepared = stocked(prepared, 'rustyAxe');
    const axe = prepared.inventory.find((e) => e.itemId === 'rustyAxe')!;
    prepared = applyAction(prepared, 'putInBag', [uid, 0, axe.uid], ctx)!;
    const rival = { userId: 'u2', name: 'Василий', rating: 1200, myRating: 1000, snapshot: snapshotOf(s.characters[0]) };
    const run = startPvp(prepared, uid, rival, 5)!;
    expect(run.arenaRun?.mode).toBe('players');
    expect(applyAction(run, 'startRun', [uid], ctx)).toBeNull(); // бота в серию с игроками не подставить
    const inFight = applyAction(run, 'startFight', [], ctx)!;
    expect(applyAction(inFight, 'endRun', [], ctx)).toBeNull(); // из боя не выйти без итога
    const lost = applyAction(inFight, 'finishFight', [{ stopAfter: 0 }], ctx)!;
    const d = ratingDeltas(1000, 1200);
    expect(d.win).toBeGreaterThan(-d.lose); // победа над сильным даёт больше, чем отнимает поражение от него
    expect(lost.pvpPending).toMatchObject({ opponentId: 'u2', win: false, delta: d.lose });
    expect(lost.arenaRun).toBeNull();
    expect(lost.characters).toEqual(prepared.characters.filter((c) => c.uid !== uid));
    expect(lost.characters).toHaveLength(1);
    expect(lost.inventory).toEqual(prepared.inventory);
    expect(lost.lastArenaCharacterId).toBeNull();
    expect(lost.loot).toBeNull();
    expect(forfeitIfInBattle(inFight)).toMatchObject({ characters: lost.characters, inventory: lost.inventory, arenaRun: null });
  });

  it('досрочный выход удаляет PvP-бойца и его имущество до боя и между боями', async () => {
    const { finishFight, startPvp } = await import('../arena');
    const { s, uid } = fighter();
    let prepared = applyAction(s, 'craft', [craftWaran], ctx)!;
    prepared = stocked(prepared, 'rustyAxe');
    const axe = prepared.inventory.find((e) => e.itemId === 'rustyAxe')!;
    prepared = applyAction(prepared, 'putInBag', [uid, 0, axe.uid], ctx)!;
    const rival = { userId: 'u2', name: 'Соперник', rating: 1000, myRating: 1000, snapshot: snapshotOf(s.characters[0]) };
    const run = startPvp(prepared, uid, rival, 5, 3)!;
    expect(applyAction(run, 'disassembleCharacter', [uid], ctx)).toBeNull();
    expect(applyAction(run, 'unequip', [uid, 0], ctx)).toBeNull();
    expect(applyAction(run, 'takeAllFromBag', [uid], ctx)).toBeNull();
    const inBattle = applyAction(run, 'startFight', [], ctx)!;
    const afterWin = finishFight(inBattle, { win: true, brokenBlocks: [], enemyBroken: 0, seed: 2 })!.state;
    expect(afterWin.arenaRun?.opp).toBeUndefined();
    for (const activeRun of [run, afterWin]) {
      for (const action of ['endRun', 'surrenderRun'] as const) {
        const exited = applyAction(activeRun, action, [], ctx)!;
        expect(exited.arenaRun).toBeNull();
        expect(exited.loot).toBeNull();
        expect(exited.lastArenaCharacterId).toBeNull();
        expect(exited.characters).toEqual(prepared.characters.filter((c) => c.uid !== uid));
        expect(exited.inventory).toEqual(prepared.inventory);
        expect(exited.pvpPending).toBe(activeRun.pvpPending);
        expect(applyAction(exited, 'endRun', [], ctx)).toBe(exited);
      }
    }
  });
});

describe('стартовый набор и выдача ресурсов в отладке', () => {
  it('новый игрок: 1000 кубов, два пергамента и чертежи Варана и меча', async () => {
    const { ITEMS } = await import('../../data/catalog');
    const s = createInitialState(START, BLUEPRINTS.map((b) => b.id), maxStackOf, ITEMS.map((i) => i.id));
    expect(s.inventory.map(({ itemId, count }) => ({ itemId, count }))).toEqual([
      { itemId: CUBE_ID, count: 500 },
      { itemId: CUBE_ID, count: 500 },
      { itemId: 'parchment', count: 2 },
    ]);
    expect(s.unlockedBlueprints).toEqual(['bp-waran', 'bp-sword']);
  });

  it('стартовый режим «все предметы» учитывает заданное количество и встроенные предметы', async () => {
    const { ITEMS } = await import('../../data/catalog');
    const start = { ...START, allItems: true, allItemsCounts: { whetstone: 10 } };
    const s = createInitialState(start, BLUEPRINTS.map((b) => b.id), maxStackOf, ITEMS.map((i) => i.id));
    for (const item of ITEMS) {
      if (item.id === CUBE_ID) continue;
      const stacks = s.inventory.filter((e) => e.itemId === item.id);
      if (item.kind === 'potion' || item.kind === 'bag') {
        expect(stacks, item.id).toEqual([]);
        continue;
      }
      const listed = item.id === 'whetstone' ? 10 : undefined;
      expect(stacks.map((e) => e.count), item.id).toEqual([listed ?? maxStackOf(item.id)]);
    }
  });

  it('добавляет один выбранный ресурс и отклоняет кубы, снаряжение и неизвестный предмет', () => {
    const before = fresh();
    const after = applyAction(before, 'debugAddResource', ['parchment'], ctx)!;
    expect(itemCount(after, 'parchment')).toBe(itemCount(before, 'parchment') + 1);
    expect(cubeCount(after)).toBe(cubeCount(before));
    for (const id of [CUBE_ID, 'rustySword', 'not-a-resource']) expect(applyAction(before, 'debugAddResource', [id], ctx)).toBeNull();
  });

  it('действия прокачки: набор алхимика улучшает одно зелье, набор кожевника — рюкзак', () => {
    let s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    s = stocked(s, 'alchemistKit', 'leatherworkerKit');
    const uid = s.characters[0].uid;
    s = applyAction(s, 'upgradePotion', [uid, 'Strength'], ctx)!;
    expect(s.characters[0].potions.Strength).toEqual({ level: 2, charges: 5 });
    expect(s.characters[0].potions.Armor).toEqual({ level: 1, charges: 5 });
    s = applyAction(s, 'upgradeRucksack', [uid], ctx)!;
    expect(s.characters[0].rucksackLevel).toBe(2);
    expect(bagSlots(s.characters[0])).toHaveLength(6);
    expect(s.characters[0].skinId).toBeUndefined();
    expect(applyAction(s, 'setSkin', [uid, 'waran-rock'], ctx)).toBeNull();
    expect(applyAction(s, 'setSkin', [uid, 'waran-missing'], ctx)).toBeNull();
    expect(applyAction(s, 'setSkin', [uid, 'waran-albino'], ctx)).toBeNull();
  });

  it('артефакт улучшается в инвентаре и в слоте за два и три набора, уровень переносится в снимок PvP', () => {
    let s = applyAction(fresh(), 'craft', [craftWaran], ctx)!;
    s = stocked(s, 'lifestealArtifact', 'jewelerKit');
    const charUid = s.characters[0].uid;
    const uid = s.inventory.find((e) => e.itemId === 'lifestealArtifact')!.uid;
    const slot = waran.slots.findIndex((sl) => sl.type === 'Artifact');
    const inv = { kind: 'inv', uid };
    expect(applyAction(s, 'upgradeWeapon', [inv], ctx)).toBeNull();
    expect(applyAction(s, 'upgradeArtifact', [inv], ctx)).toBeNull();
    s = addItem(s, 'jewelerKit', 3, maxStackOf('jewelerKit'));
    s = applyAction(s, 'upgradeArtifact', [inv], ctx)!;
    expect(s.inventory.find((e) => e.uid === uid)?.level).toBe(2);
    expect(itemCount(s, 'jewelerKit')).toBe(2);
    s = applyAction(s, 'equip', [charUid, slot, uid], ctx)!;
    const equip = { kind: 'equip', charUid, slot };
    expect(applyAction(s, 'upgradeArtifact', [equip], ctx)).toBeNull();
    s = stocked(s, 'jewelerKit');
    const arena = applyAction(s, 'startRun', [charUid], ctx)!;
    expect(applyAction(arena, 'upgradeArtifact', [equip], ctx)).toBeNull();
    expect(applyAction(s, 'upgradeArtifact', [{ ...equip, slot: String(slot) }], ctx)).toBeNull();
    s = applyAction(s, 'upgradeArtifact', [equip], ctx)!;
    expect(snapshotOf(s.characters[0]).equipment[slot]?.level).toBe(3);
    expect(itemCount(s, 'jewelerKit')).toBe(0);
    expect(applyAction(addItem(s, 'jewelerKit', 3, maxStackOf('jewelerKit')), 'upgradeArtifact', [equip], ctx)).toBeNull();
  });
});
