// works out how light falls in the rooms behind the front page, once, so that a browser only has
// to look it up. run it after changing plan.ts or build-rooms.ts:
//   node scripts/bake-rooms.ts          (node 24 or newer, about a minute. sharp comes with next)
//
// every visible side of every box gets a patch in one picture. the picture is three grey ones on
// top of one another: light of the sky, light the sun leaves behind after its first touch, and
// light of the lamps. the shader mixes them, so day and night are the same picture.

import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { EYE, GLASS, HOUSE, LAMPS, QUAD_BYTES, ROOMS, STUFF, SUN, WINDOW } from '../scene/plan.ts';
import { build, fingerprint } from './build-rooms.ts';

const OUT = new URL('../scene/baked/', import.meta.url);
const WIDE = 768;
const PASSES = 4;
const RAYS = Number(process.env.RAYS ?? 648);
const SKY_RAYS = Number(process.env.SKY_RAYS ?? 64);
// how much light each kind of surface gives back
const RETURNS = [0.74, 0.8, 0.42, 0.78, 0.34, 0.78, 0.45, 0.12, 0.78, 0.4, 0, 0.78];

interface Face {
  // whether anybody gets to see it. the light needs the others too, but not in detail
  shown: boolean;
  box: number;
  // 0 to 5: towards -x, +x, -y, +y, -z, +z
  side: number;
  start: number;
  wide: number;
  tall: number;
}

const boxes = build();
const count = boxes.length;

// ---- the boxes in a tree, so that a ray only meets the ones near it

const lows = new Float64Array(count * 3);
const highs = new Float64Array(count * 3);
boxes.forEach(({ min, max }, index) => {
  lows.set(min, index * 3);
  highs.set(max, index * 3);
});

interface Tree {
  bounds: Float64Array;
  // a leaf has the boxes [a, b). anything else has its two halves in a and b
  leaf: Uint8Array;
  a: Int32Array;
  b: Int32Array;
  order: Int32Array;
}

function plant(): Tree {
  const order = Int32Array.from({ length: count }, (_, index) => index);
  const bounds: number[] = [];
  const leaf: number[] = [];
  const as: number[] = [];
  const bs: number[] = [];
  const middle = (box: number, axis: number) => lows[box * 3 + axis] + highs[box * 3 + axis];
  function grow(from: number, to: number): number {
    const node = leaf.length;
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let at = from; at < to; at += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        low[axis] = Math.min(low[axis], lows[order[at] * 3 + axis]);
        high[axis] = Math.max(high[axis], highs[order[at] * 3 + axis]);
      }
    }
    bounds.push(...low, ...high);
    leaf.push(0);
    as.push(0);
    bs.push(0);
    if (to - from <= 2) {
      leaf[node] = 1;
      as[node] = from;
      bs[node] = to;
      return node;
    }
    const size = high.map((value, axis) => value - low[axis]);
    const axis = size.indexOf(Math.max(...size));
    order.subarray(from, to).sort((one, other) => middle(one, axis) - middle(other, axis));
    const half = (from + to) >> 1;
    as[node] = grow(from, half);
    bs[node] = grow(half, to);
    return node;
  }
  grow(0, count);
  return { bounds: Float64Array.from(bounds), leaf: Uint8Array.from(leaf), a: Int32Array.from(as), b: Int32Array.from(bs), order };
}

const tree = plant();
const stack = new Int32Array(64);
let hitBox = -1;
let hitSide = 0;

// the distance to the first box, or infinity. with any, whatever is in the way will do
function trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, any: boolean): number {
  const ix = 1 / dx;
  const iy = 1 / dy;
  const iz = 1 / dz;
  const { bounds, leaf, a, b, order } = tree;
  let nearest = far;
  let depth = 1;
  hitBox = -1;
  stack[0] = 0;
  while (depth > 0) {
    depth -= 1;
    const node = stack[depth];
    const n = node * 6;
    let t0 = (bounds[n] - ox) * ix;
    let t1 = (bounds[n + 3] - ox) * ix;
    let enter = Math.min(t0, t1);
    let leave = Math.max(t0, t1);
    t0 = (bounds[n + 1] - oy) * iy;
    t1 = (bounds[n + 4] - oy) * iy;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    t0 = (bounds[n + 2] - oz) * iz;
    t1 = (bounds[n + 5] - oz) * iz;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    if (leave < Math.max(enter, 0) || enter > nearest) continue;
    if (leaf[node] === 0) {
      stack[depth] = a[node]!;
      stack[depth + 1] = b[node]!;
      depth += 2;
      continue;
    }
    for (let at = a[node]; at < b[node]; at += 1) {
      const box = order[at];
      const o = box * 3;
      const x0 = (lows[o] - ox) * ix;
      const x1 = (highs[o] - ox) * ix;
      const y0 = (lows[o + 1] - oy) * iy;
      const y1 = (highs[o + 1] - oy) * iy;
      const z0 = (lows[o + 2] - oz) * iz;
      const z1 = (highs[o + 2] - oz) * iz;
      const nx = Math.min(x0, x1);
      const ny = Math.min(y0, y1);
      const nz = Math.min(z0, z1);
      const into = Math.max(nx, ny, nz);
      const out = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
      if (out < into || into <= 0 || into >= nearest) continue;
      nearest = into;
      hitBox = box;
      hitSide = into === nx ? (dx > 0 ? 0 : 1) : into === ny ? (dy > 0 ? 2 : 3) : dz > 0 ? 4 : 5;
      if (any) return nearest;
    }
  }
  return nearest;
}

const inside = (x: number, y: number, z: number): boolean => {
  for (let o = 0; o < count * 3; o += 3) {
    if (
      x > lows[o] + 1e-6 && x < highs[o] - 1e-6 &&
      y > lows[o + 1] + 1e-6 && y < highs[o + 1] - 1e-6 &&
      z > lows[o + 2] + 1e-6 && z < highs[o + 2] - 1e-6
    ) return true;
  }
  return false;
};

// ---- the sides of the boxes, and the points on them

const across = (side: number) => ((side >> 1) + 1) % 3;
const along = (side: number) => ((side >> 1) + 2) % 3;
const extent = (box: number, axis: number) => highs[box * 3 + axis] - lows[box * 3 + axis];

const NORMALS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const;

const dot = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => ax * bx + ay * by + az * bz;
const spot = new Float64Array(3);
// a little above the surface. corners step in, so that they aren't inside the wall beside them
function locate(face: Face, column: number, row: number): Float64Array {
  const o = face.box * 3;
  const normal = face.side >> 1;
  const u = across(face.side);
  const v = along(face.side);
  const step = (index: number, of: number, size: number) => {
    const at = of === 1 ? size / 2 : (index / (of - 1)) * size;
    const margin = Math.min(0.004, size / 4);
    return Math.min(size - margin, Math.max(margin, at));
  };
  spot[normal] = face.side & 1 ? highs[o + normal] + 0.0005 : lows[o + normal] - 0.0005;
  spot[u] = lows[o + u] + step(column, face.wide, extent(face.box, u));
  spot[v] = lows[o + v] + step(row, face.tall, extent(face.box, v));
  return spot;
}

// a side nobody can see from the way through the doors needs no picture
function visible(face: Face): boolean {
  const [nx, ny, nz] = NORMALS[face.side];
  const first = ROOMS[0].from;
  const last = ROOMS.at(-1)!.to - 0.5;
  for (const [u, v] of [[0.5, 0.5], [0.04, 0.04], [0.96, 0.04], [0.04, 0.96], [0.96, 0.96], [0.25, 0.5], [0.75, 0.5], [0.5, 0.2], [0.5, 0.8]] as const) {
    const [x, y, z] = locate(face, Math.round(u * (face.wide - 1)), Math.round(v * (face.tall - 1))) as unknown as [number, number, number];
    for (let from = first; from < Math.min(last, z); from += 0.2) {
      for (const [ex, ey] of [[0, EYE], [-0.12, EYE + 0.1], [0.12, EYE - 0.1]] as const) {
        const [dx, dy, dz] = [ex - x, ey - y, from - z];
        const length = Math.hypot(dx, dy, dz);
        if (dot(nx, ny, nz, dx, dy, dz) <= 0) continue;
        if (trace(x, y, z, dx / length, dy / length, dz / length, length, true) >= length) return true;
      }
    }
  }
  return false;
}

function survey(): { faces: Face[]; index: Int32Array; total: number } {
  const faces: Face[] = [];
  const index = new Int32Array(count * 6).fill(-1);
  let total = 0;
  for (let box = 0; box < count; box += 1) {
    for (let side = 0; side < 6; side += 1) {
      const [x, y, z] = [0, 1, 2].map((axis) => (lows[box * 3 + axis] + highs[box * 3 + axis]) / 2) as [number, number, number];
      const middle = [x, y, z];
      const normal = side >> 1;
      middle[normal] = side & 1 ? highs[box * 3 + normal] : lows[box * 3 + normal];
      // the outside of the house and the undersides of its floors
      const out = side & 1 ? 0.01 : -0.01;
      const at = middle.map((value, axis) => (axis === normal ? value + out : value));
      if (
        at[0] < GLASS - 0.1 || at[0] > HOUSE.right + 0.02 || at[1] < 0 || at[1] > HOUSE.high ||
        at[2] < ROOMS[0].from || at[2] > ROOMS.at(-1)!.to
      ) continue;
      const [u, v] = [extent(box, across(side)), extent(box, along(side))];
      const shown = visible({ shown: true, box, side, start: 0, wide: 25, tall: 25 });
      const texel = !shown ? 0.2 : boxes[box].stuff === STUFF.ceiling ? 0.11 : u * v > 0.8 ? 0.05 : 0.032;
      const texels = (size: number) => Math.min(250, Math.max(2, Math.round(size / texel) + 1));
      index[box * 6 + side] = faces.length;
      faces.push({ shown, box, side, start: total, wide: texels(u), tall: texels(v) });
      total += faces.at(-1)!.wide * faces.at(-1)!.tall;
    }
  }
  return { faces, index, total };
}

const { faces, index: faceOf, total } = survey();

// ---- the light itself. three numbers per point: sky, sun, lamps

// brighter above than what the street sends up
const sky = (dy: number) => {
  const t = Math.min(1, Math.max(0, (dy + 0.12) / 0.3));
  return 0.3 + 0.7 * t * t * (3 - 2 * t);
};

function randomness(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}


function direct(face: Face, x: number, y: number, z: number, random: () => number, into: Float64Array): void {
  const [nx, ny, nz] = NORMALS[face.side];
  into.fill(0);
  const room = boxes[face.box].room;
  const across = 2 * WINDOW.half;
  const upward = WINDOW.top - WINDOW.sill;
  ROOMS.forEach(({ windows }, index) => {
    if (Math.abs(index - room) > 1) return;
    const grid = index === room ? Math.round(Math.sqrt(SKY_RAYS)) : Math.round(Math.sqrt(SKY_RAYS) / 2);
    for (const at of windows) {
      let sum = 0;
      for (let i = 0; i < grid * grid; i += 1) {
        const pz = at - WINDOW.half + (((i % grid) + random()) / grid) * across;
        const py = WINDOW.sill + ((Math.floor(i / grid) + random()) / grid) * upward;
        const [dx, dy, dz] = [GLASS - 0.03 - x, py - y, pz - z];
        const square = Math.max(0.01, dx * dx + dy * dy + dz * dz);
        const length = Math.sqrt(square);
        const facing = dot(nx, ny, nz, dx, dy, dz) / length;
        if (facing <= 0 || dx >= 0) continue;
        if (trace(x, y, z, dx / length, dy / length, dz / length, length, true) < length) continue;
        sum += (sky(dy / length) * facing * (-dx / length)) / square;
      }
      into[0] += (sum * across * upward) / (grid * grid) / Math.PI;
    }
  });
  // nothing gets more than the whole sky
  into[0] = Math.min(1, into[0]);
  const towards = -dot(nx, ny, nz, ...SUN);
  if (towards > 0) {
    let seen = 0;
    for (let i = 0; i < 6; i += 1) {
      const wobble = () => (random() - 0.5) * 0.012;
      if (trace(x, y, z, -SUN[0] + wobble(), -SUN[1] + wobble(), -SUN[2] + wobble(), 60, true) === 60) seen += 1 / 6;
    }
    into[1] = seen * towards;
  }
  for (const { at: [lx, ly, lz], power } of LAMPS) {
    if (Math.abs(lz - z) > 9) continue;
    for (let i = 0; i < 24; i += 1) {
      const wobble = () => (random() - 0.5) * 0.09;
      const [dx, dy, dz] = [lx + wobble() - x, ly + wobble() * 0.6 - y, lz + wobble() - z];
      const square = Math.max(0.01, dx * dx + dy * dy + dz * dz);
      const length = Math.sqrt(square);
      const facing = dot(nx, ny, nz, dx, dy, dz) / length;
      if (facing <= 0) continue;
      if (trace(x, y, z, dx / length, dy / length, dz / length, length, true) < length) continue;
      // the shade lets it out below, some of it above, and glows a little itself
      const down = dy / length;
      const cone = (from: number, to: number) => {
        const t = Math.min(1, Math.max(0, (down - from) / (to - from)));
        return t * t * (3 - 2 * t);
      };
      into[2] += (power * (0.1 + cone(0.3, 0.62) + 0.55 * cone(-0.62, -0.9)) * facing) / square / 24;
    }
  }
}

// what comes in from everywhere else, looked up in the round before
function gathered(face: Face, x: number, y: number, z: number, random: () => number, before: Float32Array, into: Float64Array): void {
  const side = face.side;
  const normal = side >> 1;
  const sign = side & 1 ? 1 : -1;
  const u = across(side);
  const v = along(side);
  const direction = [0, 0, 0];
  into.fill(0);
  const rows = Math.round(Math.sqrt(RAYS / 2));
  const columns = rows * 2;
  const turn = random();
  for (let i = 0; i < rows * columns; i += 1) {
    const radius = Math.sqrt((Math.floor(i / columns) + random()) / rows);
    const angle = 2 * Math.PI * (((i % columns) + random()) / columns + turn);
    direction[u] = radius * Math.cos(angle);
    direction[v] = radius * Math.sin(angle);
    direction[normal] = sign * Math.sqrt(Math.max(1e-9, 1 - radius * radius));
    const length = trace(x, y, z, direction[0], direction[1], direction[2], 60, false);
    if (hitBox < 0) continue;
    const id = faceOf[hitBox * 6 + hitSide];
    if (id < 0) continue;
    const there = faces[id];
    const spotted = [x + direction[0] * length, y + direction[1] * length, z + direction[2] * length];
    const place = (axis: number, texels: number) => {
      const t = (spotted[axis] - lows[hitBox * 3 + axis]) / extent(hitBox, axis);
      return Math.min(texels - 1, Math.max(0, Math.round(t * (texels - 1))));
    };
    const at = (there.start + place(along(hitSide), there.tall) * there.wide + place(across(hitSide), there.wide)) * 3;
    const returned = RETURNS[boxes[hitBox].stuff];
    for (let light = 0; light < 3; light += 1) into[light] += before[at + light] * returned;
  }
  for (let light = 0; light < 3; light += 1) into[light] /= rows * columns;
}

interface Job {
  next: Int32Array;
  first: Float32Array;
  before: Float32Array;
  after: Float32Array;
  buried: Uint8Array;
}

function work({ next, first, before, after, buried }: Job, pass: number): void {
  const light = new Float64Array(3);
  for (let id = Atomics.add(next, 0, 1); id < faces.length; id = Atomics.add(next, 0, 1)) {
    const face = faces[id];
    const random = randomness(id * 97 + pass * 7919 + 1);
    for (let texel = 0; texel < face.wide * face.tall; texel += 1) {
      const at = face.start + texel;
      const [x, y, z] = locate(face, texel % face.wide, Math.floor(texel / face.wide)) as unknown as [number, number, number];
      if (pass === 0) {
        if (inside(x, y, z)) {
          buried[at] = 1;
          continue;
        }
        direct(face, x, y, z, random, light);
        first.set(light, at * 3);
        continue;
      }
      if (buried[at] === 1) continue;
      gathered(face, x, y, z, random, before, light);
      for (let i = 0; i < 3; i += 1) after[at * 3 + i] = first[at * 3 + i] + light[i];
    }
  }
}

// ---- a point inside something else takes after its neighbours, and noise is smoothed a little

function settle(light: Float32Array, buried: Uint8Array): void {
  for (const { start, wide, tall } of faces) {
    const known = Uint8Array.from({ length: wide * tall }, (_, at) => 1 - buried[start + at]);
    if (!known.includes(1)) continue;
    while (known.includes(0)) {
      const was = known.slice();
      for (let at = 0; at < was.length; at += 1) {
        if (was[at] === 1) continue;
        const [x, y] = [at % wide, Math.floor(at / wide)];
        const near = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => a >= 0 && a < wide && b >= 0 && b < tall && was[b * wide + a] === 1);
        if (near.length === 0) continue;
        for (let i = 0; i < 3; i += 1) {
          light[(start + at) * 3 + i] = near.reduce((sum, [a, b]) => sum + light[(start + b * wide + a) * 3 + i], 0) / near.length;
        }
        known[at] = 1;
      }
    }
  }
}

function smooth(light: Float32Array): void {
  for (const { start, wide, tall } of faces) {
    if (wide < 5 || tall < 5) continue;
    for (let i = 0; i < 3; i += 1) {
      const value = (x: number, y: number) => light[(start + y * wide + x) * 3 + i];
      const blurred = new Float32Array(wide * tall);
      for (let y = 0; y < tall; y += 1) {
        for (let x = 0; x < wide; x += 1) {
          const here = value(x, y);
          let sum = 0;
          let weight = 0;
          for (let b = Math.max(0, y - 2); b <= Math.min(tall - 1, y + 2); b += 1) {
            for (let a = Math.max(0, x - 2); a <= Math.min(wide - 1, x + 2); a += 1) {
              const there = value(a, b);
              const apart = Math.abs(there - here) / (0.12 * (here + there) + 1e-5);
              const w = Math.exp(-((a - x) ** 2 + (b - y) ** 2) / 3 - apart * apart);
              sum += there * w;
              weight += w;
            }
          }
          blurred[y * wide + x] = sum / weight;
        }
      }
      for (let at = 0; at < blurred.length; at += 1) light[(start + at) * 3 + i] = blurred[at]!;
    }
  }
}

async function main(): Promise<void> {
  const began = Date.now();
  const shared = <T extends Float32Array | Uint8Array | Int32Array>(kind: new (buffer: SharedArrayBuffer) => T, bytes: number) => new kind(new SharedArrayBuffer(bytes));
  const job: Job = {
    next: shared(Int32Array, 4),
    first: shared(Float32Array, total * 12),
    before: shared(Float32Array, total * 12),
    after: shared(Float32Array, total * 12),
    buried: shared(Uint8Array, total),
  };
  const hands = Number(process.env.WORKERS ?? Math.max(1, availableParallelism() - 2));
  const workers = Array.from({ length: hands }, () => new Worker(new URL(import.meta.url), { workerData: job }));
  const round = async (pass: number) => {
    Atomics.store(job.next, 0, 0);
    await Promise.all(workers.map((worker) => new Promise<void>((done, failed) => {
      worker.once('message', () => done());
      worker.once('error', failed);
      worker.postMessage(pass);
    })));
  };
  console.log(`${count} boxes, ${faces.length} sides, ${total} points, ${hands} workers`);
  await round(0);
  settle(job.first, job.buried);
  job.before.set(job.first);
  console.log(`first light after ${((Date.now() - began) / 1000).toFixed(1)} s`);
  for (let pass = 1; pass <= PASSES; pass += 1) {
    await round(pass);
    settle(job.after, job.buried);
    job.before.set(job.after);
    console.log(`round ${pass} after ${((Date.now() - began) / 1000).toFixed(1)} s`);
  }
  await Promise.all(workers.map((worker) => worker.terminate()));
  // the sun's first touch is drawn sharper than a picture could keep it
  const light = job.after;
  for (let at = 0; at < total; at += 1) light[at * 3 + 1] -= job.first[at * 3 + 1];
  smooth(light);

  const shown = faces.filter((face) => face.shown);
  const packed = [...shown].sort((a, b) => b.tall - a.tall || b.wide - a.wide);
  const places = new Map<Face, [number, number]>();
  let [x, y, shelf] = [0, 0, 0];
  for (const face of packed) {
    if (x + face.wide > WIDE) [x, y, shelf] = [0, y + shelf, 0];
    places.set(face, [x, y]);
    x += face.wide;
    shelf = Math.max(shelf, face.tall);
  }
  const tall = y + shelf;
  const most = [0, 1, 2].map((i) => {
    const values = shown.flatMap(({ start, wide, tall: rows }) => Array.from({ length: wide * rows }, (_, at) => light[(start + at) * 3 + i])).sort((a, b) => a - b);
    return values[Math.floor(values.length * 0.998)];
  });
  const grey = new Uint8Array(WIDE * tall * 3);
  const chance = randomness(1);
  for (const face of shown) {
    const [left, top] = places.get(face)!;
    for (let at = 0; at < face.wide * face.tall; at += 1) {
      const to = (top + Math.floor(at / face.wide)) * WIDE + left + (at % face.wide);
      for (let i = 0; i < 3; i += 1) {
        const value = Math.min(1, Math.max(0, light[(face.start + at) * 3 + i] / most[i]));
        // the eye sees steps in the dark first, so the dark gets most of them. rounding up or
        // down by chance blurs the ones that are left
        grey[i * WIDE * tall + to] = Math.min(255, Math.floor(255 * Math.cbrt(value) + chance()));
      }
    }
  }

  // near things first, so that what they hide isn't painted
  shown.sort((a, b) => lows[a.box * 3 + 2] - lows[b.box * 3 + 2] || a.start - b.start);
  const windows = ROOMS.flatMap((room, index) => room.windows.map((at) => ({ index, at })));
  const quads = Buffer.alloc((shown.length + windows.length) * QUAD_BYTES);
  shown.forEach((face, index) => {
    const at = index * QUAD_BYTES;
    const o = face.box * 3;
    const normal = face.side >> 1;
    for (let axis = 0; axis < 3; axis += 1) {
      const value = axis === normal && face.side & 1 ? highs[o + axis] : lows[o + axis];
      quads.writeInt16LE(Math.round(value * 1000), at + axis * 2);
    }
    const { stuff, room, tint } = boxes[face.box];
    const [left, top] = places.get(face)!;
    quads.writeUInt8(face.side, at + 6);
    quads.writeUInt8(stuff, at + 7);
    quads.writeUInt16LE(Math.round(extent(face.box, across(face.side)) * 1000), at + 8);
    quads.writeUInt16LE(Math.round(extent(face.box, along(face.side)) * 1000), at + 10);
    quads.writeUInt16LE(left, at + 12);
    quads.writeUInt16LE(top, at + 14);
    quads.writeUInt8(face.wide, at + 16);
    quads.writeUInt8(face.tall, at + 17);
    quads.writeUInt8(room, at + 18);
    quads.writeUInt8(tint, at + 19);
  });
  // what is outside. it shines by itself, so it has no place in the picture of the light
  windows.forEach(({ index, at }, extra) => {
    const to = (shown.length + extra) * QUAD_BYTES;
    [GLASS - 0.04, WINDOW.sill, at - WINDOW.half].forEach((value, axis) => quads.writeInt16LE(Math.round(value * 1000), to + axis * 2));
    quads.writeUInt8(1, to + 6);
    quads.writeUInt8(STUFF.sky, to + 7);
    quads.writeUInt16LE(Math.round((WINDOW.top - WINDOW.sill) * 1000), to + 8);
    quads.writeUInt16LE(Math.round(WINDOW.half * 2000), to + 10);
    quads.writeUInt8(1, to + 16);
    quads.writeUInt8(1, to + 17);
    quads.writeUInt8(index, to + 18);
  });
  if (process.env.KEEP) writeFileSync(process.env.KEEP, grey);
  const { default: sharp } = await import('sharp');
  const picture = await sharp(grey, { raw: { width: WIDE, height: tall * 3, channels: 1 } })
    .toColourspace('b-w').webp({ quality: Number(process.env.QUALITY ?? 98), effort: 6 }).toBuffer();
  writeFileSync(new URL('light.webp', OUT), picture);
  writeFileSync(new URL('quads.bin', OUT), quads);
  writeFileSync(new URL('about.json', OUT), `${JSON.stringify({ wide: WIDE, tall, quads: shown.length + windows.length, most: most.map((value) => Number(value.toFixed(4))), plan: fingerprint() }, null, 2)}\n`);
  console.log(`${shown.length} sides on ${WIDE} x ${tall} x 3, ${(picture.length / 1024).toFixed(0)} kb of light, ${(quads.length / 1024).toFixed(0)} kb of rooms, ${((Date.now() - began) / 1000).toFixed(1)} s`);
}

if (!isMainThread && workerData) {
  parentPort!.on('message', (pass: number) => {
    work(workerData as Job, pass);
    parentPort!.postMessage(pass);
  });
} else {
  await main();
}
