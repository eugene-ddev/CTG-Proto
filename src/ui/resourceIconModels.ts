import type { BlockGeometry, ResourceItem } from '../data/types';

const cube = (pos: BlockGeometry['pos'], color: string): BlockGeometry => ({
  shape: 'cube', pos, rot: [0, 0, 0], color,
});

const segment = (pos: BlockGeometry['pos'], rot: BlockGeometry['rot'], color: string): BlockGeometry => ({
  shape: 'triangle', pos, rot, color,
});

type ModeledResourceIcon = Exclude<ResourceItem['icon'], 'cube'>;

const stone = '#909dab';
const paper = '#f4e5bd';
const paperRoll = '#d6a969';
const brass = '#cc9a4b';
const gold = '#e8b655';
const wood = '#88572f';
const caseLining = '#604a4c';

export const RESOURCE_ICON_MODELS: Record<ModeledResourceIcon, { blocks: BlockGeometry[]; yaw: number }> = {
  alchemist: {
    yaw: 20,
    blocks: [
      cube([0, 0, 0], '#725985'), cube([1, 0, 0], '#725985'), cube([2, 0, 0], '#725985'),
      cube([0, 1, 0], '#ad64cb'), cube([2, 1, 0], '#66bfc9'),
      segment([0, 2, 0], [0, 0, 0], paper), segment([2, 2, 0], [0, 180, 0], paper),
    ],
  },
  leatherworker: {
    yaw: 20,
    blocks: [
      cube([0, 0, 0], wood), cube([1, 0, 0], '#aa6034'), cube([2, 0, 0], wood),
      segment([0, 1, 0], [0, 0, 0], '#b7804e'), cube([1, 1, 0], brass),
      segment([2, 1, 0], [0, 180, 0], '#b7804e'),
    ],
  },
  whetstone: {
    yaw: 0,
    blocks: [
      segment([0, 0, 0], [180, 90, 0], stone),
      cube([1, 0, 0], stone),
      cube([2, 0, 0], stone),
      segment([3, 0, 0], [180, -90, 0], stone),
    ],
  },
  parchment: {
    yaw: 32,
    blocks: [
      ...[-1, 0, 1, 2].map((x) => segment([x, 0, 0], [0, 180, 0], paperRoll)),
      ...[1, 2].flatMap((y) => [0, 1].map((x) => cube([x, y, 0], paper))),
      ...[-1, 0, 1, 2].map((x) => segment([x, 3, 0], [180, 0, 0], '#dfb57e')),
    ],
  },
  jeweler: {
    yaw: 11,
    blocks: [
      ...[0, 1, 2].flatMap((x) => [
        cube([x, 0, 0], x === 1 ? gold : wood),
        cube([x, 0, 1], caseLining),
        cube([x, 0, 2], wood),
      ]),
      ...[0, 1, 2].map((x) => cube([x, 1, 2], x === 1 ? caseLining : brass)),
      ...[0, 1, 2].map((x) => segment([x, 2, 2], [180, 0, 0], gold)),
      segment([1, 1, 1], [180, 180, 0], '#3cabed'),
    ],
  },
};
