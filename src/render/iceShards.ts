import { createRng } from '../core/rng';

export const MAX_ICE_SHARDS_PER_FACE = 6;

interface IceShard {
  u: number;
  v: number;
  width: number;
  height: number;
  tilt: number;
  azimuth: number;
}

export function iceShards(blockSeed: number, faceIndex: number): IceShard[] {
  const rng = createRng(blockSeed * 7 + faceIndex);
  const count = rng.int(3, MAX_ICE_SHARDS_PER_FACE);
  const shards: IceShard[] = [];
  for (let attempt = 0; shards.length < count && attempt < count * 4; attempt++) {
    const angle = rng.range(0, 2 * Math.PI);
    const reach = 0.88 * Math.sqrt(rng.next());
    const u = reach * Math.cos(angle), v = reach * Math.sin(angle);
    const height = 0.14 + 0.66 * rng.next() ** 1.65;
    const width = (0.22 + height * 0.70) * rng.range(0.72, 1.24);
    if (shards.some((shard) => Math.hypot(u - shard.u, v - shard.v) < 0.12 + 0.20 * (width + shard.width))) continue;
    shards.push({ u, v, width, height, tilt: rng.range(0.02, 0.42), azimuth: rng.range(0, 2 * Math.PI) });
  }
  return shards;
}
