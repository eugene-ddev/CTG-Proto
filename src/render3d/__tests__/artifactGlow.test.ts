import { expect, it, vi } from 'vitest';
import { DoubleSide, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, Scene, ShaderMaterial, Texture, TextureLoader, Vector3, type BufferGeometry } from 'three';
import { getBlueprint, itemModel } from '../../data/catalog';
import type { BlockGeometry, CharacterBlueprint, Vec3 } from '../../data/types';
import { ARTIFACT_BLOCK_GLOW, ARTIFACT_GLOW, EFFECT_TINT } from '../../render/anim';
import type { Arena3D } from '../Arena3D';
import { artifactShellGeometries } from '../artifactShell';
import { ElementalFx } from '../ElementalFx';
import { Fighter3D } from '../Fighter3D';

it('одиночное горение создаёт компактную дымку, ослабляет искры и снимается по окончании эффекта', () => {
  const load = vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(() => new Texture());
  const scene = new Scene();
  const elemental = new ElementalFx(scene);
  const contour = vi.spyOn(elemental, 'contour');
  const sparksAt = vi.fn();
  const flash = vi.fn();
  const arena = { scene, now: 0, fx: { softMask: new Texture(), elemental, flash, ring: vi.fn(), sparksAt, smoke: vi.fn() } } as unknown as Arena3D;
  const fighter = new Fighter3D(arena, {
    side: 'player', blueprintId: 'bp-waran', blocks: [{ shape: 'cube', pos: [0, 0, 0], rot: [0, 0, 0] }],
    slots: [], equipped: [], colorOf: () => 0xffffff, alive: () => true,
  });
  try {
    fighter.setEffect(0, 'burn', true);
    fighter.update(0.1);
    const haze = contour.mock.results[0].value;
    expect(contour.mock.calls[0][0]).toMatchObject({ effect: 'burn', compact: true });
    expect(haze.parent).not.toBeNull();
    expect(haze.geometry.parameters.heightSegments).toBe(80);
    expect(sparksAt).toHaveBeenCalledTimes(1);
    fighter.damaged(0, 'burn', false);
    expect(sparksAt.mock.calls[1][2]).toBe(4);
    expect(flash.mock.lastCall?.[2]).toBe(1.25);
    fighter.setEffect(0, 'burn', true);
    fighter.update(1 / 60);
    expect(contour).toHaveBeenCalledTimes(1);
    fighter.setEffect(0, 'burn', false);
    fighter.update(0.1);
    expect(haze.parent).toBeNull();
    expect(sparksAt).toHaveBeenCalledTimes(2);
  } finally {
    fighter.dispose();
    elemental.dispose();
    load.mockRestore();
  }
});

it('руна подсвечивает обе модели оружия, затем возвращает свечение камня', () => {
  const load = vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(() => new Texture());
  const scene = new Scene();
  const elemental = new ElementalFx(scene);
  const arena = { scene, now: 0, fx: { softMask: new Texture(), elemental } } as unknown as Arena3D;
  const { id, blocks, slots } = getBlueprint('bp-lobster') as CharacterBlueprint;
  const gemHand = slots.findIndex((slot) => slot.type === 'Hand');
  const equipped = slots.map((slot, index) => slot.type === 'Hand' ? itemModel(index === gemHand ? 'rustyHammer' : 'rustySword') : null);
  const fighter = new Fighter3D(arena, {
    side: 'player', blueprintId: id, blocks, slots, equipped,
    slotEffects: slots.map((_, index) => index === gemHand ? ['poison'] : []),
    colorOf: () => 0xffffff, alive: () => true,
  });
  try {
    const materials: MeshStandardMaterial[] = [];
    const attachments = fighter.root.children[0].children[0].children.slice(blocks.length);
    expect(attachments).toHaveLength(2);
    for (const attachment of attachments) attachment.traverse((object) => {
      if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) materials.push(object.material);
    });
    expect(materials).toHaveLength(equipped.reduce((count, model) => count + (model?.blocks.length ?? 0), 0));
    const colors = () => materials.map((material) => material.emissive.getHex());
    const base = colors();
    const hammer = equipped[gemHand]!;
    expect(base.slice(0, hammer.blocks.length)).toEqual(hammer.blocks.map((block) => block.color === '#f2f2f2' ? EFFECT_TINT.poison : 0));

    fighter.setWeaponBoosted(true);
    fighter.update(1 / 60);
    expect(colors()).toEqual(materials.map(() => ARTIFACT_GLOW.damageBoost));
    expect(materials.every((material) => material.emissiveIntensity > 0)).toBe(true);

    fighter.setWeaponBoosted(false);
    fighter.update(1 / 60);
    expect(colors()).toEqual(base);
    expect(materials.map((material) => material.emissiveIntensity > 0)).toEqual(base.map((color) => color !== 0));
  } finally {
    fighter.dispose();
    elemental.dispose();
    load.mockRestore();
  }
});

it('зеркало добавляет встречные блики к ряби щита и гасит их по окончании действия', () => {
  const load = vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(() => new Texture());
  const arena = { scene: new Scene(), now: 0, fx: { softMask: new Texture() } } as unknown as Arena3D;
  const { id, blocks } = getBlueprint('bp-waran') as CharacterBlueprint;
  const fighter = new Fighter3D(arena, {
    side: 'player', blueprintId: id, blocks, slots: [], equipped: [],
    colorOf: () => 0xffffff, alive: () => true,
  });
  const [shielded, unshielded] = fighter.root.children[0].children[0].children;
  const shell = (block: typeof shielded) => block.children.find((child): child is Mesh<BufferGeometry, ShaderMaterial> => child instanceof Mesh && child.material instanceof ShaderMaterial);

  try {
    fighter.setArtifactBlockGlows(new Map([[0, 'shield']]));
    const shieldShell = shell(shielded);
    const isolatedPositions = shieldShell!.geometry.getAttribute('position').array.slice();
    expect(shieldShell?.material.defines).toEqual({ SHIELD_RIPPLE: 1, REFLECTION_BANDS: 0 });
    expect(shell(unshielded)).toBeUndefined();

    fighter.setArtifactBlockGlows(new Map([[0, 'both'], [1, 'reflect']]));
    expect(shell(shielded)).toBe(shieldShell);
    expect(shieldShell?.material.defines).toEqual({ SHIELD_RIPPLE: 1, REFLECTION_BANDS: 1 });
    expect(shieldShell?.material.uniforms.reflectionColor.value.getHex(LinearSRGBColorSpace)).toBe(ARTIFACT_BLOCK_GLOW.both.highlight);
    expect(shell(unshielded)?.material.defines).toEqual({ SHIELD_RIPPLE: 0, REFLECTION_BANDS: 1 });
    expect(shieldShell!.geometry.getAttribute('position').array).not.toEqual(isolatedPositions);

    fighter.setArtifactBlockGlows(new Map([[0, 'shield']]));
    expect(shieldShell?.material.defines).toEqual({ SHIELD_RIPPLE: 1, REFLECTION_BANDS: 0 });
    expect(shell(unshielded)).toBeUndefined();
    expect(shieldShell!.geometry.getAttribute('position').array).toEqual(isolatedPositions);
  } finally {
    fighter.dispose();
    load.mockRestore();
  }
});

it('оболочки сохраняют внешний отступ и не дублируют поверхности на стыках и в углах', () => {
  const positions: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
  const blocks: BlockGeometry[] = positions.map((pos) => ({ shape: 'cube', pos, rot: [0, 0, 0] }));
  const transforms = new Map(positions.map((pos, index) => [index, new Matrix4().makeTranslation(...pos)]));
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const meshes = [...artifactShellGeometries(blocks, transforms)].map(([index, geometry]) => {
    const mesh = new Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(transforms.get(index)!);
    mesh.updateMatrixWorld(true);
    return mesh;
  });
  const hits = (origin: Vec3, direction: Vec3) => new Raycaster(new Vector3(...origin), new Vector3(...direction)).intersectObjects(meshes);
  try {
    const alongRow = hits([-2, 0.13, 0.2], [1, 0, 0]);
    expect(alongRow).toHaveLength(2);
    expect(alongRow[0].point.x).toBeCloseTo(-0.58);
    expect(alongRow[1].point.x).toBeCloseTo(1.58);

    const intoCorner = hits([0.46, 0.53, 2], [0, 0, -1]);
    expect(intoCorner).toHaveLength(2);
    expect(intoCorner[0].point.z).toBeCloseTo(0.58);
    expect(intoCorner[1].point.z).toBeCloseTo(-0.58);
  } finally {
    for (const mesh of meshes) mesh.geometry.dispose();
    material.dispose();
  }
});
