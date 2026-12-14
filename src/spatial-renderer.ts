import { unprojectDepth, viewProjection, type Bounds, type Camera, type Point, type Size, type Vec3 } from "./spatial-camera.js";

export type Mesh = {
  id: string | null;
  positions: readonly Vec3[];
  indices: readonly number[];
  color: Vec3;
};

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 color;
layout(location=2) in vec3 id;
uniform mat4 matrix;
flat out vec3 markColor;
flat out vec3 markId;
void main() {
  gl_Position = matrix * vec4(position, 1.);
  markColor = color;
  markId = id;
}`;

const fragment = `#version 300 es
precision highp float;
precision highp int;
flat in vec3 markColor;
flat in vec3 markId;
uniform bool picking;
layout(location=0) out vec4 paint;
layout(location=1) out vec4 depthCode;
void main() {
  paint = vec4(picking ? markId : markColor, 1.);
  uint d = uint(gl_FragCoord.z * 16777215.);
  depthCode = picking ? vec4(vec3(d & 255u, (d >> 8u) & 255u, d >> 16u) / 255., 1.) : vec4(0.);
}`;

export function prepareMeshes(meshes: readonly Mesh[], { center, radius }: Bounds) {
  let count = 0;
  const ids = [...new Set(meshes.flatMap(({ id }) => id === null ? [] : [id]))].sort();
  const codes = new Map(ids.map((id, i) => [id, i + 1]));
  for (const { id, indices, positions, color } of meshes) {
    count += indices.length;
    if (count > 300_000 || indices.length % 3 || !color.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
      || !positions.every((p) => p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e5)
        && Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]) <= radius * (1 + 1e-8))
      || !indices.every((i) => Number.isInteger(i) && i >= 0 && i < positions.length)) {
      throw new RangeError(`Invalid spatial mesh or vertex budget exceeded: ${id ?? "(decoration)"}`);
    }
  }
  const code = (id: string | null) => id === null ? ids.length + 1 : codes.get(id)!;
  const data = new Float32Array(count * 9);
  let offset = 0;
  // With LESS depth testing, draw exact ties by stable ID, then decoration.
  for (const { id, indices, positions, color } of [...meshes].sort((a, b) => code(a.id) - code(b.id))) {
    const n = id === null ? 0 : codes.get(id)!;
    for (const i of indices) {
      data.set(positions[i]!, offset);
      data.set(color, offset + 3);
      data.set([(n & 255) / 255, ((n >> 8) & 255) / 255, (n >> 16) / 255], offset + 6);
      offset += 9;
    }
  }
  return { data, ids };
}

export function createSpatialRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!context) throw new Error("WebGL2 is unavailable");
  const gl = context;
  function allocated<T>(handle: T | null): T {
    if (handle === null) throw new Error("WebGL2 resource allocation failed");
    return handle;
  }
  const cleanup: (() => void)[] = [];
  const own = <T>(handle: T | null, free: (handle: T) => void): T => {
    const value = allocated(handle);
    cleanup.push(() => free.call(gl, value));
    return value;
  };
  const dispose = () => {
    if (!gl.isContextLost()) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.useProgram(null);
      for (const free of cleanup.reverse()) free();
    }
    cleanup.length = 0;
  };
  const check = () => {
    if (gl.isContextLost()) throw new Error("WebGL2 context lost; use the list until retry is available");
    if (gl.getError() !== gl.NO_ERROR) throw new Error("WebGL2 drawing or allocation failed");
  };
  try {
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const;
    const program = own(gl.createProgram(), gl.deleteProgram);
    for (const [type, source] of shaders) {
      const shader = own(gl.createShader(type), gl.deleteShader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`WebGL2 shader failed: ${gl.getShaderInfoLog(shader)}`);
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`WebGL2 program failed: ${gl.getProgramInfoLog(program)}`);
    }
    const matrix = allocated(gl.getUniformLocation(program, "matrix"));
    const picking = allocated(gl.getUniformLocation(program, "picking"));
    const framebuffer = own(gl.createFramebuffer(), gl.deleteFramebuffer);
    const color = own(gl.createRenderbuffer(), gl.deleteRenderbuffer);
    const depthCode = own(gl.createRenderbuffer(), gl.deleteRenderbuffer);
    const depth = own(gl.createRenderbuffer(), gl.deleteRenderbuffer);
    const vao = own(gl.createVertexArray(), gl.deleteVertexArray);
    let buffer: WebGLBuffer | null = null;
    let count = 0;
    let ids: readonly string[] = [];
    let width = 0, height = 0;
    const hardwareLimit = Math.min(2048, Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)));
    const bytes = new Uint8Array(4);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.DITHER);
    gl.clearColor(0, 0, 0, 0);
    gl.useProgram(program);
    cleanup.push(() => gl.deleteBuffer(buffer));

    function render(camera: Camera, size: Size, pick: boolean, background: Vec3 = [0.07, 0.09, 0.13]) {
      const ratio = Math.min(canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1, 2,
        hardwareLimit / Math.max(size.width, size.height));
      const w = Math.max(1, Math.round(size.width * ratio));
      const h = Math.max(1, Math.round(size.height * ratio));
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (w !== width || h !== height) {
        canvas.width = w;
        canvas.height = h;
        for (const [handle, format, attachment] of [
          [color, gl.RGBA8, gl.COLOR_ATTACHMENT0],
          [depthCode, gl.RGBA8, gl.COLOR_ATTACHMENT1],
          [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
        ] as const) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, handle);
          gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, handle);
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("WebGL2 spatial framebuffer is incomplete");
        }
        width = w;
        height = h;
      }
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, w, h);
      gl.clearColor(pick ? 0 : background[0], pick ? 0 : background[1], pick ? 0 : background[2], 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(matrix, false, viewProjection(camera, size));
      gl.uniform1i(picking, Number(pick));
      if (buffer && count) {
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        for (let i = 0; i < 3; i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
        }
        gl.drawArrays(gl.TRIANGLES, 0, count);
        gl.bindVertexArray(null);
      }
    }

    function read(camera: Camera, size: Size, point: Point, depthOnly: boolean) {
      if (point[0] < 0 || point[1] < 0 || point[0] >= size.width || point[1] >= size.height) return;
      render(camera, size, true);
      const x = Math.floor(point[0] * width / size.width);
      const y = height - 1 - Math.floor(point[1] * height / size.height);
      gl.readBuffer(depthOnly ? gl.COLOR_ATTACHMENT1 : gl.COLOR_ATTACHMENT0);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      check();
      if (bytes[3] === 0) return;
      return bytes[0]! + 256 * bytes[1]! + 65536 * bytes[2]!;
    }

    return {
      update(scene: ReturnType<typeof prepareMeshes>) {
        const next = allocated(gl.createBuffer());
        gl.bindBuffer(gl.ARRAY_BUFFER, next);
        gl.bufferData(gl.ARRAY_BUFFER, scene.data, gl.STATIC_DRAW);
        try { check(); } catch (error) {
          if (!gl.isContextLost()) gl.deleteBuffer(next);
          throw error;
        }
        gl.deleteBuffer(buffer);
        buffer = next;
        count = scene.data.length / 9;
        ids = scene.ids;
      },
      draw(camera: Camera, size: Size, background?: Vec3) {
        render(camera, size, false, background);
        gl.readBuffer(gl.COLOR_ATTACHMENT0);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        check();
      },
      pick(camera: Camera, size: Size, point: Point) {
        const code = read(camera, size, point, false);
        return code === undefined ? undefined : ids[code - 1];
      },
      anchor(camera: Camera, size: Size, point: Point) {
        const code = read(camera, size, point, true);
        return code === undefined ? undefined : unprojectDepth(camera, size, point, code / 16777215);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
