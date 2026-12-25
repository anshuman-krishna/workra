import about from './baked/about.json';
import { program, SMALL, timeOf } from './gl';
import { CLOCK, DOOR, LAMPS, QUAD_BYTES, ROOMS } from './plan';
import { CLOCK_FRAGMENT, NAMES_FRAGMENT, NAMES_VERTEX, ROOMS_FRAGMENT, ROOMS_VERTEX, ROUND_FRAGMENT, ROUND_VERTEX } from './shaders';
import { LAST, topAt, viewAt, type Screen, type View } from './walk';

export interface Rooms {
  // one picture per stop, and nothing in between
  readonly still: boolean;
  // see viewAt
  go(story: number, past: number): void;
  fit(screen: Screen): void;
  destroy(): void;
}

const DAY = {
  sky: [10.9, 11.4, 11.2],
  sun: [12.6, 11.1, 8.9],
  beam: [1.05, 0.84, 0.47],
  lamp: [0, 0, 0],
};
const NIGHT = {
  sky: [0.052, 0.078, 0.11],
  sun: [0.06, 0.09, 0.13],
  beam: [0.030, 0.050, 0.078],
  lamp: [0.62, 0.40, 0.165],
};

// what the walls are painted with. light falls on it, so it isn't a colour of the page
const WALLS = [0.8, 0.835, 0.795] as const;

const read = (style: CSSStyleDeclaration, name: string, probe: CanvasRenderingContext2D): [number, number, number] => {
  // the stylesheet decides about colours. a canvas knows how to read whatever it says
  probe.fillStyle = style.getPropertyValue(name);
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
};

export async function createRooms(
  canvas: HTMLCanvasElement,
  names: readonly string[],
  { calm, moved, tired }: {
    // somebody asked for less motion
    calm: boolean;
    moved: (view: View, story: number) => void;
    // the device can't keep up, from here on the pictures are still
    tired: () => void;
  },
): Promise<Rooms | null> {
  const wish: WebGLContextAttributes = { antialias: true, alpha: false, powerPreference: 'low-power' };
  // without a graphics chip a browser draws by itself, which takes far too long to walk through
  const quick = canvas.getContext('webgl2', { ...wish, failIfMajorPerformanceCaveat: true });
  const context = quick ?? canvas.getContext('webgl2', wish);
  if (!context) return null;
  const gl = context;
  let still = calm;
  const load = async (url: URL) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url.pathname}: ${response.status}`);
    return response;
  };
  const [quads, picture] = await Promise.all([
    load(new URL('./baked/quads.bin', import.meta.url)).then((response) => response.arrayBuffer()),
    load(new URL('./baked/light.webp', import.meta.url)).then((response) => response.blob()).then((blob) => createImageBitmap(blob)),
    document.fonts.load('600 80px "Besley Variable"', names.join('')),
  ]);

  const buffers: WebGLBuffer[] = [];
  const buffer = (data: AllowSharedBufferSource) => {
    const made = gl.createBuffer();
    buffers.push(made);
    gl.bindBuffer(gl.ARRAY_BUFFER, made);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  };

  // ---- the rooms
  const rooms = program(gl, ROOMS_VERTEX, ROOMS_FRAGMENT);
  const house = gl.createVertexArray();
  gl.bindVertexArray(house);
  buffer(quads);
  const parts = [[3, gl.SHORT, 0], [2, gl.UNSIGNED_BYTE, 6], [4, gl.UNSIGNED_SHORT, 8], [4, gl.UNSIGNED_BYTE, 16]] as const;
  parts.forEach(([size, type, at], index) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribIPointer(index, size, type, QUAD_BYTES, at);
    gl.vertexAttribDivisor(index, 1);
  });
  const light = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, light);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);

  // ---- the names over the doors
  const lettering = program(gl, NAMES_VERTEX, NAMES_FRAGMENT);
  const row = 128;
  const board = new OffscreenCanvas(1024, row * names.length);
  const pen = board.getContext('2d')!;
  pen.font = '600 84px "Besley Variable", Georgia, serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'alphabetic';
  names.forEach((name, index) => pen.fillText(name, 512, row * index + 88, 1000));
  const written = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, written);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, board);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const flat = gl.createVertexArray();
  gl.bindVertexArray(flat);
  const plate: number[] = [];
  const corners = [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]] as const;
  names.forEach((_, index) => {
    for (const [u, v] of corners) {
      plate.push((u - 0.5) * 1.92, DOOR.high + 0.255 + v * 0.24, ROOMS[index].to - 0.004, u, (index + 1 - v) / names.length);
    }
  });
  // and a square for the clock
  const reach = CLOCK.radius * 1.5;
  const [cx, cy, cz] = CLOCK.at;
  for (const [u, v] of corners) {
    const [x, y] = [cx + (u * 2 - 1) * reach, cy + (v * 2 - 1) * reach];
    plate.push(x, y, cz - 0.05, x, y);
  }
  buffer(new Float32Array(plate));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  const clock = program(gl, NAMES_VERTEX, CLOCK_FRAGMENT);

  // ---- what is round: two shades
  const round = program(gl, ROUND_VERTEX, ROUND_FRAGMENT);
  const mesh: number[] = [];
  const cone = ([x, y, z]: readonly [number, number, number], low: number, high: number, from: number, to: number) => {
    const sides = 40;
    const slant = Math.atan2(low - high, to - from);
    const corner = (side: number, top: number) => {
      const angle = (side / sides) * 2 * Math.PI;
      const r = top ? high : low;
      mesh.push(x + Math.cos(angle) * r, y + (top ? to : from), z + Math.sin(angle) * r, Math.cos(angle) * Math.cos(slant), Math.sin(slant), Math.sin(angle) * Math.cos(slant), top);
    };
    for (let side = 0; side < sides; side += 1) {
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]] as const) corner(side + a, b);
    }
  };
  for (const { at, shade } of LAMPS) cone(at, ...shade);
  const turned = gl.createVertexArray();
  gl.bindVertexArray(turned);
  buffer(new Float32Array(mesh));
  ([[3, 0], [3, 12], [1, 24]] as const).forEach(([size, at], index) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, 28, at);
  });

  // ---- colours, from the stylesheet
  const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })! as unknown as CanvasRenderingContext2D;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const isNight = () => {
    const chosen = document.documentElement.dataset.theme;
    return chosen ? chosen === 'dark' : dark.matches;
  };
  let night = isNight() ? 1 : 0;
  const recoloured = () => {
    const style = getComputedStyle(canvas);
    return { ink: read(style, '--ink', probe), mark: read(style, '--mark', probe), paper: read(style, '--paper', probe) };
  };
  let colours = recoloured();

  let screen: Screen = { width: 1, height: 1, beside: true, wordsEnd: 0, sheet: { width: 1, height: 1 } };
  let quality = 1;
  // a still picture may take a moment, but not longer than that
  let most = Infinity;
  let wanted = 0;
  let story = 0;
  let wantedPast = 0;
  let past = 0;
  let lean = [0, 0];
  let leaning = [0, 0];
  let frame = 0;
  let last = 0;
  let late = 0;
  let early = 0;
  let raises = 0;
  let tick = 0;
  const opened = Date.now();

  function draw(): void {
    const view = viewAt(story, past, screen);
    const eye = [view.eye[0] + lean[0], view.eye[1] + lean[1], view.eye[2]] as const;
    const from = { ...view, eye };
    moved(from, story);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const across = 2 / from.spread;
    const lens = [(across * screen.height) / screen.width, across, from.goal[0] * 2 - 1, 1 - from.goal[1] * 2] as const;
    const part = (day: readonly number[], dusk: readonly number[]) => day.map((value, index) => value + (dusk[index] - value) * night) as [number, number, number];
    const stand = (one: ReturnType<typeof program>) => {
      one.use();
      gl.uniform3f(one.at('uEye'), ...from.eye);
      gl.uniform4f(one.at('uLens'), ...lens);
      gl.uniform1f(one.at('uNight'), night);
      gl.uniform3f(one.at('uMark'), ...colours.mark);
      // the wall in front of the statement turns into the page it goes on as
      gl.uniform3f(one.at('uPage'), ...colours.paper);
      const top = 1 - topAt(story, screen);
      gl.uniform4f(one.at('uEdge'), Math.min(1, Math.max(0, (story - LAST + 0.5) * 2)), canvas.height, top - 0.04, top + 0.14);
    };

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    stand(rooms);
    gl.uniform1i(rooms.at('uLight'), 0);
    gl.uniform1i(rooms.at('uStill'), still ? 1 : 0);
    gl.uniform2f(rooms.at('uLightSize'), about.wide, about.tall * 3);
    gl.uniform3fv(rooms.at('uMost'), about.most);
    gl.uniform3f(rooms.at('uPaper'), ...WALLS);
    gl.uniform3f(rooms.at('uSky'), ...part(DAY.sky, NIGHT.sky));
    gl.uniform3f(rooms.at('uSun'), ...part(DAY.sun, NIGHT.sun));
    gl.uniform3f(rooms.at('uBeam'), ...part(DAY.beam, NIGHT.beam));
    gl.uniform3f(rooms.at('uLamp'), ...part(DAY.lamp, NIGHT.lamp));
    gl.uniform3fv(rooms.at('uWindows'), ROOMS.flatMap(({ windows }) => [windows[0], windows[1], windows[2] ?? 999]));
    gl.bindVertexArray(house);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, about.quads);

    stand(round);
    gl.bindVertexArray(turned);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 7);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(flat);
    stand(lettering);
    gl.uniform1i(lettering.at('uNames'), 1);
    gl.uniform3f(lettering.at('uInk'), ...colours.ink);
    gl.drawArrays(gl.TRIANGLES, 0, names.length * 6);
    if (from.eye[2] < cz - 0.1) {
      stand(clock);
      const now = new Date();
      const seconds = now.getSeconds();
      const minutes = now.getMinutes() + seconds / 60;
      const turn = (Math.PI * 2) / 60;
      const began = new Date(opened);
      gl.uniform4f(clock.at('uTime'), minutes * turn, ((now.getHours() % 12) + minutes / 60) * 5 * turn, seconds * turn, (began.getMinutes() + began.getSeconds() / 60) * turn);
      gl.drawArrays(gl.TRIANGLES, names.length * 6, 6);
    }
  }

  // draws while something moves, and once a second while the clock is in sight
  function step(now: number): void {
    frame = 0;
    const took = last === 0 ? 16 : now - last;
    last = now;
    // a phone that saves its battery draws thirty times a second, and that isn't late
    late = took > 42 ? late + (took > 100 ? 3 : 1) : Math.max(0, late - 0.5);
    early = took < 22 ? early + 1 : 0;
    // fewer dots first. if that doesn't help for a while either, the pictures stop moving
    if (late > (quality < 0.5 ? 45 : 8)) {
      if (quality < 0.5) return rest();
      late = 0;
      quality *= 0.75;
      size();
    } else if (quality < 1 && early > 120 && raises < 4) {
      // it may have been busy with something else
      early = 0;
      raises += 1;
      quality = Math.min(1, quality / 0.75);
      size();
    }
    const seconds = Math.min(0.05, took / 1000);
    const near = (value: number, goal: number, speed: number) => (Math.abs(goal - value) < 1e-4 ? goal : value + (goal - value) * (1 - Math.exp(-seconds * speed)));
    story = near(story, wanted, 11);
    past = Math.abs(wantedPast - past) < 0.3 ? wantedPast : near(past, wantedPast, 18);
    lean = lean.map((value, index) => near(value, leaning[index], 4));
    const goal = isNight() ? 1 : 0;
    night = Math.abs(goal - night) < 0.004 ? goal : near(night, goal, 3.5);
    draw();
    if (story !== wanted || past !== wantedPast || night !== goal || lean.some((value, index) => value !== leaning[index])) wake();
    else last = 0;
  }
  function wake(): void {
    if (frame === 0) frame = requestAnimationFrame(step);
  }
  function rest(): void {
    still = true;
    quality = 0.75;
    walk.abort();
    clearInterval(tick);
    [lean, leaning] = [[0, 0], [0, 0]];
    [story, past, night] = [Math.min(LAST - 1, Math.round(wanted)), 0, isNight() ? 1 : 0];
    tired();
    size();
    draw();
  }
  function size(): void {
    const full = Math.min(2, devicePixelRatio || 1) * quality;
    const ratio = Math.min(full, Math.sqrt(most / (screen.width * screen.height)));
    const [width, height] = [Math.round(screen.width * ratio), Math.round(screen.height * ratio)];
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }
  const took = timeOf(gl, draw);
  if (!quick || took > 12) {
    still = true;
    most = (SMALL * 300) / took;
  }
  const ends = new AbortController();
  // what ends as soon as the pictures are still
  const walk = new AbortController();
  dark.addEventListener('change', () => {
    colours = recoloured();
    if (still) {
      night = isNight() ? 1 : 0;
      draw();
    } else wake();
  }, { signal: ends.signal });
  if (!still) {
    addEventListener('pointermove', ({ pointerType, clientX, clientY }) => {
      if (pointerType !== 'mouse') return;
      leaning = [(clientX / innerWidth - 0.5) * 0.16, (0.5 - clientY / innerHeight) * 0.08];
      wake();
    }, { passive: true, signal: walk.signal });
    tick = window.setInterval(() => {
      if (!document.hidden && story < 1.6) wake();
    }, 1000);
  }

  return {
    get still() {
      return still;
    },
    go(to, on) {
      wanted = to;
      wantedPast = on;
      if (still) {
        const stop = Math.min(LAST - 1, Math.round(to));
        if (stop !== story) {
          story = stop;
          draw();
        }
      } else wake();
    },
    fit(to) {
      screen = to;
      size();
      draw();
    },
    destroy() {
      ends.abort();
      walk.abort();
      clearInterval(tick);
      cancelAnimationFrame(frame);
      // the canvas may get rooms again, so its context stays and only what is in it goes
      for (const one of [rooms, lettering, clock, round]) one.destroy();
      for (const one of [light, written]) gl.deleteTexture(one);
      for (const one of buffers) gl.deleteBuffer(one);
      for (const one of [house, flat, turned]) gl.deleteVertexArray(one);
    },
  };
}
