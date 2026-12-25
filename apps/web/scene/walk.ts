import { DOOR, EYE, HOUSE, ROOMS, SHEET } from './plan';

// where the reader stands, and how the rooms land on the screen from there. they always look
// straight ahead, so a thing on a wall only ever moves and grows, and the statement on the last
// one can be the real element.

export interface Screen {
  width: number;
  height: number;
  // words on the wall beside the door, or above it on a narrow screen
  beside: boolean;
  // where the words of the first stop end, in css pixels
  wordsEnd: number;
  // the statement as the page would lay it out by itself
  sheet: { width: number; height: number };
}

export interface View {
  eye: readonly [number, number, number];
  // metres seen from top to bottom at a distance of one metre
  spread: number;
  // the point everything runs to, 0 to 1 from the left and from the top
  goal: readonly [number, number];
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

// how far from the wall with the next door
const BACK = 4.2;
export const LAST = ROOMS.length;

// how much of a stop's words there is, 0 to 1. they are gone before the walk through the door, so
// they are never in front of anything but a bare wall
export const wordsAt = (stop: number, story: number) => clamp((0.34 - Math.abs(story - stop)) / 0.13, 0, 1);
const anyWords = (story: number) => {
  const stop = Math.round(story);
  return stop < LAST ? wordsAt(stop, story) : 0;
};

// slow at both ends, but never quite standing: whoever scrolls should see something happen
const ease = (t: number) => 0.25 * t + 0.75 * t * t * t * (t * (6 * t - 15) + 10);

// where the picture starts on a screen that has the words above it, 0 to 1. on the way from one
// room to the next there are none, and it has the whole screen
export const startOf = ({ height, wordsEnd }: Screen) => clamp((wordsEnd + 14) / height, 0.3, 0.75);
export const topAt = (story: number, screen: Screen) => (screen.beside ? -1 : mix(-0.16, startOf(screen), anyWords(story)));

export function spreadOf(screen: Screen): number {
  const { width, height, beside } = screen;
  // beside the words, the corner of the room is just left of them. under them there has to be space
  // for the name over the door and for a look through it
  const wall = beside ? clamp((-HOUSE.left * height) / (width * 0.57), 2.9, 4.4) : clamp(2.27 / (1 - startOf(screen)), 4, 7);
  return wall / BACK;
}

function goalOf(screen: Screen): readonly [number, number] {
  if (screen.beside) return [0.635, 0.5];
  const wall = spreadOf(screen) * BACK;
  // the door goes to the left, as far as it takes to have the things on its right in the picture
  const across = clamp(1 - 1.76 / ((wall * screen.width) / screen.height), 0.3, 0.5);
  // the name over the door comes nearer while the words are still there, so it starts lower down
  return [across, startOf(screen) + (DOOR.high + 0.66 - EYE) / wall];
}

const wideOf = ({ sheet }: Screen) => Math.min(SHEET.wide, (SHEET.tall * sheet.width) / sheet.height);

// how much of the statement doesn't fit, and is read by going on
export const beyond = ({ height, sheet }: Screen) => Math.max(0, sheet.height + 2 * marginOf(height) - height);
const marginOf = (height: number) => clamp(height * 0.09, 40, 90);
const topOf = ({ height, sheet }: Screen) => Math.max(marginOf(height), (height - sheet.height) / 2);

// 0 to 3 are the four walls with something beside them, 4 is right in front of the statement,
// and past is how many pixels somebody has read on from there
export function viewAt(story: number, past: number, screen: Screen): View {
  const spread = spreadOf(screen);
  const at = clamp(story, 0, LAST);
  const from = Math.min(LAST - 1, Math.floor(at));
  const t = ease(at - from);
  const stand = (room: number) => ROOMS[room].to - BACK;
  if (from < LAST - 1) {
    return { eye: [0, EYE, mix(stand(from), stand(from + 1), t)], spread, goal: goalOf(screen) };
  }
  // the statement has the size it has on the page when a metre is this many pixels
  const near = (screen.height * wideOf(screen)) / screen.sheet.width / spread;
  const far = SHEET.z - stand(from);
  const distance = far * (near / far) ** t;
  const [x, y] = goalOf(screen);
  const middle = (topOf(screen) + screen.sheet.height / 2 - past) / screen.height;
  return { eye: [0, EYE, SHEET.z - distance], spread, goal: [mix(x, 0.5, t), mix(y, middle, t)] };
}

// the statement on the wall, as seen from there
export function sheetFrom({ eye, spread, goal }: View, screen: Screen): Rect {
  const { width, height, sheet } = screen;
  const metre = height / (spread * (SHEET.z - eye[2]));
  const wide = wideOf(screen) * metre;
  const tall = (wide * sheet.height) / sheet.width;
  return { left: goal[0] * width - eye[0] * metre - wide / 2, top: goal[1] * height + (eye[1] - EYE) * metre - tall / 2, width: wide, height: tall };
}
