import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import about from '../scene/baked/about.json';
import { QUAD_BYTES, ROOMS, STUFF } from '../scene/plan';
import { build, fingerprint } from '../scripts/build-rooms';

const quads = readFileSync(new URL('../scene/baked/quads.bin', import.meta.url));

describe('the light in the rooms', () => {
  it('was baked for the rooms as they are now', () => {
    // if this fails, somebody changed plan.ts or build-rooms.ts: node scripts/bake-rooms.ts
    expect(about.plan).toBe(fingerprint());
  });

  it('has a place of its own for every side one can see', () => {
    expect(quads.length).toBe(about.quads * QUAD_BYTES);
    const taken = new Uint8Array(about.wide * about.tall);
    for (let at = 0; at < quads.length; at += QUAD_BYTES) {
      if (quads.readUInt8(at + 7) === STUFF.sky) continue;
      const [left, top] = [quads.readUInt16LE(at + 12), quads.readUInt16LE(at + 14)];
      const [wide, tall] = [quads.readUInt8(at + 16), quads.readUInt8(at + 17)];
      expect(left + wide).toBeLessThanOrEqual(about.wide);
      expect(top + tall).toBeLessThanOrEqual(about.tall);
      for (let y = top; y < top + tall; y += 1) {
        for (let x = left; x < left + wide; x += 1) taken[y * about.wide + x] += 1;
      }
    }
    expect(taken.some((times) => times > 1)).toBe(false);
  });
});

describe('the rooms', () => {
  const boxes = build();

  it('keep the way through the doors free', () => {
    const last = ROOMS[ROOMS.length - 1].to - 0.05;
    const inTheWay = boxes.filter(({ min, max }) => min[0] < 0.4 && max[0] > -0.4 && min[1] < 2 && max[1] > 0.3 && min[2] < last && max[2] > ROOMS[0].from + 0.1);
    expect(inTheWay).toEqual([]);
  });

  it('have boxes with an inside', () => {
    for (const { min, max } of boxes) {
      expect(max.every((value, axis) => value > min[axis])).toBe(true);
    }
  });
});
