"""Запекание рельефа куба и сегмента по UV игровых мешей. Требуются Pillow и NumPy.

Из корня прототипа: python tools/unity-export/block_maps.py [Assets/Resources/Models]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

MODELS = Path(__file__).resolve().parents[2] / 'src/assets/models'
UNITY = Path(sys.argv[1]) if len(sys.argv) > 1 else MODELS.parents[3] / 'CTG/Assets/Resources/Models'

# Сечение паза в долях ребра блока. Сохраняем горловину и скосы исходной детали Unity.
DEPTH = .27
SECTION = [(0.0, .125), (.35*DEPTH, .125), (.50*DEPTH, .16),
           (.70*DEPTH, .16), (DEPTH, .10)]
LENGTH = .625
BEVEL = .042
RELIEF = .36 * DEPTH
OCCLUSION = .68

X, Y, Z = np.eye(3)
# В каждой паре первая нормаль принадлежит грани с длинным пазом,
# вторая — соседней грани с его коротким сечением.
CUBE_GROOVES = [(-Z, -X), (X, -Z), (Z, X), (-X, Z), (-Y, -X)]
WEDGE_GROOVES = [(-Z, -X)]


def groove_floor(across, along, long_face):
    """0 на поверхности, 1 на дне. Обе проекции используют общую горловину."""
    width = np.abs(across)
    neck = SECTION[0][1]
    if long_face:
        inset = neck - np.hypot(width, np.maximum(along - (LENGTH - neck), 0))
    else:
        # Расстояние до стенки и дна сечения. На открытом ребре фаски нет.
        inset = SECTION[-1][0] - along
        for (z0, w0), (z1, w1) in zip(SECTION, SECTION[1:]):
            dz, dw = z1 - z0, w1 - w0
            t = np.clip(((along - z0) * dz + (width - w0) * dw) / (dz*dz + dw*dw), 0, 1)
            inset = np.minimum(inset, np.hypot(along - z0 - t*dz, width - w0 - t*dw))
        depths, widths = zip(*SECTION)
        inset = np.where(width <= np.interp(along, depths, widths), inset, 0)
    t = np.clip(inset / BEVEL, 0, 1)
    return t*t*(3 - 2*t)


def face_axes(mesh, face):
    """Мировые оси UV плоской грани и одна точка привязки."""
    pos, uv, indices = mesh
    tris = pos[indices]
    area = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    # Все рабочие грани лежат на внешней плоскости блока.
    coplanar = np.all(np.isclose(tris @ face, .5), axis=1)
    oriented_area = np.where(coplanar, area @ face, 0)
    if oriented_area.max() <= 0:
        raise ValueError(f'Не найдена плоская грань с нормалью {face}')
    tri = indices[np.argmax(oriented_area)]
    world_axes = np.linalg.solve(np.diff(uv[tri], axis=0), np.diff(pos[tri], axis=0))
    return pos[tri[0]], uv[tri[0]], world_axes


def bake_face(normal, ao, mesh, face, adjacent, long_face, normal_scale):
    origin, uv_origin, world_axes = face_axes(mesh, face)
    edge = (face + adjacent) / 2
    across_axis = np.cross(face, adjacent)
    local_axes = np.stack((across_axis, -adjacent), axis=1)
    uv_to_local = world_axes @ local_axes
    local_origin = (origin - edge) @ local_axes
    # Узкая окрестность отверстия включает следы старого запекания и один тексель запаса.
    end = LENGTH + .015 if long_face else SECTION[-1][0] + .015
    bounds = np.array([[-.245, -.001], [.245, -.001], [-.245, end], [.245, end]])
    uv_bounds = (bounds - local_origin) @ np.linalg.inv(uv_to_local) + uv_origin
    size = normal.shape[0]
    x0, y0 = np.maximum(0, np.floor(uv_bounds.min(axis=0)*size).astype(int))
    x1, y1 = np.minimum(size, np.ceil(uv_bounds.max(axis=0)*size).astype(int))
    v, u = (np.mgrid[y0:y1, x0:x1] + .5) / size
    local = (np.stack((u, v), axis=-1) - uv_origin) @ uv_to_local + local_origin
    across, along = local[..., 0], local[..., 1]
    mask = (np.abs(across) < .245) & (along >= -.001) & (along < end)
    floor = groove_floor(across, along, long_face)
    step = .001

    def slope(da, ds):
        return RELIEF * (groove_floor(across+da, along+ds, long_face)
                         - groove_floor(across-da, along-ds, long_face)) / (2*step)

    # Three.js строит касательный базис из градиентов U и V, нормируя их общим множителем.
    # PNG хранит строки сверху вниз, поэтому направление V для нормалей обратное.
    uv_grad = np.linalg.inv(uv_to_local)
    uv_grad[:, 1] *= -1
    tangent_frame = uv_grad / np.max(np.linalg.norm(uv_grad, axis=0))
    xy = np.stack((slope(step, 0), slope(0, step)), axis=-1) @ np.linalg.inv(tangent_frame).T / normal_scale
    vec = np.dstack((xy, np.ones_like(floor)))
    vec /= np.linalg.norm(vec, axis=-1, keepdims=True)
    normal[y0:y1, x0:x1][mask] = np.rint((vec[mask]+1)*127.5).astype('uint8')
    ao[y0:y1, x0:x1][mask] = np.rint(255*(1-OCCLUSION*floor[mask])).astype('uint8')


def export_maps(shape, source, grooves, scale, geometry, dest):
    mesh = (np.array(geometry['position']).reshape(-1, 3),
            np.array(geometry['uv']).reshape(-1, 2) * [1, -1] + [0, 1],
            np.array(geometry['index']).reshape(-1, 3))
    normal_path = UNITY / source / f'{source}_NormalMap.png'
    normal = np.array(Image.open(normal_path).convert('RGB'))
    if shape == 'cube':
        ao = np.array(Image.open(UNITY / source / f'{source}_HeightMap.png').convert('L'))
        # Белая точка на ровной части острова задней грани в исходной карте.
        normal[710:736, 1300:1332] = (128, 128, 255)
    else:
        ao = np.full(normal.shape[:2], 255, dtype='uint8')
    for long_normal, short_normal in grooves:
        bake_face(normal, ao, mesh, long_normal, short_normal, True, scale)
        bake_face(normal, ao, mesh, short_normal, long_normal, False, scale)
    for name, pixels, size in [('normal', normal, 1024), ('ao', ao, 512)]:
        path = dest / f'{shape}_{name}.png'
        Image.fromarray(pixels).resize((size, size), Image.Resampling.LANCZOS).save(path, optimize=True)
        print(path.name)


if __name__ == '__main__':
    meshes = json.loads((MODELS / 'blocks.json').read_text())
    export_maps('cube', 'Cube', CUBE_GROOVES, 2, meshes['cube'], MODELS)
    export_maps('wedge', 'Triangle', WEDGE_GROOVES, 1, meshes['wedge'], MODELS)
