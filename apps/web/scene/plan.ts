// the rooms behind the front page, in metres. x runs to the right, y up, z away from the reader.
// scripts/bake-rooms.ts builds them from these numbers and works out how the light falls.

export type Point = readonly [number, number, number];

export const HOUSE = { left: -3.3, right: 2.1, high: 4.2, wall: 0.28 } as const;
export const DOOR = { half: 0.6, high: 2.35 } as const;
export const WINDOW = { half: 0.5, sill: 0.75, top: 3.2, frame: 0.05, bar: 0.028, rows: 4 } as const;
// where the glazing bars are, a little way out from the inside of the wall
export const GLASS = HOUSE.left - 0.2;
export const EYE = 1.5;

export interface Room {
  from: number;
  to: number;
  windows: readonly number[];
}

const DEEP = 4.8;
const later = (n: number): Room => {
  const from = DEEP + HOUSE.wall + (n - 1) * (DEEP + HOUSE.wall);
  return { from, to: from + DEEP, windows: [from + 1.4, from + 3.5] };
};

// the first is longer, so that the reader can stand well back from its door
export const ROOMS: readonly Room[] = [
  { from: -2.6, to: DEEP, windows: [-0.7, 1.4, 3.5] },
  later(1),
  later(2),
  later(3),
];

const unit = ([x, y, z]: Point): Point => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

// the way the sun shines, in from the left
export const SUN = unit([0.745, -0.6, 0.3]);
const wall = (room: number) => ROOMS[room].to;

export interface Lamp {
  at: Point;
  power: number;
  // half the width of its shade below and above, and how far it reaches down and up from the bulb
  shade: readonly [number, number, number, number];
}

export const LAMPS: readonly Lamp[] = [
  // on the desk
  { at: [1.1, 1.09, wall(1) - 0.32], power: 1, shade: [0.125, 0.07, -0.02, 0.15] },
  // over the board
  { at: [1.4, 2.42, wall(2) - 0.3], power: 0.6, shade: [0.11, 0.075, -0.015, 0.085] },
  // over the table
  { at: [1.32, 1.76, wall(3) - 0.86], power: 1, shade: [0.21, 0.06, 0, 0.16] },
];

export const CLOCK = { at: [1.42, 1.93, wall(1)] as Point, radius: 0.27 } as const;

// the statement hangs at the end of all the doors, at the height of the eye
// as wide as this, or as tall when a phone makes it long
export const SHEET = { z: wall(3) - 0.012, wide: 1.25, tall: 1.5 } as const;

// what a surface is made of. the shader paints them, the bake only needs how much light they return
export const STUFF = {
  plaster: 0,
  ceiling: 1,
  boards: 2,
  paint: 3,
  wood: 4,
  paper: 5,
  folder: 6,
  metal: 7,
  door: 8,
  cork: 9,
  sky: 10,
  statement: 11,
} as const;

// one quad: where, how big, what, and which part of the light picture is its own
export const QUAD_BYTES = 20;
