import { expect, it } from 'vitest';
import type { Vec3 } from '../../data/types';
import { eulerMatrix, mul } from '../../render/iso';
import { GORILLA_BLUEPRINT } from '../../data/gorilla';
import { ELEPHANT_BLOCKS } from '../elephantModel';

const key = (v: Vec3) => v.join(',');
const pinFace: Vec3 = [0, 1, 0];
const segmentSocket: Vec3 = [0, 0, -1];
const cubeFaces: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

it.each([
  ['Горилла', GORILLA_BLUEPRINT.blocks],
  ['Слон', ELEPHANT_BLOCKS],
] as const)('%s собирается по порядку, каждый следующий шип входит в свободный паз', (_, blocks) => {
  const assembled = new Map<string, Set<string>>();
  const occupied = new Set<string>();

  for (const [index, block] of blocks.entries()) {
    const { pos, rot, shape } = block;
    expect(pos.every(Number.isInteger)).toBe(true);
    expect(rot.every((angle) => angle % 90 === 0)).toBe(true);
    expect(block.scale ?? 1).toBe(1);
    expect(occupied.has(key(pos))).toBe(false);

    const matrix = eulerMatrix(rot);
    const direction = (face: Vec3) => mul(matrix, face).map(Math.round) as Vec3;
    const pin = direction(pinFace);
    const target = pos.map((value, axis) => value + pin[axis]) as Vec3;
    if (index === 0) {
      // Свободный шип первой детали направлен под корпус и также занимает часть соседней клетки.
      occupied.add(key(target));
    } else {
      const mate = assembled.get(key(target));
      const socket = key(pin.map((value) => -value) as Vec3);
      expect(mate?.delete(socket), `Соединение детали в клетке ${key(pos)}`).toBe(true);

      for (const cell of occupied) {
        const delta = cell.split(',').map((value, axis) => Number(value) - pos[axis]);
        const distance = delta.reduce((sum, value, axis) => sum - value * pin[axis], 0);
        const inPath = distance > 0 && delta.every((value, axis) => value === -distance * pin[axis]);
        expect(inPath, `Путь к клетке ${key(pos)} через ${cell}`).toBe(false);
      }
    }

    const sockets = new Set((shape === 'cube' ? cubeFaces : [direction(segmentSocket)]).map(key));
    sockets.delete(key(pin));
    occupied.add(key(pos));
    assembled.set(key(pos), sockets);
  }
});
