import { expect, it, vi } from 'vitest';
import { Mesh, Scene, Texture, TextureLoader, Vector3 } from 'three';
import { getBlueprint, itemModel } from '../../data/catalog';
import type { CharacterBlueprint } from '../../data/types';
import type { Arena3D } from '../Arena3D';
import { Fighter3D, type Fighter3DOpts } from '../Fighter3D';

it('действительные вершины держатся над полом при выпаде, прыжке и увороте', () => {
  const load = vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(() => new Texture());
  const scene = new Scene();
  const arena = {
    scene, now: 0, gap: 6.5, shake: vi.fn(),
    fx: { softMask: new Texture(), dust: vi.fn(), cube: vi.fn(), debris: vi.fn(), sparksAt: vi.fn(), flash: vi.fn() },
  } as unknown as Arena3D;
  const fighters: Fighter3D[] = [];
  try {
    const make = (side: Fighter3DOpts['side'], blueprintId: string, weapon: string) => {
      const { blocks, slots } = getBlueprint(blueprintId) as CharacterBlueprint;
      const hand = slots.findIndex((slot) => slot.type === 'Hand');
      const equipped = slots.map((_, i) => i === hand ? itemModel(weapon) : null);
      const fighter = new Fighter3D(arena, { side, blueprintId, blocks, slots, equipped, colorOf: () => 0xffffff, alive: () => true });
      fighters.push(fighter);
      fighter.place(side === 'player' ? -8 : 8, side === 'player' ? 1 : -1);
      return { fighter, blocks, hand, weapon };
    };
    const left = make('player', 'bp-waran', 'rustySword');
    const right = make('enemy', 'bp-lobster', 'rustyClub');
    const point = new Vector3();
    const bottom = ({ fighter, blocks }: typeof left, include = (_: number) => true) => {
      fighter.root.updateMatrixWorld(true);
      const meshes = fighter.root.children[0].children[0].children;
      let y = Infinity;
      for (const [index, mesh] of meshes.slice(0, blocks.length).entries()) {
        if (!(mesh instanceof Mesh) || !include(index)) continue;
        const positions = mesh.geometry.getAttribute('position');
        for (let j = 0; j < positions.count; j++) {
          point.fromBufferAttribute(positions, j).applyMatrix4(mesh.matrixWorld);
          y = Math.min(y, point.y);
        }
      }
      return y;
    };
    const tick = () => {
      arena.now += 16;
      for (const fighter of fighters) fighter.update(0.016);
    };
    for (let frame = 0; frame < 70; frame++) {
      tick();
      expect(bottom(left)).toBeCloseTo(0, 5);
      expect(bottom(right)).toBeCloseTo(0, 5);
    }
    const checkMotion = (fighter: typeof left, airborne: boolean) => {
      let max = 0;
      for (let frame = 0; frame < 70; frame++) {
        tick();
        const height = bottom(fighter);
        expect(height).toBeGreaterThanOrEqual(-0.00001);
        max = Math.max(max, height);
      }
      if (airborne) expect(max).toBeGreaterThan(0.2);
      else expect(max).toBeCloseTo(0, 5);
      expect(bottom(fighter)).toBeCloseTo(0, 5);
    };
    left.fighter.playAttack(left.hand, null, 1000, undefined, { itemId: left.weapon, target: right.fighter, block: 0 });
    checkMotion(left, false);
    right.fighter.playAttack(right.hand, null, 1000, undefined, { itemId: right.weapon, target: left.fighter, block: 0 });
    checkMotion(right, true);
    left.fighter.playEvade(760);
    checkMotion(left, true);

    const lowestLayer = Math.min(...right.blocks.map((block) => block.pos[1]));
    const stillAlive = (i: number) => right.blocks[i].pos[1] > lowestLayer;
    const heightBeforeDamage = bottom(right, stillAlive);
    expect(heightBeforeDamage).toBeGreaterThan(0.9);
    for (const [i] of right.blocks.entries()) {
      if (stillAlive(i)) continue;
      right.fighter.setLookOf((index) => index <= i && !stillAlive(index) ? 'broken' : 'solid');
      tick();
      expect(bottom(right, stillAlive)).toBeCloseTo(heightBeforeDamage, 5);
    }
    right.fighter.playEvade(760);
    checkMotion(right, true);
  } finally {
    for (const fighter of fighters) fighter.dispose();
    arena.fx.softMask.dispose();
    load.mockRestore();
  }
});
