import { createHash } from 'node:crypto';
import { DOOR, EYE, GLASS, HOUSE, LAMPS, ROOMS, SHEET, STUFF, SUN, WINDOW, type Point } from '../scene/plan.ts';

export interface Box {
  min: Point;
  max: Point;
  stuff: number;
  room: number;
  // a little lighter or darker than others of its kind, 0 to 255
  tint: number;
}

// every solid thing in the rooms, as boxes that lie along the walls. walls overlap where they
// meet, so that no light gets in through a crack.
export function build(): Box[] {
  const boxes: Box[] = [];
  let room = 0;
  let turn = 7;
  const add = (x: readonly [number, number], y: readonly [number, number], z: readonly [number, number], stuff: number, tint = 128) => {
    boxes.push({ min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], stuff, room, tint });
  };
  // the same "random" numbers every time
  const some = () => {
    turn = (turn * 16807) % 2147483647;
    return turn / 2147483647;
  };
  const { left, right, high, wall } = HOUSE;
  const { plaster, ceiling, boards, paint, wood, paper, folder, metal, door, cork, statement } = STUFF;

  function shell(): void {
    const { from, to, windows } = ROOMS[room];
    const last = room === ROOMS.length - 1;
    add([left - 0.02, right + 0.02], [-0.1, 0], [from - 0.02, to + 0.01], boards);
    add([left - 0.02, right + 0.02], [high, high + 0.1], [from - 0.02, to + 0.02], ceiling);
    add([right, right + 0.15], [-0.05, high + 0.05], [from - 0.02, to + 0.02], plaster);

    // the wall with the windows
    const outside = left - 0.34;
    let start = from - 0.02;
    for (const at of windows) {
      const [a, b] = [at - WINDOW.half, at + WINDOW.half];
      add([outside, left], [-0.05, high + 0.05], [start, a], plaster);
      add([outside, left], [-0.05, WINDOW.sill], [a, b], plaster);
      add([outside, left], [WINDOW.top, high + 0.05], [a, b], plaster);
      casement(at);
      start = b;
    }
    add([outside, left], [-0.05, high + 0.05], [start, to + 0.02], plaster);
    if (room === 0) {
      add([left, right], [0, high], [from - 0.15, from], plaster);
    }

    // the wall in front, with the door in it
    if (last) {
      add([left, right], [0, high], [to, to + 0.15], plaster);
    } else {
      add([left, -DOOR.half], [0, high], [to, to + wall], plaster);
      add([DOOR.half, right], [0, high], [to, to + wall], plaster);
      add([-DOOR.half - 0.01, DOOR.half + 0.01], [DOOR.high, high], [to, to + wall], plaster);
      doorway(to);
    }

    // skirting and cornice
    const edge = last ? 0 : DOOR.half + 0.14;
    add([left, last ? right : -edge], [0, 0.17], [to - 0.022, to], paint);
    if (!last) {
      add([edge, right], [0, 0.17], [to - 0.022, to], paint);
    }
    add([left, left + 0.022], [0, 0.17], [from, to], paint);
    add([right - 0.022, right], [0, 0.17], [from, to], paint);
    add([left, right], [high - 0.12, high], [to - 0.12, to], paint);
    add([left, right], [high - 0.2, high - 0.12], [to - 0.05, to], paint);
    add([left, left + 0.12], [high - 0.12, high], [from, to], paint);
    add([right - 0.12, right], [high - 0.12, high], [from, to], paint);
  }

  function casement(at: number): void {
    const { half, sill, top, frame, bar, rows } = WINDOW;
    const depth: readonly [number, number] = [GLASS - 0.025, GLASS + 0.025];
    const [a, b] = [at - half, at + half];
    add(depth, [sill, top], [a, a + frame], paint);
    add(depth, [sill, top], [b - frame, b], paint);
    add(depth, [sill, sill + frame], [a, b], paint);
    add(depth, [top - frame, top], [a, b], paint);
    add(depth, [sill, top], [at - 0.032, at + 0.032], paint);
    const pane = (top - sill - 2 * frame) / rows;
    for (let row = 1; row < rows; row += 1) {
      const y = sill + frame + row * pane;
      add([GLASS - 0.012, GLASS + 0.012], [y - bar / 2, y + bar / 2], [a, b], paint);
    }
    // the board one puts plants on, and a plain frame around it all
    add([left - 0.3, left + 0.05], [sill - 0.035, sill], [a - 0.05, b + 0.05], paint);
    add([left, left + 0.02], [sill, top + 0.1], [a - 0.1, a], paint);
    add([left, left + 0.02], [sill, top + 0.1], [b, b + 0.1], paint);
    add([left, left + 0.02], [top, top + 0.1], [a, b], paint);
  }

  function doorway(to: number): void {
    const { half, high: top } = DOOR;
    const beyond = to + wall;
    add([-half, half], [-0.1, 0.004], [to - 0.01, beyond + 0.01], wood, 150);
    add([-half, -half + 0.022], [0, top], [to - 0.03, beyond], paint);
    add([half - 0.022, half], [0, top], [to - 0.03, beyond], paint);
    add([-half, half], [top - 0.022, top], [to - 0.03, beyond], paint);
    add([-half - 0.13, -half], [0, top + 0.13], [to - 0.026, to], paint);
    add([half, half + 0.13], [0, top + 0.13], [to - 0.026, to], paint);
    add([-half, half], [top, top + 0.13], [to - 0.026, to], paint);
    add([-half - 0.16, half + 0.16], [top + 0.13, top + 0.165], [to - 0.06, to], paint);
    // the door itself stands open into the next room
    room += 1;
    add([half - 0.022, half + 0.02], [0.008, top - 0.026], [beyond, beyond + 1.13], door);
    add([half - 0.075, half - 0.022], [1.02, 1.05], [beyond + 1.03, beyond + 1.06], metal, 150);
    room -= 1;
  }

  function table(x: readonly [number, number], z: readonly [number, number], tint = 128): void {
    const leg = 0.045;
    add(x, [0.72, 0.748], z, wood, tint);
    add([x[0] + 0.03, x[1] - 0.03], [0.63, 0.72], [z[0] + 0.03, z[0] + 0.05], wood, tint);
    add([x[0] + 0.03, x[0] + 0.05], [0.63, 0.72], [z[0] + 0.05, z[1] - 0.05], wood, tint);
    for (const a of [x[0] + 0.03, x[1] - 0.03 - leg]) {
      for (const b of [z[0] + 0.03, z[1] - 0.03 - leg]) {
        add([a, a + leg], [0, 0.72], [b, b + leg], wood, tint);
      }
    }
  }

  // side is where its back is: 'near' the reader, or on the left or the right
  function chair(x: number, z: number, side: 'near' | 'left' | 'right', tint = 110): void {
    const half = 0.21;
    const leg = 0.032;
    const [x0, x1, z0, z1] = [x - half, x + half, z - half, z + half];
    add([x0, x1], [0.435, 0.465], [z0, z1], wood, tint);
    const posts: [number, number, boolean][] = [
      [x0, z0, side !== 'right'],
      [x1 - leg, z0, side !== 'left'],
      [x0, z1 - leg, side === 'left'],
      [x1 - leg, z1 - leg, side === 'right'],
    ];
    for (const [a, b, back] of posts) {
      add([a, a + leg], [0, 0.435], [b, b + leg], wood, tint);
      if (back) {
        add([a, a + leg], [0.465, 0.93], [b, b + leg], wood, tint);
      }
    }
    for (const y of [0.62, 0.74, 0.86]) {
      if (side === 'near') {
        add([x0 + leg, x1 - leg], [y, y + 0.05], [z0 + 0.008, z0 + 0.024], wood, tint);
      } else {
        const a = side === 'left' ? x0 + 0.008 : x1 - 0.024;
        add([a, a + 0.016], [y, y + 0.05], [z0 + leg, z1 - leg], wood, tint);
      }
    }
  }

  ROOMS.forEach((_, index) => {
    room = index;
    shell();
  });

  // a desk with a laptop, shut
  room = 1;
  let back = ROOMS[1].to - 0.05;
  table([0.9, 1.9], [back - 0.58, back]);
  add([1.3, 1.64], [0.748, 0.766], [back - 0.42, back - 0.18], metal, 90);
  add([1.69, 1.86], [0.748, 0.79], [back - 0.36, back - 0.12], paper);
  add([1.685, 1.855], [0.79, 0.806], [back - 0.35, back - 0.12], folder, 90);
  add([1.03, 1.17], [0.748, 0.764], [back - 0.34, back - 0.2], metal, 110);
  add([1.094, 1.106], [0.764, 1.1], [back - 0.276, back - 0.264], metal, 110);
  chair(1.36, back - 0.74, 'near');

  // tasks on a board, and files on shelves under it
  room = 2;
  back = ROOMS[2].to;
  const shelf = [0.9, 1.88] as const;
  add([shelf[0], shelf[0] + 0.025], [0, 1.22], [back - 0.34, back - 0.02], wood, 140);
  add([shelf[1] - 0.025, shelf[1]], [0, 1.22], [back - 0.34, back - 0.02], wood, 140);
  add([shelf[0], shelf[1]], [0, 1.22], [back - 0.04, back - 0.022], wood, 120);
  for (const y of [0.06, 0.45, 0.84, 1.2]) {
    add([shelf[0], shelf[1]], [y, y + 0.024], [back - 0.34, back - 0.02], wood, 140);
  }
  for (const y of [0.084, 0.474, 0.864]) {
    let x = shelf[0] + 0.035;
    while (x < shelf[1] - 0.1) {
      const thick = 0.034 + some() * 0.032;
      if (some() > 0.12) {
        const tall = 0.27 + some() * 0.04;
        add([x, x + thick], [y, y + tall], [back - 0.31 + some() * 0.02, back - 0.06], folder, Math.floor(some() * 255));
      }
      x += thick + 0.003;
    }
  }
  add([0.96, 1.84], [1.42, 2.12], [back - 0.022, back], cork);
  add([0.94, 1.86], [1.4, 1.42], [back - 0.034, back], wood);
  add([0.94, 1.86], [2.12, 2.14], [back - 0.034, back], wood);
  add([0.94, 0.96], [1.42, 2.12], [back - 0.034, back], wood);
  add([1.84, 1.86], [1.42, 2.12], [back - 0.034, back], wood);
  [
    [1.07, 1.9], [1.27, 1.88], [1.49, 1.91], [1.7, 1.87],
    [1.09, 1.68], [1.31, 1.66], [1.5, 1.69],
    [1.08, 1.47], [1.3, 1.46],
  ].forEach(([x, y], index) => {
    add([x - 0.06, x + 0.09], [y, y + (index % 3 === 1 ? 0.19 : 0.16)], [back - 0.026, back - 0.022], paper, 100 + index * 14);
  });

  // the arm of the lamp over the board
  add([1.394, 1.406], [2.5, 2.512], [back - 0.3, back], metal, 110);
  add([1.36, 1.44], [2.46, 2.55], [back - 0.02, back], metal, 110);

  // a table for two, under the lamp
  room = 3;
  back = ROOMS[3].to - 0.53;
  table([1.0, 1.64], [back - 0.66, back], 150);
  chair(0.9, back - 0.33, 'left', 120);
  chair(1.72, back - 0.33, 'right', 120);
  add([1.2, 1.4], [0.748, 0.75], [back - 0.48, back - 0.2], paper);
  add([1.317, 1.323], [1.9, high], [back - 0.333, back - 0.327], metal, 60);

  // the statement, for whoever gets still pictures. otherwise the real one hangs here
  add([-SHEET.wide / 2, SHEET.wide / 2], [EYE - 0.53, EYE + 0.53], [ROOMS[3].to - 0.004, ROOMS[3].to], statement);
  return boxes;
}

// so that a test can tell when somebody moved a wall and forgot to bake
export function fingerprint(): string {
  return createHash('sha256').update(JSON.stringify([build(), SUN, LAMPS, DOOR, WINDOW, ROOMS])).digest('hex').slice(0, 16);
}
