import type { BlockGeometry } from '../data/types';

const cube = (pos: BlockGeometry['pos'], color: string): BlockGeometry => ({
  shape: 'cube', pos, rot: [0, 0, 0], color,
});

const palm = '#bd7d55';
const thumb = '#e5a56e';
const knuckles = ['#eac291', '#e3b584', '#dca578', '#cc966a'];
const chestColumns = [0, 1, 2, 3, 4];

export const FIST_ICON_MODEL = {
  yaw: 35,
  blocks: [
    cube([1, 0, 0], palm),
    cube([2, 0, 0], palm),
    ...[0, 1, 2, 3].flatMap((x) => [
      cube([x, 1, 0], palm),
      cube([x, 2, 0], x === 3 ? knuckles[x] : palm),
      cube([x, 2, 1], palm),
    ]),
    ...[0, 1, 2].map((x) => cube([x, 3, 0], knuckles[x])),
    cube([-1, 2, 0], thumb),
    cube([0, 2, -1], thumb),
    cube([1, 2, -1], '#edb984'),
  ],
};

export const CHEST_ICON_MODEL = {
  yaw: 19,
  blocks: chestColumns.flatMap((x) => {
    const band = x === 0 || x === 4;
    const oak = band ? '#764827' : '#a66b35';
    const lid = band ? '#ae7d41' : '#d29650';
    return [
      ...[0, 1, 2].map((z) => cube([x, 0, z], oak)),
      cube([x, 1, 0], x === 2 ? '#f5cb5b' : band ? '#b88443' : '#71401f'),
      cube([x, 1, 1], oak),
      cube([x, 1, 2], oak),
      { shape: 'triangle', pos: [x, 2, 0], rot: [180, 0, 0], color: lid } satisfies BlockGeometry,
      cube([x, 2, 1], lid),
      { shape: 'triangle', pos: [x, 2, 2], rot: [180, 180, 0], color: lid } satisfies BlockGeometry,
    ];
  }),
};
