import type { CharacterAnchor, Pose } from './config.ts';

export function clampPosition(value: number) {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

export function focalPoint(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, anchor: CharacterAnchor) {
  return { x: rect.left + rect.width * anchor.x, y: rect.top + rect.height * anchor.y };
}

export function normalizePointer(x: number, left: number, center: number, right: number) {
  if (![x, left, center, right].every(Number.isFinite) || center <= left || center >= right) return 0;
  return clampPosition((x - center) / (x < center ? center - left : right - center));
}

export function applyResponse(position: number, deadZone: number, sensitivity: number) {
  const x = clampPosition(position);
  const range = Math.min(0.95, Math.max(0, Number.isFinite(deadZone) ? deadZone : 0));
  return clampPosition(Math.sign(x) * Math.max(0, Math.abs(x) - range) / (1 - range) * sensitivity);
}

export function smooth(current: number, target: number, seconds: number, speed: number) {
  return current + (target - current) * (1 - Math.exp(-speed * Math.min(0.05, Math.max(0, seconds))));
}

export function nearestPose(poses: readonly Pose[], direction: number) {
  const x = clampPosition(direction);
  return poses.reduce<Pose | undefined>((best, pose) =>
    !best || Math.abs(pose.direction - x) < Math.abs(best.direction - x) ? pose : best, undefined);
}

export function timeAt(poses: readonly Pose[], direction: number) {
  const x = clampPosition(direction);
  const index = poses.findIndex((pose, i) => i > 0 &&
    x >= Math.min(pose.direction, poses[i - 1].direction) &&
    x <= Math.max(pose.direction, poses[i - 1].direction));
  if (index < 1) return nearestPose(poses, x)?.sourceTime;
  const a = poses[index - 1];
  const b = poses[index];
  return a.sourceTime + (b.sourceTime - a.sourceTime) * (x - a.direction) / (b.direction - a.direction);
}
