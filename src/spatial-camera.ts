export type Vec3 = readonly [number, number, number];
export type Point = readonly [number, number];
export type Bounds = { center: Vec3; radius: number };
export type Size = { width: number; height: number };
export type Pose = { yaw: number; pitch: number };
export type Camera = {
  bounds: Bounds;
  target: Vec3;
  yaw: number;
  pitch: number;
  distance: number;
};

const slope = Math.tan(Math.PI / 8);
const pitchLimit = Math.PI / 2 - 0.02;
const limit = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v: Vec3) => Math.hypot(...v);
const aspect = (size: Size) => size.width / size.height;

export const defaultPose: Pose = { yaw: 0.28, pitch: 0.2 };

export function fitCamera(bounds: Bounds, size: Size, pose: Pose = defaultPose): Camera {
  if (!bounds.center.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e5)
    || !Number.isFinite(bounds.radius) || bounds.radius < 0 || bounds.radius > 1e5
    || !Number.isFinite(pose.yaw) || !Number.isFinite(pose.pitch)) {
    throw new RangeError("Invalid spatial scene bounds");
  }
  const radius = Math.max(bounds.radius, 0.01);
  const halfAngle = Math.atan(slope * Math.min(1, aspect(size)));
  return {
    bounds: { center: [...bounds.center], radius },
    target: [...bounds.center],
    yaw: pose.yaw,
    pitch: limit(pose.pitch, -pitchLimit, pitchLimit),
    distance: Math.min(radius * 256, radius * 1.15 / Math.sin(halfAngle)),
  };
}

/** Frames a focus sphere inside the camera's existing scene bounds and limits. */
export function frameCamera(camera: Camera, focus: Bounds, size: Size, pose: Pose = defaultPose): Camera {
  const fitted = fitCamera(focus, size, pose);
  const { radius, center } = camera.bounds;
  const offset = sub(fitted.target, center);
  const length = norm(offset);
  const bound = 16 * radius;
  return {
    ...camera,
    yaw: fitted.yaw,
    pitch: fitted.pitch,
    target: length > bound ? add(center, scale(offset, bound / length)) : fitted.target,
    distance: limit(fitted.distance, radius * 0.1, radius * 256),
  };
}

function frame(camera: Camera) {
  const { yaw, pitch, target, distance, bounds } = camera;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const right: Vec3 = [cy, 0, -sy];
  const up: Vec3 = [-sy * sp, cp, -cy * sp];
  const back: Vec3 = [sy * cp, sp, cy * cp];
  const eye = add(target, scale(back, distance));
  const centerDepth = dot(sub(eye, bounds.center), back);
  const near = Math.max(bounds.radius * 0.005, centerDepth - bounds.radius * 1.1);
  const far = Math.max(near + bounds.radius, centerDepth + bounds.radius * 1.1);
  return { right, up, back, eye, near, far };
}

export function viewProjection(camera: Camera, size: Size): Float32Array {
  const { right, up, back, eye, near, far } = frame(camera);
  const x = scale(right, 1 / (slope * aspect(size)));
  const y = scale(up, 1 / slope);
  const w = scale(back, -1);
  const z = scale(w, (far + near) / (far - near));
  return new Float32Array([
    x[0], y[0], z[0], w[0],
    x[1], y[1], z[1], w[1],
    x[2], y[2], z[2], w[2],
    -dot(x, eye), -dot(y, eye), -dot(z, eye) - 2 * far * near / (far - near), -dot(w, eye),
  ]);
}

export function project(camera: Camera, size: Size, world: Vec3): Point | undefined {
  const { right, up, back, eye, near, far } = frame(camera);
  const relative = sub(world, eye);
  const depth = -dot(relative, back);
  if (!Number.isFinite(depth) || depth < near || depth > far) return;
  return [
    (1 + dot(relative, right) / (depth * slope * aspect(size))) * size.width / 2,
    (1 - dot(relative, up) / (depth * slope)) * size.height / 2,
  ];
}

export function pointOnPlane(camera: Camera, size: Size, pixel: Point, plane: Vec3): Vec3 | undefined {
  const { eye, right, up, back } = frame(camera);
  const depth = dot(sub(eye, plane), back);
  if (!Number.isFinite(depth) || depth <= 0 || !pixel.every(Number.isFinite)) return;
  const horizontal = (2 * pixel[0] / size.width - 1) * slope * aspect(size);
  const vertical = (1 - 2 * pixel[1] / size.height) * slope;
  return add(add(add(eye, scale(back, -depth)), scale(right, depth * horizontal)), scale(up, depth * vertical));
}

export function unprojectDepth(camera: Camera, size: Size, pixel: Point, depth: number) {
  const { eye, back, near, far } = frame(camera);
  const distance = near * far / (far - depth * (far - near));
  return pointOnPlane(camera, size, pixel, sub(eye, scale(back, distance)));
}

export function orbit(camera: Camera, yaw: number, pitch: number): Camera {
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return camera;
  const turn = 2 * Math.PI;
  return {
    ...camera,
    yaw: (camera.yaw + yaw % turn) % turn,
    pitch: limit(camera.pitch + pitch, -pitchLimit, pitchLimit),
  };
}

export function dolly(
  camera: Camera, size: Size, from: Point, to: Point, factor: number, plane = camera.target,
): Camera {
  if (!Number.isFinite(factor) || factor <= 0) return camera;
  const { radius, center } = camera.bounds;
  const { back } = frame(camera);
  const planeDistance = dot(sub(plane, camera.target), back);
  const planeLimit = Math.min(camera.distance, planeDistance + radius * 0.01);
  const distance = limit(camera.distance * factor, Math.max(radius * 0.1, planeLimit), radius * 256);
  const next = { ...camera, distance };
  const start = pointOnPlane(camera, size, from, plane);
  const end = pointOnPlane(next, size, to, plane);
  if (!start || !end) return camera;
  const offset = sub(add(camera.target, sub(start, end)), center);
  const length = norm(offset);
  if (!Number.isFinite(length)) return camera;
  const bound = 16 * radius;
  return { ...next, target: add(center, length > bound ? scale(offset, bound / length) : offset) };
}
