import { describe, expect, it } from 'vitest';
import { EFFECTS, getItem } from '../../data/catalog';
import { itemRows, itemSummary, turns } from '../../data/labels';
import type { ArtifactSettings, EquipmentItem, Stat } from '../../data/types';
import { BLOCK_DURABILITY, applyEffect, createBattle, slotDamageValue, step, targetBlock, type BattleState, type FighterInput } from '../battle';
import { itemOf } from '../character';

const item = (id: string) => getItem(id) as EquipmentItem;
const shield: EquipmentItem = { ...item('reflectionArtifact'), id: 'testShield', name: 'Магический щит', artifact: { kind: 'shield' } };
const stats: Stat[] = Array.from({ length: 38 }, (_, i) => i < 3 ? 'Dexterity' : i < 9 ? 'Intelligence' : 'Strength');
const settings: ArtifactSettings = { trigger: 'first', stat: 'Dexterity' };
const fighter = (equipment: FighterInput['equipment'], config = settings): FighterInput => ({
  name: 'Боец', blueprintId: 'bp-lobster', blockStats: stats, equipment, artifactSettings: { 2: config },
});
const unarmed = { ...fighter([]), blockStats: stats.map((): Stat => 'Strength') };
const playerWith = (artifact: string | EquipmentItem, config = settings, weapon: EquipmentItem | null = null, itemLevel = 1) =>
  fighter([weapon, null, { ...(typeof artifact === 'string' ? item(artifact) : artifact), itemLevel }], config);

function breakByPoison(battle: BattleState, index: number) {
  battle.player.blocks[index].hp = 1;
  applyEffect(battle, battle.player, 'poison', index);
  battle.next = 'player';
  return step(battle);
}

describe('артефакты', () => {
  it('щит первого уровня блокирует два попадания, пропуск хода не расходует заряд', () => {
    const b = createBattle(4, playerWith(shield, { ...settings, stat: 'Strength' }), { ...unarmed, target: ['Strength'] });
    const startMana = b.player.mana;
    const activation = breakByPoison(b, stats.indexOf('Strength'));
    expect(activation).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'player', slot: 2 }));
    expect(activation).toContainEqual(expect.objectContaining({ t: 'attack', side: 'player' }));
    step(b, { side: 'enemy', slot: null });
    expect(b.player.slots[2].artifact?.remaining).toBe(2);
    b.next = 'enemy';
    for (let i = 0; i < 2; i++) {
      const events = step(b);
      expect(events).toContainEqual(expect.objectContaining({ t: 'attack', side: 'enemy', outcome: 'shield' }));
      expect(events.find((event) => event.t === 'artifactExpire')).toEqual(i === 0 ? undefined : { t: 'artifactExpire', side: 'player', slot: 2, item: 'Магический щит' });
      step(b);
    }
    expect(step(b)).toContainEqual(expect.objectContaining({ t: 'attack', side: 'enemy', outcome: 'hit' }));
    expect(b.player.mana).toBe(startMana - 5);
    expect(b.log.filter((event) => event.t === 'artifact')).toHaveLength(1);
  });

  it.each(['burn', 'poison'] as const)('эффект %s наносит урон защищённому кубу', (effect) => {
    const b = createBattle(4, playerWith(shield), unarmed);
    breakByPoison(b, 0);
    const cube = b.player.blocks.find((blk) => blk.alive && blk.stat === 'Dexterity')!;
    applyEffect(b, b.player, effect, cube.index);
    const hp = cube.hp;
    b.next = 'player';
    expect(step(b)).toContainEqual(expect.objectContaining({ t: 'damage', side: 'player', block: cube.index, source: effect }));
    expect(cube.hp).toBe(hp - EFFECTS[effect].damagePerTick!);
    expect(b.player.slots[2].artifact?.remaining).toBe(2);
  });

  it('магический щит пропускает урон от Зеркала отражения', () => {
    const enemy = { ...playerWith('reflectionArtifact'), target: ['Strength'] as const };
    const b = createBattle(4, playerWith(shield, { ...settings, stat: 'Strength' }), enemy);
    breakByPoison(b, stats.indexOf('Strength'));
    b.enemy.slots[2].artifact!.remaining = 2;
    const target = targetBlock(b.enemy, b.player)!;
    expect(b.player.blocks[target].stat).toBe('Strength');
    b.next = 'player';
    expect(step(b)).toContainEqual(expect.objectContaining({ t: 'damage', side: 'player', block: target, source: 'reflect' }));
  });

  it.each([['first', 1, 5], ['half', 2, 3], ['all', 3, 1]] as const)('порог %s срабатывает на нужном кубе и списывает свою цену', (trigger, count, cost) => {
    const b = createBattle(4, playerWith(shield, { ...settings, trigger }), unarmed);
    b.player.mana = cost;
    for (let i = 0; i < count; i++) {
      const fired = breakByPoison(b, i).some((event) => event.t === 'artifact');
      expect(fired).toBe(i + 1 === count);
      expect(b.player.mana).toBe(fired ? 0 : cost);
    }
  });

  it.each([['first', 1, 4], ['half', 2, 2], ['all', 3, 0]] as const)('порог %s не срабатывает при нехватке одной маны', (trigger, count, mana) => {
    const b = createBattle(4, playerWith(shield, { ...settings, trigger }), unarmed);
    b.player.mana = mana;
    for (let i = 0; i < count; i++) expect(breakByPoison(b, i).some((e) => e.t === 'artifact')).toBe(false);
    expect(b.player.mana).toBe(mana);
  });

  it('пройденный до боя порог, отключённый интеллект и нехватка маны не дают срабатывания', () => {
    const p = playerWith(shield);
    const alreadyBroken = createBattle(4, { ...p, brokenBlocks: [0] }, unarmed);
    expect(breakByPoison(alreadyBroken, 1).some((event) => event.t === 'artifact')).toBe(false);
    const disabled = createBattle(4, { ...p, brokenBlocks: [3, 4, 5, 6] }, unarmed);
    const empty = createBattle(4, p, unarmed);
    empty.player.mana = 2;
    for (const b of [disabled, empty]) {
      const mana = b.player.mana;
      expect(breakByPoison(b, 0).some((event) => event.t === 'artifact')).toBe(false);
      expect(b.player.mana).toBe(mana);
    }
  });

  it('перенаправляет 50% полного тика яда и расходует один заряд', () => {
    const b = createBattle(4, playerWith('reflectionArtifact'), unarmed);
    breakByPoison(b, 0);
    const before = b.enemy.blocks.reduce((hp, blk) => hp + blk.hp, 0);
    b.player.blocks[1].hp = 30;
    applyEffect(b, b.player, 'poison', 1);
    const events = step(b, { side: 'player', slot: null });
    expect(b.player.blocks[1].hp).toBe(10);
    expect(events.find((event) => event.t === 'artifactTransfer')).toMatchObject({ kind: 'reflect', from: 'player', fromBlock: 1 });
    expect(events.findIndex((event) => event.t === 'artifactTransfer')).toBeLessThan(events.findIndex((event) => event.t === 'damage' && event.source === 'reflect'));
    expect(events).toContainEqual(expect.objectContaining({ t: 'damage', side: 'enemy', source: 'reflect', damage: 20 }));
    expect(b.enemy.blocks.reduce((hp, blk) => hp + blk.hp, 0)).toBeLessThan(before);
    expect(events).toContainEqual({ t: 'artifactCharge', side: 'player', slot: 2, remaining: 1 });
    step(b, { side: 'enemy', slot: null });
    expect(b.player.slots[2].artifact?.remaining).toBe(1);
    expect(breakByPoison(b, 2)).toContainEqual({ t: 'artifactExpire', side: 'player', slot: 2, item: 'Зеркало отражения' });
  });

  it('делит удар на 300 до ограничения прочностью и тратит заряд за каждый отскок между Зеркалами', () => {
    const weapon: EquipmentItem = { ...item('rustySword'), pattern: 'carry' };
    const b = createBattle(4, playerWith('reflectionArtifact'), playerWith('reflectionArtifact', settings, weapon));
    for (const fighter of [b.player, b.enemy]) {
      fighter.stats.Armor = 0;
      fighter.disabled.push('Luck');
      fighter.slots[2].artifact!.remaining = 2;
    }
    const slot = b.enemy.slots[0];
    slot.ability = { ...slot.ability!, damage: slot.ability!.damage * 300 / slotDamageValue(b.enemy, slot) };
    b.player.blocks[targetBlock(b.enemy, b.player)!].hp = 50;
    const hp = (side: 'player' | 'enemy') => b[side].blocks.reduce((sum, cube) => sum + cube.hp, 0);
    const playerHp = hp('player'), enemyHp = hp('enemy');
    const events = step(b, { side: 'enemy', slot: 0 });
    expect(events.find((e) => e.t === 'attack')).toMatchObject({ damage: 150 });
    expect(events.flatMap((e) => e.t === 'artifactTransfer' ? [e.from] : [])).toEqual(['player', 'enemy', 'player', 'enemy']);
    expect(events.flatMap((e) => e.t === 'artifactExpire' ? [e.side] : [])).toEqual(['player', 'enemy']);
    expect(playerHp - hp('player')).toBeCloseTo(206.25);
    expect(enemyHp - hp('enemy')).toBeCloseTo(93.75);
  });

  it('вампиризм сначала лечит живой куб, затем восстанавливает разбитый', () => {
    const weapon: EquipmentItem = { ...item('rustySword'), pattern: 'carry', ability: { ...item('rustySword').ability, damage: 1200 } };
    const b = createBattle(4, playerWith('lifestealArtifact', settings, weapon), unarmed);
    b.player.blocks[3].hp -= 20;
    const events = breakByPoison(b, 0);
    const heals = events.filter((event) => event.t === 'heal');
    const strike = events.find((event) => event.t === 'attack');
    expect(strike?.block).toBeDefined();
    expect(events).toContainEqual({ t: 'artifactTransfer', kind: 'lifesteal', from: 'enemy', fromBlock: strike?.block, toBlock: 3 });
    expect(heals).toEqual([
      { t: 'heal', side: 'player', block: 3, hp: 20, restored: false },
      { t: 'heal', side: 'player', block: 0, hp: BLOCK_DURABILITY, restored: true },
    ]);
    expect(b.player.cubeBroken.Dexterity).toBe(0);
    expect(b.player.slots[2].artifact?.spent).toBe(true);
  });

  it('Сердце вампира второго уровня лечит на 80% урона атаки четырьмя зарядами', () => {
    const sword = item('rustySword');
    const weapon = { ...sword, ability: { ...sword.ability, damage: 20, cooldown: 1, staminaCost: 0, effects: [] } };
    const b = createBattle(4, playerWith('lifestealArtifact', settings, weapon, 2), unarmed);
    b.player.stunned = true;
    breakByPoison(b, 0);
    expect(b.player.slots[2].artifact?.remaining).toBe(4);
    step(b, { side: 'player', slot: null });
    expect(b.player.slots[2].artifact?.remaining).toBe(4);

    const enemyHp = () => b.enemy.blocks.reduce((total, cube) => total + cube.hp, 0);
    for (let turn = 1; turn <= 5; turn++) {
      const cube = b.player.blocks[3];
      cube.hp = cube.maxHp - 80;
      const hpBefore = enemyHp();
      b.next = 'player';
      const events = step(b);
      expect(hpBefore - enemyHp()).toBeGreaterThan(0);
      const heals = events.flatMap((event) => event.t === 'heal' ? [event.hp] : []);
      if (turn <= 4) {
        expect(heals).toHaveLength(1);
        const strike = events.find((event) => event.t === 'attack');
        expect(heals[0]).toBeCloseTo(strike!.damage * 0.8);
      } else {
        expect(heals).toEqual([]);
      }
      expect(events.some((event) => event.t === 'artifactExpire')).toBe(turn === 4);
    }
  });

  it.each([[false, 240], [true, 120]] as const)('Сердце лечит от удара на 300 по кубу с 20 прочности, Зеркало активно: %s', (mirrorActive, expected) => {
    const b = createBattle(4, playerWith('lifestealArtifact', settings, item('rustySword')), {
      ...playerWith('reflectionArtifact'), brokenBlocks: stats.map((_, i) => i).slice(1),
    });
    b.player.disabled.push('Luck');
    b.enemy.disabled.push('Luck');
    b.enemy.stats.Armor = 0;
    b.enemy.blocks[0].hp = 20;
    for (const cube of b.player.blocks.slice(0, 3)) cube.hp -= 80;
    const slot = b.player.slots[0];
    slot.ability = { ...slot.ability!, damage: slot.ability!.damage * 300 / slotDamageValue(b.player, slot) };
    b.player.slots[2].artifact!.remaining = 2;
    b.enemy.slots[2].artifact!.remaining = mirrorActive ? 2 : 0;
    const events = step(b, { side: 'player', slot: 0 });
    const healed = events.reduce((sum, event) => sum + (event.t === 'heal' ? event.hp : 0), 0);
    expect(healed).toBeCloseTo(expected);
    expect(b.player.slots[2].artifact?.remaining).toBe(1);
  });

  it('Сердце вампира сохраняет заряд, если все кубы целы', () => {
    const b = createBattle(4, playerWith('lifestealArtifact'), unarmed);
    step(b, { side: 'player', slot: 2 });
    const events = step(b, { side: 'player', slot: 0 });
    expect(events.some((e) => e.t === 'damage' && e.source === 'attack')).toBe(true);
    expect(events.some((e) => e.t === 'artifactTransfer')).toBe(false);
    expect(b.player.slots[2].artifact?.remaining).toBe(2);
  });

  it.each(['Strength', 'Stamina'] as const)('руна усиливает оружие вчетверо по кубу статы %s', (stat) => {
    const sword = item('rustySword');
    const weapon = { ...sword, id: 'practiceSword', pattern: 'carry' as const, ability: { ...sword.ability, damage: 5, staminaCost: 0, effects: [] } };
    const b = createBattle(4, playerWith('doubleDamageArtifact', settings, weapon), {
      ...unarmed, blockStats: stats.map(() => stat),
    });
    const cube = b.enemy.blocks[targetBlock(b.player, b.enemy)!];
    const hp = cube.hp;
    const events = breakByPoison(b, 0);
    const damage = slotDamageValue(b.player, b.player.slots[0]) * 4;
    expect(hp - cube.hp).toBeCloseTo(damage);
    const hit = events.find((event) => event.t === 'damage' && event.source === 'attack');
    expect(hit).toMatchObject({ side: 'enemy', block: cube.index, damage });
    expect(hit && 'boost' in hit ? hit.boost : undefined).toBe(4);
    expect(b.player.slots[2].artifact?.remaining).toBe(3);
  });

  it('кулак наносит обычный урон при активной руне', () => {
    const b = createBattle(4, playerWith('doubleDamageArtifact'), unarmed);
    const events = breakByPoison(b, 0);
    expect(events).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'player' }));
    expect(events).toContainEqual(expect.objectContaining({
      t: 'attack', side: 'player', weapon: 'Кулак', damage: slotDamageValue(b.player, b.player.slots[0]),
    }));
    expect(b.player.slots[2].artifact?.remaining).toBe(4);
  });

  it('один удар с остаточным уроном по нескольким кубам тратит один заряд руны', () => {
    const sword = item('rustySword');
    const weapon = { ...sword, pattern: 'carry' as const, ability: { ...sword.ability, damage: 150, staminaCost: 0, effects: [] } };
    const b = createBattle(4, playerWith('doubleDamageArtifact', settings, weapon), unarmed);
    step(b, { side: 'player', slot: 2 });
    const events = step(b, { side: 'player', slot: 0 });
    expect(events.filter((e) => e.t === 'damage' && e.source === 'attack' && e.boost === 4).length).toBeGreaterThan(1);
    expect(events.filter((e) => e.t === 'artifactCharge')).toEqual([{ t: 'artifactCharge', side: 'player', slot: 2, remaining: 3 }]);
  });

  it('руна расходует по заряду на попадание каждой руки и сохраняет заряды в кулдауне', () => {
    const sword = item('rustySword');
    const weapon = { ...sword, id: 'practiceSword', ability: { ...sword.ability, damage: 5, cooldown: 2, staminaCost: 0, effects: [] } };
    const b = createBattle(4, fighter([weapon, weapon, item('doubleDamageArtifact')]), unarmed);
    const events = breakByPoison(b, 0);
    const boost = b.player.slots[2].artifact!;
    const attacks = events.filter((event) => event.t === 'attack');
    expect(attacks).toHaveLength(2);
    for (const attack of attacks) expect(attack.damage).toBeCloseTo(4 * slotDamageValue(b.player, b.player.slots[attack.slot]));
    expect(boost.remaining).toBe(2);
    b.enemy.stunned = true;
    step(b);
    expect(boost.remaining).toBe(2);

    const cooldown = step(b);
    expect(cooldown).toContainEqual({ t: 'skip', side: 'player', reason: 'cooldown' });
    expect(cooldown.some((event) => event.t === 'artifactExpire' || event.t === 'artifactCharge')).toBe(false);
    expect(boost.remaining).toBe(2);
    b.enemy.stunned = true;
    step(b);
    expect(step(b)).toContainEqual({ t: 'artifactExpire', side: 'player', slot: 2, item: 'Руна сокрушения' });
    expect(boost.remaining).toBe(0);
  });

  it.each([[1, 4], [2, 6], [3, 8]])('руна уровня %i получает %i зарядов после активации на ходе противника', (level, charges) => {
    const player = playerWith('doubleDamageArtifact', { ...settings, stat: 'Strength' }, null, level);
    const b = createBattle(4, player, { ...unarmed, target: ['Strength'] });
    b.next = 'enemy';
    const cube = b.player.blocks[targetBlock(b.enemy, b.player)!];
    expect(cube.stat).toBe('Strength');
    cube.hp = 1;
    expect(step(b)).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'player' }));
    const boost = b.player.slots[2].artifact!;
    expect(boost.remaining).toBe(charges);

    for (let turn = 1; turn <= charges; turn++) {
      b.player.stunned = true;
      const events = step(b);
      expect(boost.remaining).toBe(charges);
      expect(events.some((event) => event.t === 'artifactExpire' || event.t === 'artifactCharge')).toBe(false);
      b.enemy.stunned = true;
      step(b);
    }
  });

  it.each([['poisonArtifact', 'poison'], ['burnArtifact', 'burn'], ['freezeArtifact', 'freeze']] as const)('%s накладывает эффект в радиусе от дальнего куба вне фокуса', (id, effect) => {
    const b = createBattle(4, { ...playerWith(id), target: ['Strength'] }, { ...unarmed, brokenBlocks: [0] });
    const focus = targetBlock(b.player, b.enemy)!;
    const [dead, center, near, diagonal] = b.enemy.blocks.filter((block) => block.index !== focus);
    for (const block of b.enemy.blocks) block.pos = [2 + block.index % 6, Math.floor(block.index / 6), 0];
    b.enemy.blocks[focus].pos = [0, 0, 0];
    dead.pos = [21, 0, 0];
    center.pos = [20, 0, 0];
    near.pos = [19, 0, 0];
    near.stat = 'Armor';
    diagonal.pos = [19, 1, 0];
    const { duration } = EFFECTS[effect];
    applyEffect(b, b.enemy, effect, near.index);
    b.enemy.effects[0].remaining = 1;
    b.player.stunned = true;
    const mana = b.player.mana;
    const events = breakByPoison(b, 0);
    expect(events).toContainEqual({ t: 'artifact', side: 'player', slot: 2, item: item(id).name, area: { center: center.index, radius: 1, cubes: 2 } });
    expect(b.enemy.effects.map((e) => [e.block, e.id, e.remaining])).toEqual([[near.index, effect, duration], [center.index, effect, duration]]);
    expect(b.player.mana).toBe(mana - 5);
    expect(b.player.slots[2].artifact?.remaining).toBe(0);
    expect(near.maxHp).toBe(EFFECTS[effect].durabilityCap ?? BLOCK_DURABILITY);
  });

  it.each([['poisonArtifact', 'poison'], ['burnArtifact', 'burn'], ['freezeArtifact', 'freeze']] as const)('%s ограничивает число целей по уровню', (id, effect) => {
    for (const [level, limit] of [[1, 3], [2, 8], [3, 16]]) {
      const b = createBattle(4, playerWith(id, settings, null, level), unarmed);
      const focus = targetBlock(b.player, b.enemy)!;
      const [center, ...neighbours] = b.enemy.blocks.filter((block) => block.index !== focus);
      b.enemy.blocks[focus].pos = [0, 0, 0];
      center.pos = [10, 0, 0];
      for (const block of neighbours) block.pos = [9, 0, 0];
      const targets = [center, ...neighbours].slice(0, limit);
      const events = step(b, { side: 'player', slot: 2 });
      expect(events).toContainEqual({ t: 'artifact', side: 'player', slot: 2, item: item(id).name, area: { center: center.index, radius: level, cubes: limit } });
      expect(b.enemy.effects.map((e) => [e.block, e.id])).toEqual(targets.map((blk) => [blk.index, effect]));
      expect(itemRows({ ...item(id), itemLevel: level })).toContainEqual({ label: 'Лимит целей', value: `До ${limit} кубов` });
    }
  });

  it.each([
    ['poisonArtifact', 'poison', 'poisonGem'],
    ['burnArtifact', 'burn', 'fireGem'],
    ['freezeArtifact', 'freeze', 'iceGem'],
  ] as const)('%s накладывает тот же эффект, что меч с камнем, на всех уровнях', (id, effect, gem) => {
    const enemy = { ...unarmed, blockStats: stats.map((_, i): Stat => i < 3 ? 'Armor' : 'Strength') };
    const sword = itemOf({ itemId: 'rustySword', cells: 1, gems: [gem] }) as EquipmentItem;
    const weaponBattle = createBattle(4, { ...fighter([sword]), target: ['Armor'] }, enemy);
    step(weaponBattle);
    const weaponEffect = { ...weaponBattle.enemy.effects.find((e) => e.id === effect)! };
    const { name, duration, damagePerTick, damageOnExpire } = EFFECTS[effect];
    expect(weaponEffect).toMatchObject({ remaining: duration });
    expect(itemRows(sword)).toContainEqual(expect.objectContaining({ label: name, value: damagePerTick ? `${damagePerTick}/ход × ${turns(duration)}` : turns(duration) }));
    if (damageOnExpire) {
      for (let turn = 1; turn < duration; turn++) step(weaponBattle, { side: 'enemy', slot: null });
      expect(step(weaponBattle, { side: 'enemy', slot: null })).toContainEqual(expect.objectContaining({
        t: 'damage', source: effect, block: weaponEffect.block, damage: damageOnExpire,
      }));
    }

    for (const level of [1, 2, 3]) {
      const b = createBattle(4, playerWith(id, settings, null, level), enemy);
      b.player.stunned = true;
      breakByPoison(b, 0);
      const affected = b.enemy.effects.map((e) => e.block!);
      expect(affected.length).toBeGreaterThan(0);
      expect(affected).not.toContain(targetBlock(b.player, b.enemy));
      expect(b.enemy.effects).toMatchObject(affected.map((block) => ({
        id: weaponEffect.id, block, remaining: weaponEffect.remaining, sinceLast: weaponEffect.sinceLast,
      })));
      const artifact = { ...item(id), itemLevel: level };
      expect(itemSummary(artifact)).toContain(turns(duration));
      expect(itemRows(artifact).find((row) => row.label === name)).toEqual(itemRows(sword).find((row) => row.label === name));
      b.enemy.stunned = true;
      const events = step(b);
      for (const block of affected) {
        const tick = events.find((event) => event.t === 'damage' && event.side === 'enemy' && event.block === block && event.source === effect);
        if (damagePerTick) expect(tick).toMatchObject({ damage: damagePerTick });
        else expect(tick).toBeUndefined();
      }
    }
  });

  it.each([1, 2, 3])('Фиал яда уровня %i тикает стандартное число ходов цели', (itemLevel) => {
    const { duration, damagePerTick } = EFFECTS.poison;
    const enemy = { ...unarmed, brokenBlocks: stats.map((_, i) => i).slice(1) };
    const b = createBattle(4, playerWith('poisonArtifact', settings, null, itemLevel), enemy);
    const target = b.enemy.blocks[0];
    target.hp = target.maxHp = duration * damagePerTick! + 1;
    b.player.stunned = true;
    breakByPoison(b, 0);
    for (let turn = 1; turn <= duration + 1; turn++) {
      b.next = 'enemy';
      b.enemy.stunned = true;
      const events = step(b);
      expect(events.some((e) => e.t === 'damage' && e.source === 'poison')).toBe(turn <= duration);
      expect(events.some((e) => e.t === 'expire' && e.effect === 'poison')).toBe(turn === duration);
    }
  });

  it('щит третьего уровня блокирует шесть попаданий', () => {
    const b = createBattle(4, playerWith(shield, { ...settings, stat: 'Strength' }, null, 3), { ...unarmed, target: ['Strength'] });
    b.player.stunned = true;
    breakByPoison(b, stats.indexOf('Strength'));
    for (let turn = 1; turn <= 7; turn++) {
      b.next = 'enemy';
      const events = step(b);
      expect(events.some((e) => e.t === 'attack' && e.outcome === 'shield')).toBe(turn <= 6);
      expect(events.some((e) => e.t === 'artifactExpire')).toBe(turn === 6);
    }
  });

  it('стихия без живых целей не расходует ману', () => {
    const b = createBattle(4, playerWith('poisonArtifact'), { ...unarmed, brokenBlocks: stats.map((_, i) => i) });
    const mana = b.player.mana;
    expect(breakByPoison(b, 0).some((e) => e.t === 'artifact')).toBe(false);
    expect(b.enemy.effects).toEqual([]);
    expect(b.player.mana).toBe(mana);
  });

  it('ответное горение от артефакта не тикает в середине уже начатого хода', () => {
    const b = createBattle(4, playerWith('reflectionArtifact'), playerWith('burnArtifact'));
    const mirror = b.player.slots[2].artifact!;
    mirror.spent = true;
    mirror.remaining = 2;
    const index = targetBlock(b.player, b.enemy)!;
    b.enemy.blocks[index].hp = 5;
    const fire = b.enemy.slots[2].artifact!;
    fire.settings = { ...fire.settings, stat: b.enemy.blocks[index].stat };
    b.player.stunned = true;
    const focus = targetBlock(b.enemy, b.player)!;
    const poisoned = b.player.blocks.find((block) => block.index !== focus)!.index;
    applyEffect(b, b.player, 'freeze', focus);
    applyEffect(b, b.player, 'poison', poisoned);
    const events = step(b);
    expect(events).toContainEqual(expect.objectContaining({ t: 'artifact', side: 'enemy', item: 'Факел пламени' }));
    expect(events.flatMap((e) => e.t === 'damage' && e.side === 'player' ? [e.source] : [])).toEqual(['poison']);
    const burns = b.player.effects.filter((effect) => effect.id === 'burn');
    expect(burns.length).toBeGreaterThan(0);
    expect(burns.every((effect) => effect.block !== focus && effect.remaining === EFFECTS.burn.duration)).toBe(true);
    expect(b.player.effects).toContainEqual(expect.objectContaining({ id: 'freeze', block: focus, remaining: 2 }));
    expect(b.player.blocks[focus].hp).toBe(1);
  });
});
