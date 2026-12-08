import { expect, it, vi } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Scene, Vector3 } from 'three';
import { itemModel } from '../../data/catalog';
import type { BlockGeometry, EffectId, Vec3 } from '../../data/types';
import { CONTOUR_STEPS, elementOutline, statusElementBands, weaponElementBands } from '../../render/elementalContours';
import { FIRE_MOTE_COLORS } from '../../render/weaponElements';
import { blockGeometry } from '../blocks';
import { ElementalFx } from '../ElementalFx';
import type { Fx } from '../fx';
import { emitElementMotes, WeaponFx } from '../weaponFx';

it.each([0, -1.25])('капля яда падает до поверхности на высоте %f, растекается и исчезает', (floor) => {
  const scene = new Scene();
  const fx = new ElementalFx(scene, floor);
  const drops = scene.children.find((child) => child instanceof InstancedMesh)!;
  const transform = new Matrix4();
  const position = new Vector3();
  const update = (frames: number) => {
    for (let i = 0; i < frames; i++) fx.update(1 / 60);
    drops.getMatrixAt(0, transform);
    position.setFromMatrixPosition(transform);
  };

  try {
    fx.drip(new Vector3(2, floor + 1.9, 3));
    update(12);
    expect(drops.count).toBe(1);
    expect(position.y).toBeGreaterThan(floor + 0.025);
    expect(position.y).toBeLessThan(floor + 1.9);
    const airborneWidth = transform.elements[0];

    update(27);
    expect(position.y).toBeCloseTo(floor + 0.025);
    expect(position.x).toBeCloseTo(2);
    expect(position.z).toBeCloseTo(3);
    expect(transform.elements[0]).toBeGreaterThan(airborneWidth * 2);

    update(50);
    expect(drops.count).toBe(0);
  } finally {
    fx.dispose();
  }
});

it('кристаллы крепятся к граням и различаются размером и наклоном', () => {
  const fx = new ElementalFx(new Scene());
  const angle = 0.34;
  const z = new Vector3(0, 0, 1);
  const mesh = new Mesh(new BoxGeometry(1, 1, 1).rotateZ(angle), new MeshBasicMaterial());
  const ice = fx.ice(mesh, 2);
  const matrix = new Matrix4();
  const at = new Vector3(), scale = new Vector3(), normal = new Vector3();
  const rotation = new Quaternion();

  try {
    const heights: number[] = [];
    const widths: number[] = [];
    const alignment: number[] = [];
    const shardCounts = new Map<number, number>();
    for (let i = 0; i < ice.count; i++) {
      ice.getMatrixAt(i, matrix);
      matrix.decompose(at, rotation, scale);
      heights.push(scale.y);
      widths.push(scale.x);
      at.applyAxisAngle(z, -angle);
      normal.set(0, 1, 0).applyQuaternion(rotation).applyAxisAngle(z, -angle);
      const axes = normal.toArray().map(Math.abs);
      const cosine = Math.max(...axes);
      const axis = axes.indexOf(cosine);
      const side = Math.sign(normal.getComponent(axis));
      expect(at.getComponent(axis) * side).toBeCloseTo(0.465, 2);
      alignment.push(cosine);
      const face = axis * 2 + (side > 0 ? 1 : 0);
      shardCounts.set(face, (shardCounts.get(face) ?? 0) + 1);
    }
    expect(shardCounts.size).toBeGreaterThanOrEqual(5);
    expect(new Set(shardCounts.values()).size).toBeGreaterThan(1);
    expect(Math.min(...alignment)).toBeGreaterThan(0.91);
    expect(Math.min(...alignment)).toBeLessThan(0.96);
    expect(Math.max(...heights) / Math.min(...heights)).toBeGreaterThan(3);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(2);
  } finally {
    ice.dispose();
    fx.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

it('одинаковый seed сохраняет рисунок льда, а соседний блок получает другой', () => {
  const fx = new ElementalFx(new Scene());
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const ice = fx.ice(mesh, 12);
  const repeated = fx.ice(mesh, 12);
  const adjacent = fx.ice(mesh, 13);
  const matrices = (cluster: InstancedMesh) => cluster.instanceMatrix.array.slice(0, cluster.count * 16);

  try {
    expect(matrices(repeated)).toEqual(matrices(ice));
    expect(matrices(adjacent)).not.toEqual(matrices(ice));
  } finally {
    for (const cluster of [ice, repeated, adjacent]) cluster.dispose();
    fx.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

it('на клине оружия у кристаллов есть опора на наклонной грани и обоих торцах', () => {
  const fx = new ElementalFx(new Scene());
  const mesh = new Mesh(blockGeometry('triangle'), new MeshBasicMaterial());
  const matrix = new Matrix4();
  const slope = new Vector3(0, -1, 1).normalize();
  const faces = [
    { normal: new Vector3(-1, 0, 0), offset: 0.5 },
    { normal: new Vector3(1, 0, 0), offset: 0.5 },
    { normal: new Vector3(0, 1, 0), offset: 0.5 },
    { normal: new Vector3(0, 0, -1), offset: 0.5 },
    { normal: slope, offset: 0 },
  ];

  try {
    for (let seed = 0; seed < 12; seed++) {
      const ice = fx.ice(mesh, seed, 'triangle');
      const points = Array.from({ length: ice.count }, (_, i) => {
        ice.getMatrixAt(i, matrix);
        return new Vector3().setFromMatrixPosition(matrix);
      });
      ice.removeFromParent();
      ice.dispose();
      for (const { normal, offset } of faces) {
        expect(points.some((point) => Math.abs(point.dot(normal) - (offset - 0.035)) < 0.01)).toBe(true);
      }
    }
  } finally {
    fx.dispose();
    mesh.material.dispose();
  }
});

it('единое облако яда на булаве сохраняет капли и частицы со всех стальных деталей', () => {
  const { blocks } = itemModel('rustyClub', 3)!;
  const meshes = blocks.map(({ pos }) => {
    const mesh = new Mesh();
    mesh.position.set(...pos);
    mesh.updateMatrixWorld();
    return mesh;
  });
  const drip = vi.fn();
  const motes = vi.fn((at: Vector3) => at.toArray());
  const elemental = new ElementalFx(new Scene());
  elemental.drip = drip;
  const fx = { elemental, poisonMotes: motes } as unknown as Fx;
  const parent = new Group();
  const weapon = new WeaponFx(fx, parent, blocks, meshes, ['poison'], 0);
  const expected = blocks.filter(({ color }) => color === '#f2f2f2').map(({ pos }) => pos);

  try {
    expect(parent.children).toHaveLength(1);
    weapon.emit(600);
    weapon.emit(650);
    expect(drip).toHaveBeenCalledTimes(expected.length);
    expect(motes.mock.results.map(({ value }) => value)).toEqual(expect.arrayContaining(expected));
    expect(motes).toHaveBeenCalledTimes(expected.length);
  } finally {
    weapon.dispose();
    elemental.dispose();
  }
});

it('каждая стальная деталь булавы выпускает огненные частицы в своём ритме', () => {
  const { blocks } = itemModel('rustyClub', 3)!;
  const material = new MeshBasicMaterial();
  const meshes = blocks.map(({ pos, shape }) => {
    const mesh = new Mesh(blockGeometry(shape), material);
    mesh.position.set(...pos);
    mesh.updateMatrixWorld();
    return mesh;
  });
  const scene = new Scene();
  const elemental = new ElementalFx(scene);
  const contour = vi.spyOn(elemental, 'contour');
  const sparksAt = vi.fn((at: Vector3, color: number) => ({ at: at.clone(), color }));
  const fx = { elemental, sparksAt, smoke: vi.fn() } as unknown as Fx;
  const parent = new Group().add(...meshes);
  const weapon = new WeaponFx(fx, parent, blocks, meshes, ['burn'], 0);

  try {
    expect(contour).toHaveBeenCalledTimes(1);
    expect(contour.mock.calls[0][0]).toEqual(weaponElementBands(blocks, ['burn'])[0]);
    expect(parent.children).toEqual([...meshes, contour.mock.results[0].value]);
    expect(meshes.every((mesh) => mesh.children.length === 0)).toBe(true);
    weapon.emit(34);
    expect(sparksAt).not.toHaveBeenCalled();
    weapon.emit(35);
    weapon.emit(35);
    expect(sparksAt).toHaveBeenCalledTimes(3);
    sparksAt.mockClear();
    weapon.emit(800);
    const particles = sparksAt.mock.results.map(({ value }) => value);
    const steel = blocks.filter(({ color }) => color === '#f2f2f2').map(({ pos }) => new Vector3(...pos)).sort((a, b) => a.y - b.y);
    expect(particles.map(({ color }) => color)).toEqual(steel.flatMap(() => [...FIRE_MOTE_COLORS]));
    expect(scene.children).toHaveLength(1);
    for (const [i, { at }] of particles.entries()) {
      const pos = steel[Math.floor(i / FIRE_MOTE_COLORS.length)];
      expect(at.y).toBeGreaterThan(pos.y + 0.50);
      expect(Math.hypot(at.x - pos.x, at.z - pos.z)).toBeLessThan(0.82);
    }
  } finally {
    weapon.dispose();
    elemental.dispose();
    material.dispose();
  }
  expect(parent.children).toEqual(meshes);
});

it('искры стартуют над верхней гранью куба в мировых координатах после поворота и зеркала', () => {
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  mesh.position.set(2, 3, 4);
  mesh.scale.set(-0.75, 0.75, 0.75);
  mesh.rotation.z = Math.PI;
  mesh.updateMatrixWorld();
  const sparksAt = vi.fn((at: Vector3) => at.clone());
  const smoke = vi.fn((at: Vector3, scale: number) => ({ at: at.clone(), scale }));
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.1);
  try {
    emitElementMotes({ sparksAt, smoke } as unknown as Fx, mesh, 'burn', 'weapon');
    expect(sparksAt).toHaveBeenCalledTimes(3);
    const starts = sparksAt.mock.results.map(({ value }) => value);
    for (const at of starts) expect(at.y).toBeCloseTo(3 + 0.75 * (0.50 + 0.14));
    expect(Math.hypot(starts[0].x - starts[1].x, starts[0].z - starts[1].z)).toBeGreaterThan(0.4);
    expect(smoke).toHaveBeenCalledTimes(1);
    expect(smoke.mock.results[0].value).toEqual({ at: starts[0], scale: 0.75 });
  } finally {
    random.mockRestore();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

it.each(['freeze', 'poison', 'burn'] as const)('стихия %s покрывает меч единым контуром и обходит древко копья', (effect) => {
  const sword = weaponElementBands(itemModel('rustySword', 3)!.blocks, [effect]);
  const spear = weaponElementBands(itemModel('rustySpear', 3)!.blocks, [effect]);
  expect(sword).toHaveLength(1);
  expect(spear.every(({ compact }) => !compact)).toBe(true);
  expect(spear.map(({ centre }) => Math.sign(centre[1]))).toEqual([-1, 1]);

  const rows = new Float32Array((CONTOUR_STEPS + 1) * 4);
  const points = sword[0].vertices.map((p) => ({ x: p[0], y: -p[1] }));
  elementOutline(rows, points, { x: 0, y: -1 }, effect, 0, 0);
  for (let i = 1; i < CONTOUR_STEPS; i++) {
    const [left, y, right] = rows.subarray(i * 4, i * 4 + 3);
    expect(left).toBeLessThan(right);
    expect(y).toBeLessThan(rows[(i - 1) * 4 + 1]);
  }
  const previous = rows.slice();
  elementOutline(rows, points, { x: 0, y: -1 }, effect, 0.3, 0);
  expect(rows).not.toEqual(previous);
});

it('кубы по граням сливаются по одной стихии и разъединяются после её снятия', () => {
  const positions: Vec3[] = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 1, 0], [1, 1, 0]];
  const blocks: BlockGeometry[] = positions.map((pos) => ({ shape: 'cube', pos, rot: [0, 0, 0] }));
  const active = new Map<number, Set<EffectId>>([
    [0, new Set(['burn', 'freeze'])],
    [1, new Set(['burn', 'freeze', 'poison'])],
    [2, new Set(['burn'])],
    [3, new Set(['burn'])],
    [4, new Set(['poison'])],
  ]);
  const grouped = () => statusElementBands(blocks, (index) => active.get(index)).map(({ band, indices }) => [band.effect, indices, band.compact]);
  expect(grouped()).toEqual([['freeze', [0, 1], false], ['poison', [1, 4], false], ['burn', [0, 1, 2], false], ['burn', [3], true]]);
  active.get(1)!.delete('freeze');
  active.get(1)!.delete('burn');
  expect(grouped()).toEqual([['freeze', [0], false], ['poison', [1, 4], false], ['burn', [0], true], ['burn', [2], true], ['burn', [3], true]]);
});
