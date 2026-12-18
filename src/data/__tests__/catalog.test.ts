import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, EFFECTS, ITEMS, START, blueprintCost, getBlueprint, getItem, hasItem, itemBlueprint, itemModel } from '../catalog';
import { prepareModel, projectedExtent, projectModel } from '../../render/iso';

describe('каталог', () => {
  it('3 персонажа, 31 чертёж снаряжения и сумок, 1 камень, 3 зелья', () => {
    expect(BLUEPRINTS.filter((b) => b.kind === 'character').map((bp) => bp.id)).toEqual(['bp-lobster', 'bp-waran', 'bp-gorilla']);
    expect(BLUEPRINTS.filter((b) => ['weapon', 'artifact', 'bag'].includes(b.kind))).toHaveLength(31);
    expect(BLUEPRINTS.filter((b) => b.kind === 'gem')).toHaveLength(1);
    expect(BLUEPRINTS.filter((b) => b.kind === 'potion')).toHaveLength(3);
  });
  it('стоимость = число блоков: лобстер 38, варан 22, горилла 42, меч 8, рюкзак 27', () => {
    expect(blueprintCost(getBlueprint('bp-lobster'))).toBe(38);
    expect(blueprintCost(getBlueprint('bp-waran'))).toBe(22);
    expect(blueprintCost(getBlueprint('bp-gorilla'))).toBe(42);
    expect(blueprintCost(getBlueprint('bp-sword'))).toBe(8);
    expect(blueprintCost(getBlueprint('bp-rucksack'))).toBe(27);
    expect(blueprintCost(getBlueprint('bp-potion-vial'))).toBe(3);
    expect(blueprintCost(getBlueprint('bp-potion-flask'))).toBe(10);
    expect(blueprintCost(getBlueprint('bp-potion-bottle'))).toBe(16);
  });
  it('чертёж предмета и предмет ссылаются друг на друга', () => {
    for (const bp of BLUEPRINTS) {
      if (bp.kind === 'character') continue;
      const ids = 'variants' in bp ? bp.variants.map((v) => v.itemId) : [bp.itemId];
      for (const id of ids) {
        expect(hasItem(id), `${bp.id} → ${id}`).toBe(true);
        expect(itemBlueprint(id, bp.kind === 'weapon' ? bp.craftLevel : undefined)?.id).toBe(bp.id);
      }
    }
  });
  it('у предметов цвета блоков из чертежа (кроме жидкости зелий), у персонажей — нет', () => {
    for (const bp of BLUEPRINTS) {
      if (bp.kind === 'character') expect(bp.blocks.some((b) => b.color), bp.id).toBe(false);
      else expect(bp.blocks.every((b) => !!b.color || b.tinted), bp.id).toBe(true);
    }
  });
  it('эффекты предметов и стартовый инвентарь существуют', () => {
    for (const i of ITEMS) {
      const effects = 'ability' in i ? i.ability.effects : 'effects' in i ? i.effects : [];
      for (const e of effects) expect(EFFECTS[e], `${i.id} → ${e}`).toBeDefined();
    }
    for (const { itemId } of START.inventory) expect(hasItem(itemId), itemId).toBe(true);
  });
  it('камень льда вместо камня молнии, нож с характеристиками', () => {
    expect(ITEMS.find((i) => i.id === 'iceGem')?.name).toBe('Камень льда');
    expect(ITEMS.some((i) => i.id.toLowerCase().includes('lightning'))).toBe(false);
    const knife = ITEMS.find((i) => i.id === 'rustyKnife');
    expect(knife && 'ability' in knife && knife.ability.damage).toBeGreaterThan(0);
  });
});

describe('модели оружия и сумок', () => {
  const handmade = BLUEPRINTS.filter((bp) => bp.kind === 'weapon' || bp.kind === 'bag' || bp.kind === 'artifact' || bp.id === 'bp-potion-bottle');
  const models = handmade.flatMap((bp) => [bp.blocks, ...('levelBlocks' in bp ? bp.levelBlocks ?? [] : [])].map((blocks, k) => ({ id: `${bp.id} ур. ${k + 1}`, blocks })));
  it('все детали одного размера и стоят в целых клетках, по одной в клетке', () => {
    for (const { id, blocks } of models) {
      const cells = new Set(blocks.map((b) => b.pos.join(',')));
      expect(cells.size, id).toBe(blocks.length);
      for (const b of blocks) {
        expect(b.scale, id).toBeUndefined();
        expect(b.pos.every((v) => Number.isInteger(v)), id).toBe(true);
      }
    }
  });
  it('подсумок и три рюкзака собираются из коричневых и жёлтых деталей', () => {
    const bags = handmade.filter(bp => bp.kind === 'bag');
    expect(bags).toHaveLength(4);
    for (const bp of bags) expect(new Set(bp.blocks.map(block => block.cubeMaterial))).toEqual(new Set(['leather', 'copper']));
    const pouch = getBlueprint('bp-pouch');
    expect(blueprintCost(pouch)).toBe(12);
    const front = Math.min(...pouch.blocks.map(block => block.pos[2]));
    expect(pouch.blocks.filter(block => block.pos[2] === front && block.pos[1] === 0).map(block => block.pos[0])).toEqual([-1, 0, 1]);
    const clasp = pouch.blocks.findIndex(block => block.cubeMaterial === 'copper');
    expect(pouch.blocks[clasp].pos).toEqual([0, 0, front]);
    expect(projectModel(prepareModel(pouch.blocks)).some(face => face.block === clasp)).toBe(true);
  });
  it('у оружия три модели — по уровням, каждая следующая крупнее', () => {
    for (const bp of handmade) {
      if (bp.kind !== 'weapon' || !bp.levelBlocks) continue;
      expect(bp.levelBlocks, bp.id).toHaveLength(2);
      expect(bp.levelBlocks![0].length, bp.id).toBeGreaterThan(bp.blocks.length);
      expect(bp.levelBlocks![1].length, bp.id).toBeGreaterThan(bp.levelBlocks![0].length);
    }
  });
  it('модели артефактов всех уровней различаются, стыкуются и проецируются', () => {
    for (const bp of handmade) {
      if (bp.kind !== 'artifact' || !bp.levelBlocks) continue;
      const models = [1, 2, 3].map((level) => itemModel(bp.itemId, level)!.blocks);
      expect(new Set(models.map((blocks) => blocks.length)).size, bp.id).toBe(3);
      for (const blocks of models.slice(1)) {
        const connected = new Set([blocks[0]]);
        for (const block of connected) {
          for (const next of blocks) {
            if (block.pos.reduce((distance, x, axis) => distance + Math.abs(x - next.pos[axis]), 0) === 1) connected.add(next);
          }
        }
        expect(connected.size, bp.id).toBe(blocks.length);
        expect(blocks.every((block) => !!block.color && block.rot.every((angle) => angle % 90 === 0)), bp.id).toBe(true);
        const extent = projectedExtent(projectModel(prepareModel(blocks)));
        expect(extent.maxX - extent.minX, bp.id).toBeGreaterThan(0);
        expect(extent.maxY - extent.minY, bp.id).toBeGreaterThan(0);
      }
    }
  });
  it('кватернион есть у блоков из выгрузки Unity (зелья, камень)', () => {
    for (const id of ['bp-potion-vial', 'bp-potion-flask', 'bp-gem']) {
      for (const block of getBlueprint(id).blocks) expect(block.quat, id).toHaveLength(4);
    }
  });
});

describe('зелья', () => {
  it('два флакона на 6 характеристик: жидкость перекрашивается, стекло полупрозрачное', () => {
    for (const [id, name, liquid] of [['bp-potion-vial', 'Пузырек', 2], ['bp-potion-flask', 'Флакон', 3]] as const) {
      const bp = getBlueprint(id);
      if (bp.kind !== 'potion') throw new Error(id);
      expect(bp.name).toBe(name);
      expect(bp.variants).toHaveLength(6);
      expect(bp.blocks.filter((b) => b.tinted)).toHaveLength(liquid);
      expect(bp.blocks.some((b) => b.opacity === 0.7)).toBe(true);
    }
    const potions = ITEMS.filter((i) => i.kind === 'potion');
    expect(potions).toHaveLength(18);
    expect(potions.every(item => item.maxStack === 5)).toBe(true);
    const bottle = getBlueprint('bp-potion-bottle');
    expect(bottle).toMatchObject({ name: 'Склянка', restoreAmount: 8, variants: expect.any(Array) });
    for (const item of potions) expect(item.name.startsWith(`${getBlueprint(item.blueprintId!).name} `)).toBe(true);
    expect(bottle.blocks.filter(block => block.tinted).map(block => [block.shape, block.pos])).toEqual([
      ['cube', [0, 1, 0]], ['cube', [0, 2, 0]], ['cube', [0, 3, 0]],
    ]);
    expect(bottle.blocks.find(block => block.pos.every(axis => axis === 0))).toMatchObject({ shape: 'cube', color: '#ffffff', opacity: 0.7 });
    expect(Math.max(...bottle.blocks.map(block => block.pos[1]))).toBe(3);
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const shell = bottle.blocks.filter(block => block.pos[0] === x && block.pos[2] === z);
      expect(shell.map(block => [block.shape, block.pos[1]])).toEqual([['cube', 0], ['cube', 1], ['triangle', 2]]);
      expect(shell.every(block => !block.tinted && block.opacity === 0.7)).toBe(true);
    }
    const faces = projectModel(prepareModel(bottle.blocks));
    expect(new Set(faces.filter(face => bottle.blocks[face.block].tinted).map(face => face.block)).size).toBe(3);
    const extent = projectedExtent(faces);
    expect(extent.maxX - extent.minX).toBeGreaterThan(2);
    expect(extent.maxY - extent.minY).toBeGreaterThan(2);
  });
});

describe('камни', () => {
  it('модели трёх камней используют цвет и прозрачность своих сущностей', () => {
    const bp = getBlueprint('bp-gem');
    if (bp.kind !== 'gem') throw new Error('bp-gem');
    expect(bp.variants.map((v) => v.itemId)).toEqual(['fireGem', 'iceGem', 'poisonGem']);
    expect(bp.blocks.every((b) => b.tinted && b.opacity === 0.7)).toBe(true);
    expect(bp.variants.map((v) => v.tint)).toEqual(['#ff781f', '#b0eaff', '#8ddd36']);
    for (const variant of bp.variants) expect(getItem(variant.itemId)).toMatchObject({ tint: variant.tint });
    expect(blueprintCost(bp)).toBe(19);
  });
});

describe('скины Варана', () => {
  it('все шесть покубных скинов закрыты и не применяются', async () => {
    const { CHARACTER_SKINS, skinColorOf } = await import('../skins');
    const skins = CHARACTER_SKINS.filter((s) => s.blueprintId === 'bp-waran');
    expect(skins.map((s) => s.id)).toEqual(['waran-desert', 'waran-rock', 'waran-emerald', 'waran-sunset', 'waran-ice', 'waran-albino']);
    expect(skins.every((skin) => skin.locked)).toBe(true);
    for (const skin of skins) expect(skin.colors).toHaveLength(getBlueprint('bp-waran').blocks.length);
    expect(skinColorOf('bp-waran', 'waran-rock', 0)).toBeUndefined();
    expect(skinColorOf('bp-waran', undefined, 0)).toBeUndefined();
    expect(skinColorOf('bp-lobster', undefined, 0)).toBeUndefined();
  });
});
