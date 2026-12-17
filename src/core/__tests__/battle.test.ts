import { describe, expect, it } from 'vitest';
import { COMBAT, getItem } from '../../data/catalog';
import { STATS, type EquipmentItem, type Stat, type Vec3 } from '../../data/types';
import {
  BLOCK_DURABILITY, CRIT_MULTIPLIER, DEFAULT_TARGET, FIST, perkOf, MAX_TURNS, applyEffect, createBattle, createFighter, normalizeTarget, runToEnd, step, digGoal, digPreview,
  digTarget, cubesToDisable, critOf, damageBlock, dodgeOf, slotDamageValue, staminaRegenOf, STAMINA_REGEN, THRESHOLDS, type FighterInput, type BattleState, type Fighter,
} from '../battle';
import { OPPONENT_PRESETS, generateOpponent, opponentFromPreset } from '../opponent';
import { createRng } from '../rng';
import { chainDepth, spreadCells } from '../spread';
import { DAMAGE_LEVEL, damageCondition, damageScaling } from '../character';

const stats38: Stat[] = [...Array(13).fill('Strength'), ...Array(13).fill('Dexterity'), ...Array(12).fill('Stamina')];
const item = (id: string) => getItem(id) as EquipmentItem;
const me = (equipment: Array<EquipmentItem | null> = [item('rustyAxe'), item('rustySword'), null, null, null]): FighterInput => ({
  name: 'Я', blueprintId: 'bp-lobster', blockStats: stats38, equipment,
});

describe('rng', () => {
  it('один seed — одна последовательность', () => {
    const a = createRng(42), b = createRng(42);
    expect([a.next(), a.next(), a.int(1, 6)]).toEqual([b.next(), b.next(), b.int(1, 6)]);
  });
});

describe('бой', () => {
  it('один seed — один исход и тот же лог', () => {
    const opp = generateOpponent(7);
    const a = runToEnd(createBattle(123, me(), opp));
    const b = runToEnd(createBattle(123, me(), opp));
    expect(a.over).toEqual(b.over);
    expect(a.log).toEqual(b.log);
    expect(a.turn).toBeLessThanOrEqual(MAX_TURNS);
  });
  it('первым ходит игрок, дальше по очереди', () => {
    const b = createBattle(1, me(), generateOpponent(1));
    expect(step(b)[0]).toEqual({ t: 'turn', turn: 1, side: 'player' });
    expect(step(b)[0]).toEqual({ t: 'turn', turn: 2, side: 'enemy' });
  });
  it('ручной ход выбирает сторону и только один слот', () => {
    const b = createBattle(1, me(), me());
    const right = step(b, { side: 'enemy', slot: 1 });
    const left = step(b, { side: 'enemy', slot: 0 });
    expect(right[0]).toEqual({ t: 'turn', turn: 1, side: 'enemy' });
    expect(right.filter((e) => e.t === 'attack')).toEqual([expect.objectContaining({ side: 'enemy', slot: 1 })]);
    expect(left.filter((e) => e.t === 'attack')).toEqual([expect.objectContaining({ side: 'enemy', slot: 0 })]);
    expect(b.player.stamina).toBe(b.player.maxStamina);
  });
  it('ручной ход без атаки продвигает восстановление и откат выбранной стороны', () => {
    const b = createBattle(1, me(), me());
    b.enemy.slots[0].cooldown = 2;
    b.enemy.stamina = 0;
    expect(step(b, { side: 'enemy', slot: null })).toEqual([{ t: 'turn', turn: 1, side: 'enemy' }]);
    expect(b.enemy.slots[0].cooldown).toBe(1);
    expect(b.enemy.stamina).toBe(Math.min(b.enemy.maxStamina, staminaRegenOf(b.enemy)));
  });
  it('ручной запуск артефакта расходует ману один раз и минует порог разбитых кубов', () => {
    const actor = me([null, null, item('doubleDamageArtifact')]);
    actor.blockStats = stats38.map((stat, i) => i < 5 ? 'Intelligence' : stat);
    const b = createBattle(1, actor, me());
    expect(step(b, { side: 'player', slot: 2 })).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'player', slot: 2 }));
    expect(b.player.mana).toBe(b.player.maxMana - b.player.slots[2].ability!.manaCost);
    expect(b.player.slots[2].artifact!.remaining).toBe(b.player.slots[2].artifact!.charges);
    const remaining = b.player.mana;
    expect(step(b, { side: 'player', slot: 2 }).some((e) => e.t === 'artifact')).toBe(false);
    expect(b.player.mana).toBe(remaining);
  });
  it('разбитый куб снимает 1 очко своей характеристики', () => {
    const b = createBattle(1, me(), generateOpponent(1));
    const p = b.player;
    const str = p.stats.Strength;
    const k = p.blocks.findIndex((x) => x.stat === 'Strength');
    applyEffect(b, p, 'poison', k);
    p.blocks[k].hp = 1;
    // тик яда на ходу игрока
    step(b);
    expect(p.blocks[k].alive).toBe(false);
    expect(p.stats.Strength).toBeCloseTo(str - 1);
  });
  it('пустые руки бьют кулаком, у бойца без снаряжения есть шанс', () => {
    const b = createBattle(9, me([null, null, null, null, null]), generateOpponent(3));
    step(b);
    const atk = b.log.find((e) => e.t === 'attack');
    expect(atk && atk.t === 'attack' && atk.weapon).toBe('Кулак');
  });
  it('повторное наложение горения обновляет эффект без дубля', () => {
    const b = createBattle(11, me(), generateOpponent(1));
    const f = b.player;
    applyEffect(b, f, 'burn', 20);
    applyEffect(b, f, 'burn', 20); // повтор — обновление, без дубля
    expect(f.effects.filter((e) => e.id === 'burn' && e.block === 20)).toHaveLength(1);
    step(b);
    expect(b.log.some((e) => e.t === 'damage' && e.source === 'burn')).toBe(true);
  });
  it('горение трижды наносит 60 урона только подожжённому кубу', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const b = createBattle(seed, me(), generateOpponent(1));
      const cube = b.player.blocks[20];
      cube.hp = cube.maxHp = 200;
      applyEffect(b, b.player, 'burn', cube.index);
      for (let turn = 0; turn < 3; turn++) {
        step(b, { side: 'player', slot: null });
      }
      const ticks = b.log.filter((event) => event.t === 'damage' && event.source === 'burn');
      expect(ticks).toMatchObject(Array.from({ length: 3 }, () => ({ block: cube.index, damage: 60 })));
      expect(b.log.filter((event) => event.t === 'effect' && event.effect === 'burn')).toHaveLength(1);
      expect(cube.hp).toBe(20);
    }
  });
  it('противники — пресеты Sandbox: кубы подряд по характеристикам, оружие и камни, свой порядок атаки', () => {
    const o = opponentFromPreset(OPPONENT_PRESETS[1]);
    expect(o.blueprintId).toBe('bp-waran');
    expect(o.blockStats.slice(0, 10).every((s) => s === 'Dexterity')).toBe(true);
    expect(o.blockStats.filter((s) => s === 'Luck')).toHaveLength(7);
    expect(o.equipment[0]?.ability.effects).toContain('burn');
    expect(o.target![0]).toBe('Armor');
    const lob = opponentFromPreset(OPPONENT_PRESETS[0]);
    expect(lob.equipment[0]).toMatchObject({ id: 'rustyDagger', itemLevel: 3 }) // пресет 10 → потолок 3;
    expect(generateOpponent(5, { except: 'bp-waran/Dexterity' }).presetId).not.toBe('bp-waran/Dexterity');
    expect(generateOpponent(5)).toEqual(generateOpponent(5));
  });
  it('бой всегда заканчивается: смерть или лимит ходов', () => {
    for (let s = 0; s < 30; s++) {
      const b = runToEnd(createBattle(s, me(), generateOpponent(s)));
      expect(b.over).not.toBeNull();
      if (b.over!.reason === 'death') expect(Math.min(b.player.aliveBlocks, b.enemy.aliveBlocks)).toBe(0);
    }
  });
});

describe('пороги характеристик', () => {
  /** Разбить куб ровно его прочностью — без переноса остатка. */
  const smash = (b: BattleState, f: Fighter, stat: Stat, n: number) => {
    for (let k = 0; k < n; k++) {
      const blk = f.blocks.find((x) => x.alive && x.stat === stat)!;
      damageBlock(b, f, blk.index, blk.hp, 'attack');
    }
  };
  const disables = (b: BattleState) => b.log.filter((e) => e.t === 'disable');

  it('больше половины кубов характеристики разбито — характеристика отключается, событие одно', () => {
    const b = createBattle(1, me(), generateOpponent(1));
    const p = b.player; // Ловкости 13 кубов → порог 7
    expect(cubesToDisable(p, 'Dexterity')).toBe(7);
    expect(cubesToDisable(p, 'Luck')).toBeNull(); // кубов нет
    expect(cubesToDisable(p, 'Armor')).toBeNull(); // у брони порога нет
    // характеристик без кубов (Интеллект, Удача) отключены с начала боя
    expect(p.disabled).toEqual(['Intelligence', 'Luck']);
    smash(b, p, 'Dexterity', 6);
    expect(p.disabled).toEqual(['Intelligence', 'Luck']);
    expect(cubesToDisable(p, 'Dexterity')).toBe(1);
    smash(b, p, 'Dexterity', 2);
    expect(p.disabled).toEqual(['Intelligence', 'Luck', 'Dexterity']);
    expect(disables(b)).toEqual([{ t: 'disable', side: 'player', stat: 'Dexterity' }]);
    expect(dodgeOf(p)).toBe(0);
    // событие сразу после разбитого куба, который перешёл порог
    const k = b.log.findIndex((e) => e.t === 'disable');
    expect(b.log[k - 1]).toMatchObject({ t: 'break', stat: 'Dexterity' });
  });

  it('разбитые до боя кубы считаются: характеристика отключена с первого хода', () => {
    const dex = stats38.map((s, i) => (s === 'Dexterity' ? i : -1)).filter((i) => i >= 0).slice(0, 7);
    const f = createFighter('player', { ...me(), brokenBlocks: dex });
    expect(f.disabled).toEqual(['Dexterity', 'Intelligence', 'Luck']);
    expect(cubesToDisable(f, 'Dexterity')).toBe(0);
  });

  it('Выносливость: порога нет (этап 4); разбитые кубы снижают максимум, а с ним и реген (0.0.70)', () => {
    const b = createBattle(1, me(), generateOpponent(1));
    const max0 = b.player.maxStamina;
    expect(cubesToDisable(b.player, 'Stamina')).toBeNull();
    smash(b, b.player, 'Stamina', 7);
    expect(b.player.disabled).not.toContain('Stamina');
    expect(b.player.maxStamina).toBeCloseTo(max0 - 7);
    expect(staminaRegenOf(b.player)).toBeCloseTo(STAMINA_REGEN + COMBAT.stamina.regenShare * (max0 - 7));
  });

  it('Сила: силовое оружие бьёт ×0.6 поверх штрафа за потерянные очки', () => {
    const b = createBattle(1, me(), generateOpponent(1));
    const p = b.player;
    const axe = p.slots[0]; // топор — Сила
    const before = slotDamageValue(p, axe);
    const str0 = p.stats.Strength;
    smash(b, p, 'Strength', 7);
    expect(p.disabled).toContain('Strength');
    expect(slotDamageValue(p, axe) / before).toBeCloseTo(damageCondition(str0, p.stats.Strength) * THRESHOLDS.strengthWeaponMultiplier, 5);
  });

});

describe('раскопка', () => {
  /** Перед кубом i в его столбике есть живой куб? */
  const covered = (f: Fighter, i: number) => {
    const col = f.columns.find((c) => c.includes(i))!;
    return col.slice(0, col.indexOf(i)).some((j) => f.blocks[j].alive);
  };
  /** Сколько живых кубов закрывает ближайший куб характеристики stat в лучшем столбике. */
  const bestCost = (f: Fighter, stat: Stat) =>
    Math.min(...f.columns.map((col) => {
      const alive = col.filter((j) => f.blocks[j].alive);
      const k = alive.findIndex((j) => f.blocks[j].stat === stat);
      return k < 0 ? Infinity : k;
    }));

  it(`прочность куба — ${BLOCK_DURABILITY} (combat.json)`, () => {
    const b = createBattle(1, me(), generateOpponent(1));
    expect(b.enemy.blocks.every((x) => x.hp === BLOCK_DURABILITY)).toBe(true);
  });

  it('бьём только передний живой куб столбика, и по самому короткому пути к главной цели', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const e = createFighter('enemy', generateOpponent(seed));
      const order = normalizeTarget(createRng(seed).shuffle(STATS));
      let alive = e.blocks.filter((x) => x.alive).length;
      while (alive > 0) {
        const goal = digGoal(order, e)!;
        const i = digTarget(order, e)!;
        expect(covered(e, i)).toBe(false);
        // столбик выбранного куба ведёт к главной цели не длиннее любого другого
        const col = e.columns.find((c) => c.includes(i))!.filter((j) => e.blocks[j].alive);
        expect(col.findIndex((j) => e.blocks[j].stat === goal)).toBe(bestCost(e, goal));
        e.blocks[i].alive = false;
        alive--;
      }
    }
  });

  it('главная цель открыта — бьём её сразу; цели нет — следующая характеристика приоритета', () => {
    const e = createFighter('enemy', me());
    const front = e.columns.map((c) => c[0]);
    const stat = e.blocks[front[0]].stat;
    expect(e.blocks[digTarget([stat, ...STATS.filter((x) => x !== stat)], e)!].stat).toBe(stat);
    const p = createFighter('player', { ...me(), target: ['Luck', 'Stamina'] });
    expect(digGoal(p.target, e)).toBe('Stamina'); // удачи у цели нет
    expect(normalizeTarget(['Luck', 'Luck'])).toEqual(['Luck', ...DEFAULT_TARGET.filter((s) => s !== 'Luck')]);
  });

  it('предпросмотр: тот же порядок, что дадут удары, если каждый ломает куб', () => {
    const e = createFighter('enemy', generateOpponent(3));
    const order = normalizeTarget(['Stamina', 'Luck']);
    const preview = digPreview(order, e, 5);
    expect(new Set(preview).size).toBe(5);
    for (const i of preview) {
      expect(digTarget(order, e)).toBe(i);
      e.blocks[i].alive = false;
    }
  });

  it('carry (кулак, оружие без схемы): остаток уходит в следующий куб раскопки', () => {
    const big = { ...item('rustyHammer'), pattern: undefined, itemLevel: 1, ability: { ...item('rustyHammer').ability, damage: 500 } };
    const b = createBattle(5, me([big, null, null, null, null]), generateOpponent(1));
    b.player.disabled.push('Luck'); // без крита
    b.enemy.disabled.push('Dexterity'); // без уворота
    b.enemy.stats.Armor = 0;
    const preview = digPreview(b.player.target, b.enemy, 40);
    step(b);
    const hits = b.log.filter((e) => e.t === 'damage' && e.side === 'enemy' && e.source === 'attack');
    expect(hits.length).toBeGreaterThan(1); // удар ~670 больше прочности куба — минимум один перенос
    expect(hits[0]).toMatchObject({ block: preview[0], spread: false });
    // переносы идут ровно по порядку раскопки
    hits.forEach((e, k) => expect(e.t === 'damage' && e.block).toBe(preview[k]));
    expect(hits.slice(1).every((e) => e.t === 'damage' && e.spread)).toBe(true);
  });
});

describe('схемы ударов', () => {
  /** Бой: у игрока одно оружие с уроном damage; без крита, уворота и брони у цели. */
  const setup = (id: string, damage: number, seed = 5) => {
    const w = { ...item(id), itemLevel: 1, ability: { ...item(id).ability, damage, staminaCost: 0 } };
    const b = createBattle(seed, me([w, null, null, null, null]), generateOpponent(seed));
    b.player.disabled.push('Luck');
    b.enemy.disabled.push('Dexterity');
    b.enemy.stats.Armor = 0;
    return b;
  };
  const hitsOf = (b: BattleState) => b.log.filter((e): e is Extract<typeof e, { t: 'damage' }> => e.t === 'damage' && e.side === 'enemy' && e.source === 'attack');

  it('precise: остаток — цепочкой вглубь своего столбика, без ограничения дальности (0.0.73)', () => {
    const z = (f: Fighter, i: number) => Math.round(f.blocks[i].pos[2]);
    const small = setup('rustyKnife', 40);
    step(small);
    expect(hitsOf(small)).toHaveLength(1); // меньше прочности — переноса нет
    const b = setup('rustyKnife', 450);
    step(b);
    const h = hitsOf(b);
    expect(h.length).toBeGreaterThan(1);
    expect(h[0].spread).toBe(false);
    // все переносы — в том же столбике, каждый следующий глубже предыдущего
    for (let k = 1; k < h.length; k++) {
      expect(b.enemy.colOf[h[k].block]).toBe(b.enemy.colOf[h[0].block]);
      expect(z(b.enemy, h[k].block)).toBeLessThan(z(b.enemy, h[k - 1].block));
    }
  });

  it('precise: половина брони не действует', () => {
    const b = setup('rustyKnife', 8);
    b.enemy.stats.Armor = 12; // 50% до пробития, 25% после
    step(b);
    const atk = b.log.find((e) => e.t === 'attack' && e.side === 'player');
    expect(atk && atk.t === 'attack' && atk.absorbed / (atk.damage + atk.absorbed)).toBeCloseTo(0.25, 5);
  });

  const zAt = (f: Fighter, i: number) => Math.round(f.blocks[i].pos[2]);

  it('копьё минует два живых куба перед целью и переносит остаток на одну клетку за ней', () => {
    const probe = setup('rustySpear', 500);
    const col = probe.enemy.columns.find((c) => c.length >= 4 && c.slice(0, 4).every((j, k) => k === 0 || zAt(probe.enemy, c[k - 1]) - zAt(probe.enemy, j) === 1))!;
    expect(col).toBeDefined();
    const run = (goal: number, dead: number[] = [], burn = false) => {
      const b = setup('rustySpear', 500);
      const alive = col.slice(0, 4).filter((i) => !dead.includes(i));
      b.player.target = normalizeTarget(['Intelligence']);
      for (const cube of b.enemy.blocks) {
        cube.alive = alive.includes(cube.index);
        cube.stat = cube.index === goal ? 'Intelligence' : 'Armor';
      }
      b.enemy.aliveBlocks = alive.length;
      if (burn) b.player.slots[0].ability = { ...b.player.slots[0].ability!, effects: ['burn'] };
      expect(digPreview(b.player.target, b.enemy, 1, 'pierce')).toEqual([goal === col[3] ? col[0] : goal]);
      step(b);
      if (burn) expect(b.log.some((event) => event.t === 'effect' && event.side === 'enemy')).toBe(false);
      return hitsOf(b).map((e) => e.block);
    };
    expect(run(col[2])).toEqual([col[2], col[3]]);
    expect(run(col[3])).toEqual([col[0], col[1]]);
    expect(run(col[0], [col[1]])).toEqual([col[0]]);
    expect(run(col[2], [], true)).toEqual([col[2], col[3]]);
  });

  it.each([
    [1, 3, 19],
    [2, 4, 15],
    [3, 4, 16],
  ])('кинжал ур. %i: %i укола по %i одной серией в любой руке', (level, hits, damage) => {
    const dagger = { ...item('rustyDagger'), itemLevel: level };
    const sword = item('rustySword');
    for (const [main, off] of [[dagger, null], [null, dagger], [sword, dagger], [dagger, dagger]]) {
      const b = createBattle(3, me([main, off, null, null, null]), me([null, null, null, null, null]));
      b.enemy.disabled.push('Dexterity');
      const stamina = b.player.stamina;
      const events = step(b);
      const scaled = damage * damageScaling(b.player.entryStats.Dexterity, DAMAGE_LEVEL);
      for (const [slot, weapon] of [main, off].entries()) {
        if (weapon !== dagger) continue;
        const attacks = events.filter((e): e is Extract<typeof e, { t: 'attack' }> => e.t === 'attack' && e.side === 'player' && e.slot === slot);
        expect(attacks).toHaveLength(hits);
        for (const attack of attacks) expect(attack.damage).toBeCloseTo(scaled, 8);
        expect(b.player.slots[slot].cooldown).toBe(1);
      }
      const spent = (main === dagger ? 1 : main?.ability.staminaCost ?? 0) + (off === dagger ? 1 : 0);
      expect(b.player.stamina).toBe(stamina - spent);
    }
  });

  it.each([[1, 3], [2, 4], [3, 4]])('кинжал ур. %i: одна проверка уворота на %i укола', (itemLevel, hits) => {
    const dagger = { ...item('rustyDagger'), itemLevel };
    for (const evade of [true, false]) {
      const b = createBattle(3, me([dagger]), me([]));
      const stamina = b.player.stamina;
      expect(dodgeOf(b.enemy)).toBeGreaterThan(0);
      // При повторной проверке следующий шарик дал бы противоположный исход.
      b.enemy.bags.dodge.marbles = [!evade, evade];
      const events = step(b);
      const attacks = events.filter((event) => event.t === 'attack');
      expect(attacks.map((event) => event.outcome)).toEqual(evade ? ['evade'] : Array(hits).fill('hit'));
      expect(events.filter((event) => event.t === 'damage' && (evade || !event.spread))).toHaveLength(evade ? 0 : hits);
      expect(b.enemy.bags.dodge.marbles).toEqual([!evade]);
      expect(b.player.stamina).toBe(stamina - dagger.ability.staminaCost);
      expect(b.player.slots[0].cooldown).toBe(dagger.ability.cooldown);
    }
  });

  it('при двух кинжалах уворот первой серии не отменяет вторую', () => {
    const dagger = item('rustyDagger');
    const b = createBattle(3, me([dagger, dagger]), me([]));
    b.enemy.bags.dodge.marbles = [false, true];
    const attacks = step(b).filter((event) => event.t === 'attack');
    expect(attacks.map(({ slot, outcome }) => [slot, outcome])).toEqual([[0, 'evade'], [1, 'hit'], [1, 'hit'], [1, 'hit']]);
    expect(b.enemy.bags.dodge.marbles).toEqual([]);
  });
});

describe('две руки (0.0.54)', () => {
  it.each([[1, 4, 1], [2, 4, 1], [3, 3, 2]])('два меча ур. %i за %i выносливости каждый: %i атаки при запасе 7', (itemLevel, cost, attacks) => {
    const sword = { ...item('rustySword'), itemLevel };
    const brokenBlocks = stats38.flatMap((stat, i) => stat === 'Stamina' ? [i] : []).slice(2);
    const b = createBattle(4, { ...me([sword, sword]), brokenBlocks }, generateOpponent(4));
    expect(b.player.maxStamina).toBe(7);
    expect(b.player.slots.slice(0, 2).map((slot) => slot.ability?.staminaCost)).toEqual([cost, cost]);
    expect(step(b).filter((event) => event.t === 'attack')).toHaveLength(attacks);
  });

  it('меч и кинжал помещаются в базовый запас выносливости в любом порядке', () => {
    const sword = item('rustySword'), dagger = item('rustyDagger');
    for (const equipment of [[sword, dagger], [dagger, sword]]) {
      const input = me(equipment);
      input.blockStats = stats38.map((stat) => stat === 'Stamina' ? 'Armor' : stat);
      const b = createBattle(4, input, generateOpponent(4));
      expect(b.player.maxStamina).toBe(5);
      const attacks = step(b).filter((event) => event.t === 'attack');
      expect(new Set(attacks.map((event) => event.slot))).toEqual(new Set([0, 1]));
      expect(b.player.stamina).toBe(0);
    }
  });

  it('снижение расхода не меняет атаку одиночного кинжала при базовой выносливости', () => {
    const dagger = item('rustyDagger');
    const previous = { ...dagger, ability: { ...dagger.ability, staminaCost: 3 } };
    const blockStats = stats38.map((stat) => stat === 'Stamina' ? 'Armor' : stat);
    const fight = (weapon: EquipmentItem) => runToEnd(createBattle(4, { ...me([weapon]), blockStats }, generateOpponent(4)));
    expect(fight(dagger).log).toEqual(fight(previous).log);
  });

  it('обе готовые руки бьют за ход, стамина — за каждую; кулдауны свои', () => {
    const axe = item('rustyAxe'), sword = item('rustySword');
    const b = createBattle(4, me([axe, sword, null, null, null]), generateOpponent(4));
    const st = b.player.stamina;
    step(b);
    const slots = new Set(b.log.filter((e) => e.t === 'attack' && e.side === 'player').map((e) => (e as { slot: number }).slot));
    expect([...slots].sort()).toEqual([0, 1]);
    expect(b.player.stamina).toBe(Math.min(b.player.maxStamina, st + staminaRegenOf(b.player)) - axe.ability.staminaCost - sword.ability.staminaCost);
    expect(b.player.slots[0].cooldown).toBe(axe.ability.cooldown);
    expect(b.player.slots[1].cooldown).toBe(sword.ability.cooldown);
  });

  it('на вторую руку не хватает стамины — бьёт только первая', () => {
    const axe = item('rustyAxe'), sword = item('rustySword');
    const b = createBattle(4, me([axe, sword, null, null, null]), generateOpponent(4));
    // бюджет на ход — ровно на топор (реген = регенBase + доля × максимум, не больше максимума)
    b.player.maxStamina = axe.ability.staminaCost;
    b.player.stamina = 0;
    step(b);
    const slots = b.log.filter((e) => e.t === 'attack' && e.side === 'player').map((e) => (e as { slot: number }).slot);
    expect(new Set(slots)).toEqual(new Set([0]));
  });

  it('кулак — только без оружия и одной рукой; с оружием пустая рука не бьёт', () => {
    const bare = createBattle(4, me([null, null, null, null, null]), generateOpponent(4));
    expect(bare.player.slots.filter((x) => x.ability === FIST)).toHaveLength(1);
    const one = createBattle(4, me([item('rustyAxe'), null, null, null, null]), generateOpponent(4));
    expect(one.player.slots.some((x) => x.ability === FIST)).toBe(false);
  });
});


describe('свойства уровня оружия (этап 8)', () => {
  const setup = (id: string, damage: number, level: number, seed = 5) => {
    const w = { ...item(id), itemLevel: level, ability: { ...item(id).ability, damage, staminaCost: 0, hits: 1 } };
    const b = createBattle(seed, me([w, null, null, null, null]), generateOpponent(seed));
    b.player.disabled.push('Luck');
    b.enemy.disabled.push('Dexterity');
    b.enemy.stats.Armor = 0;
    return b;
  };
  const hitsOf = (b: BattleState) => b.log.filter((e): e is Extract<typeof e, { t: 'damage' }> => e.t === 'damage' && e.side === 'enemy' && e.source === 'attack');
  const atkOf = (b: BattleState) => b.log.find((e): e is Extract<typeof e, { t: 'attack' }> => e.t === 'attack' && e.side === 'player')!;

  it('свойства всех уровней из combat.json; выше 3 считается как 3', () => {
    expect(perkOf({ id: 'rustyDagger', itemLevel: 1 })).toEqual({ depth: 1 });
    expect(perkOf({ id: 'rustyDagger', itemLevel: 2 })).toEqual({ depth: 2, armorIgnore: 1, hits: 4, damageMultiplier: 15 / 19 });
    expect(perkOf({ id: 'rustyDagger', itemLevel: 3 })).toEqual({ depth: 'all', armorIgnore: 1, critMultiplier: 3, hits: 4, damageMultiplier: 16 / 19 });
    expect(perkOf({ id: 'rustyDagger', itemLevel: 10 })).toEqual(perkOf({ id: 'rustyDagger', itemLevel: 3 }));
    expect(perkOf(null)).toEqual({});
  });

  it('урон от уровня не зависит', () => {
    const dmg = (level: number) => {
      const p = createBattle(1, me([{ ...item('rustySword'), itemLevel: level }, null, null, null, null]), generateOpponent(1)).player;
      return slotDamageValue(p, p.slots[0]);
    };
    expect(dmg(3)).toBe(dmg(1));
  });

  it('кинжал/нож ур. 2: броня игнорируется полностью', () => {
    for (const id of ['rustyDagger', 'rustyKnife']) {
      const b = setup(id, 8, 2);
      b.enemy.stats.Armor = 50;
      step(b);
      expect(atkOf(b).absorbed).toBe(0);
    }
  });

  it('нож ур. 3: крит ×3 вместо ×' + CRIT_MULTIPLIER, () => {
    const crit = (level: number) => {
      const b = setup('rustyKnife', 8, level);
      b.player.disabled = b.player.disabled.filter((s) => s !== 'Luck');
      b.player.bags.crit.marbles = Array(10).fill(true);
      step(b);
      const a = atkOf(b);
      expect(a.crit).toBe(true);
      return a.damage;
    };
    expect(crit(3) / crit(2)).toBeCloseTo(3 / CRIT_MULTIPLIER, 5);
  });

  it.each([
    ['rustySword', [3, 5, 7]],
    ['rustyDagger', [2, 3, Infinity]],
    ['rustyAxe', [3, 6, 9]],
    ['rustyHammer', [3, 6, 9]],
    ['rustyClub', [5, 6, 10]],
    ['rustySpear', [2, 3, Infinity]],
  ] as const)('%s: точная форма и количество клеток схемы', (id, counts) => {
    const weapon = item(id);
    const pattern = weapon.pattern!;
    for (const [i, count] of counts.entries()) {
      const perk = perkOf({ id, itemLevel: i + 1 });
      const cells = spreadCells(pattern, perk);
      expect(chainDepth(pattern, perk) === Infinity ? Infinity : cells.length + 1).toBe(count);
      expect(new Set(cells.map(({ d }) => d.join(','))).size).toBe(cells.length);
      for (const { d: [x, y, z] } of cells) {
        switch (id) {
          case 'rustySword':
            expect(y === 0 && z === 0 && Math.abs(x) > 0 && Math.abs(x) <= i + 1).toBe(true);
            break;
          case 'rustyAxe':
          case 'rustyHammer': {
            const [fixed, lateral] = id === 'rustyAxe' ? [x, y] : [y, x];
            expect(fixed === 0 && Math.abs(lateral) <= 1 && z >= -i && z <= 0 && (z < 0 || lateral !== 0)).toBe(true);
            break;
          }
          case 'rustyClub':
            expect(z === 0 ? (x === 0 || y === 0) && Math.abs(x + y) <= (i === 2 ? 2 : 1) : i > 0 && x === 0 && y === 0 && z === -1).toBe(true);
            break;
          default:
            expect(x === 0 && y === 0 && z < 0).toBe(true);
        }
      }
    }
  });

  it('топор начисляет точный остаток в занятые клетки переднего и заднего ряда', () => {
    const b = setup('rustyAxe', 400, 2);
    const target = b.enemy;
    const points: Vec3[] = [[0, 1, 0], [0, 0, 0], [0, 2, 0], [0, 0, -1], [0, 1, -1], [0, 2, -1], [1, 1, 0], [0, 1, -2]];
    target.blocks = points.map((pos, index) => ({ ...target.blocks[index], pos, alive: true, stat: index === 0 ? 'Intelligence' : 'Armor' }));
    target.aliveBlocks = points.length;
    target.columns = [[0, 4, 7], [1, 3], [2, 5], [6]];
    target.blockAt = new Map(points.map((pos, index) => [pos.join(','), index]));
    b.player.target = normalizeTarget(['Intelligence']);
    step(b);
    const [impact, ...spread] = hitsOf(b);
    expect(impact.block).toBe(0);
    const damage = (impact.damage - BLOCK_DURABILITY) / 2;
    expect(spread.map((event) => event.block)).toEqual([1, 2, 3, 4, 5]);
    for (const event of spread) expect(event.damage).toBeCloseTo(event.block < 3 ? damage : damage * COMBAT.weaponLevels.extraShare);
  });

  it('булава ур. 2–3: оглушение — цель пропускает ровно один ход', () => {
    const b = setup('rustyClub', 5, 2);
    b.player.bags.stun.marbles = Array(10).fill(true);
    step(b);
    expect(b.log.some((e) => e.t === 'stun' && e.side === 'enemy')).toBe(true);
    const enemyTurn = step(b);
    expect(enemyTurn).toContainEqual({ t: 'skip', side: 'enemy', reason: 'stunned' });
    expect(enemyTurn.some((e) => e.t === 'attack')).toBe(false);
    expect(b.enemy.stunned).toBe(false);
    // ур. 1 — не оглушает
    const b1 = setup('rustyClub', 5, 1);
    b1.player.bags.stun.marbles = Array(10).fill(true);
    step(b1);
    expect(b1.log.some((e) => e.t === 'stun')).toBe(false);
  });
});

describe('крит и уворот требуют живых кубов', () => {
  it('без кубов Ловкости уворота нет, без кубов Силы — крита', () => {
    const b = createBattle(1, { ...me(), blockStats: Array(38).fill('Stamina') }, generateOpponent(1));
    b.player.stats.Luck = 50;
    expect(critOf(b.player)).toBe(0);
    expect(dodgeOf(b.player)).toBe(0);
  });
  it('разбит последний куб Силы — крит 0, уворот остаётся', () => {
    const withLuck: Stat[] = [...stats38.slice(0, 34), ...Array(4).fill('Luck')];
    const b = createBattle(1, { ...me(), blockStats: withLuck }, generateOpponent(1));
    const p = b.player;
    p.stats.Luck = 50;
    expect(critOf(p)).toBeGreaterThan(0);
    p.blocks.forEach((blk, index) => {
      if (blk.stat === 'Strength') damageBlock(b, p, index, blk.hp, 'attack');
    });
    expect(critOf(p)).toBe(0);
    expect(dodgeOf(p)).toBeGreaterThan(0);
  });
  it('без шанса мешок крита не тянется', () => {
    const b = createBattle(1, { ...me(), blockStats: Array(38).fill('Stamina') }, generateOpponent(1));
    b.player.bags.crit.marbles = Array(10).fill(true);
    step(b);
    expect(b.player.bags.crit.marbles.length).toBe(10);
    expect(b.log.some((e) => e.t === 'attack' && e.side === 'player' && e.crit)).toBe(false);
  });
});

describe('характеристика без кубов отключена с начала боя', () => {
  it('нет кубов Силы — силовое оружие бьёт со штрафом; с кубами — без', () => {
    const noStr: Stat[] = [...Array(26).fill('Dexterity'), ...Array(12).fill('Stamina')];
    const weak = createFighter('player', { ...me([item('rustyAxe'), null, null, null, null]), blockStats: noStr });
    expect(weak.disabled).toContain('Strength');
    const one: Stat[] = ['Strength', ...noStr.slice(1)];
    const armed = createFighter('player', { ...me([item('rustyAxe'), null, null, null, null]), blockStats: one });
    expect(armed.disabled).not.toContain('Strength');
    // один куб даёт +1 к характеристике (чуть больше урона) и снимает штраф ×strengthWeaponMultiplier
    expect(slotDamageValue(weak, weak.slots[0]) / slotDamageValue(armed, armed.slots[0])).toBeLessThan(THRESHOLDS.strengthWeaponMultiplier + 0.01);
  });
  it('нет кубов Удачи — крита нет; нет кубов Ловкости — уворота нет', () => {
    const f = createFighter('player', { ...me(), blockStats: Array(38).fill('Strength') });
    expect(f.disabled).toEqual(['Dexterity', 'Intelligence', 'Luck']);
    f.stats.Luck = 50;
    expect(critOf(f)).toBe(0);
    expect(dodgeOf(f)).toBe(0);
  });
});
