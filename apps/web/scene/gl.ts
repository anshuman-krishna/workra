export function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const made = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
    const [vertexLog, fragmentLog] = (gl.getAttachedShaders(made) ?? []).map((shader) => gl.getShaderInfoLog(shader));
    throw new Error(`the scene doesn't compile: ${vertexLog || fragmentLog || gl.getProgramInfoLog(made)}`);
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(made),
    at: (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
      return places.get(name)!;
    },
    destroy: () => gl.deleteProgram(made),
  };
}

export type Program = ReturnType<typeof program>;

// how long one small picture takes, in milliseconds, the quickest of a few. some browsers draw
// without a graphics chip and don't say so, and nobody wants to walk through that
export const SMALL = 640 * 400;
export function timeOf(gl: WebGL2RenderingContext, draw: () => void): number {
  const { canvas } = gl;
  [canvas.width, canvas.height] = [640, 400];
  const dot = new Uint8Array(4);
  let best = Infinity;
  for (let turn = 0; turn < 5; turn += 1) {
    const began = performance.now();
    draw();
    // asking for a dot waits until the picture is finished
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
    // the first one also gets the shaders ready
    if (turn === 0) continue;
    best = Math.min(best, performance.now() - began);
    if (best > 100) break;
  }
  return best;
}
