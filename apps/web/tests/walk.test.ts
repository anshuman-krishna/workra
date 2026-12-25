import { describe, expect, it } from 'vitest';
import { DOOR, EYE, HOUSE, ROOMS, SHEET } from '../scene/plan';
import { beyond, LAST, sheetFrom, startOf, topAt, viewAt, wordsAt, type Screen, type View } from '../scene/walk';

const screen = (width: number, height: number, sheet: [number, number], wordsEnd = 0): Screen => ({
  width,
  height,
  beside: width > 860 && width / height > 0.9,
  wordsEnd,
  sheet: { width: sheet[0], height: sheet[1] },
});
const SCREENS = {
  laptop: screen(1440, 900, [960, 870]),
  small: screen(1024, 700, [960, 870]),
  wide: screen(2560, 1200, [960, 870]),
  tablet: screen(820, 1180, [780, 900], 460),
  phone: screen(390, 760, [350, 1420], 440),
  short: screen(360, 640, [320, 1500], 470),
};
const STEPS = Array.from({ length: LAST * 20 + 1 }, (_, i) => i / 20);

// where a point of the house is on the screen
const put = ({ eye, spread, goal }: View, { width, height }: Screen, [x, y, z]: readonly [number, number, number]) => {
  const metre = height / (spread * (z - eye[2]));
  return { x: goal[0] * width + (x - eye[0]) * metre, y: goal[1] * height - (y - eye[1]) * metre };
};

describe.each(Object.entries(SCREENS))('the walk through the rooms, %s', (_, screen) => {
  it('ends with the statement exactly as the page would show it', () => {
    const rect = sheetFrom(viewAt(LAST, 0, screen), screen);
    expect(rect.width).toBeCloseTo(screen.sheet.width, 6);
    expect(rect.height).toBeCloseTo(screen.sheet.height, 6);
    expect(rect.left).toBeCloseTo((screen.width - screen.sheet.width) / 2, 6);
    expect(rect.top).toBeGreaterThanOrEqual(24);
  });

  it('then goes on as far as somebody scrolls, down to the end of it', () => {
    const top = (past: number) => sheetFrom(viewAt(LAST, past, screen), screen).top;
    expect(top(0) - top(37)).toBeCloseTo(37, 6);
    const last = top(beyond(screen)) + screen.sheet.height;
    expect(last).toBeLessThanOrEqual(screen.height);
  });

  it('only ever goes forward, and through the doors', () => {
    const eyes = STEPS.map((story) => viewAt(story, 0, screen).eye);
    eyes.forEach(([x, y, z], i) => {
      if (i > 0) expect(z).toBeGreaterThanOrEqual(eyes[i - 1][2]);
      expect(Math.abs(x)).toBeLessThan(DOOR.half - 0.2);
      expect(y).toBe(EYE);
      expect(z).toBeLessThan(SHEET.z);
    });
  });

  it('shows the statement through all the doors that are left', () => {
    for (const story of STEPS) {
      const view = viewAt(story, 0, screen);
      const rect = sheetFrom(view, screen);
      for (const { to } of ROOMS.slice(0, -1)) {
        if (to - view.eye[2] < 0.3) continue;
        const low = put(view, screen, [-DOOR.half, 0, to]);
        const high = put(view, screen, [DOOR.half, DOOR.high, to]);
        expect(rect.left).toBeGreaterThan(low.x);
        expect(rect.left + rect.width).toBeLessThan(high.x);
        expect(rect.top).toBeGreaterThan(high.y);
      }
    }
  });

  it('leaves the words alone for as long as they can be read', () => {
    const wall = (stop: number) => ROOMS[stop].to;
    for (const story of STEPS) {
      const stop = Math.round(story);
      if (stop === LAST || wordsAt(stop, story) < 0.9) continue;
      const view = viewAt(story, 0, screen);
      // on the last wall there is no door, only the statement
      const [left, top] = stop < LAST - 1
        ? [put(view, screen, [-DOOR.half - 0.16, 0, wall(stop)]).x, put(view, screen, [0, DOOR.high + 0.45, wall(stop)]).y]
        : [sheetFrom(view, screen).left, sheetFrom(view, screen).top];
      if (screen.beside) expect(left).toBeGreaterThan(screen.width * 0.47);
      else expect(top).toBeGreaterThan(screen.wordsEnd);
    }
  });

  it('starts with a wall as wide as the words, and a door one can look through', () => {
    const view = viewAt(0, 0, screen);
    if (screen.beside) expect(put(view, screen, [HOUSE.left, 0, ROOMS[0].to]).x).toBeLessThan(screen.width * 0.11);
    else expect(put(view, screen, [0, EYE, ROOMS[0].to]).y).toBeLessThan(screen.height * 0.99);
  });

  it('has the whole screen for the picture on the way through a door', () => {
    if (screen.beside) return;
    expect(topAt(0, screen)).toBeCloseTo(startOf(screen), 6);
    expect(topAt(1.5, screen)).toBeLessThan(0);
    expect(topAt(LAST, screen)).toBeLessThan(0);
  });
});

it('one stop has words at a time, and none has any halfway to the next', () => {
  for (const story of STEPS) {
    const shown = Array.from({ length: LAST }, (_, stop) => wordsAt(stop, story)).filter((much) => much > 0);
    expect(shown.length).toBeLessThanOrEqual(1);
  }
  expect([0, 1, 2, 3].map((stop) => wordsAt(stop, stop))).toEqual([1, 1, 1, 1]);
  expect(wordsAt(1, 1.5)).toBe(0);
});

it('scrolling a little is enough to see something move', () => {
  const eyes = STEPS.map((story) => viewAt(story, 0, SCREENS.laptop).eye[2]);
  eyes.slice(1).forEach((eye, i) => expect(eye - eyes[i]).toBeGreaterThan(0.01));
});

it('a statement nobody can see the end of is told how long it is', () => {
  expect(beyond(SCREENS.laptop)).toBeGreaterThan(0);
  expect(beyond(screen(1440, 1400, [960, 870]))).toBe(0);
});
