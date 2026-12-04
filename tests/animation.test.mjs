import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateManifest } from '../src/animation/config.ts';
import { applyResponse, focalPoint, nearestPose, normalizePointer, smooth, timeAt } from '../src/animation/mapping.ts';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/character/manifest.json', import.meta.url)));
const poses = manifest.frames;

test('maps each side independently around the rendered head', () => {
  const anchor = focalPoint({ left: 350, top: 90, width: 580, height: 720 }, manifest.anchor);
  assert.deepEqual(anchor, { x: 642, y: 220 });
  assert.equal(normalizePointer(642, 0, 642, 1000), 0);
  assert.equal(normalizePointer(321, 0, 642, 1000), -0.5);
  assert.equal(normalizePointer(821, 0, 642, 1000), 0.5);
  assert.equal(normalizePointer(-20, 0, 642, 1000), -1);
  assert.equal(normalizePointer(1020, 0, 642, 1000), 1);
});

test('degenerate bounds and invalid coordinates settle to neutral', () => {
  assert.equal(normalizePointer(NaN, 0, 25, 50), 0);
  assert.equal(normalizePointer(10, 0, 0, 0), 0);
  assert.equal(normalizePointer(10, 23, 51, 50), 0);
  assert.equal(nearestPose(poses, NaN).sourceFrame, 13);
});

test('dead zone is continuous and sensitivity preserves clamping', () => {
  assert.equal(applyResponse(0.02, 0.035, 1), 0);
  assert.equal(Math.abs(applyResponse(-0.035, 0.035, 1)), 0);
  assert.ok(Math.abs(applyResponse(0.25, 0, 2) - 0.5) < Number.EPSILON);
  assert.equal(applyResponse(-0.98, 0.035, 2), -1);
  assert.equal(applyResponse(1, 0.035, 1), 1);
});

test('exponential smoothing is independent of refresh rate and caps long deltas', () => {
  const step = (rate) => Array.from({ length: rate }).reduce(
    (position) => smooth(position, -1, 1 / rate, 13), 1,
  );
  assert.ok(Math.abs(step(30) - step(120)) < 1e-12);
  assert.equal(smooth(0, 1, 6, 13), smooth(0, 1, 0.05, 13));
  assert.ok(smooth(1, 0, 1 / 60, 13) > 0);
});

test('segment maps left to later timestamps and interpolates between calibrated poses', () => {
  assert.equal(nearestPose(poses, -1).sourceFrame, 29);
  assert.equal(nearestPose(poses, 1).sourceFrame, 3);
  assert.equal(nearestPose(poses, 0).sourceFrame, 13);
  assert.ok(timeAt(poses, -0.8) > timeAt(poses, -0.3));
  const p0 = poses[0], p1 = poses[1];
  const mid = (p0.direction + p1.direction) / 2;
  const expected = (p0.sourceTime + p1.sourceTime) / 2;
  assert.ok(Math.abs(timeAt(poses, mid) - expected) < 1e-9);
  assert.ok(Math.abs(timeAt(poses.toReversed(), mid) - expected) < 1e-9);
});

test('missing pose files allow selection from available frames only', () => {
  assert.equal(nearestPose([], -1), undefined);
  assert.equal(timeAt([], 0), undefined);
  assert.equal(nearestPose(poses.filter((pose) => pose.sourceFrame !== 29), -1).sourceFrame, 28);
});

test('rejects invalid geometry, missing paths and invalid timestamps', () => {
  assert.equal(validateManifest(manifest), manifest);
  assert.throws(() => validateManifest({ ...manifest, width: 0 }));
  assert.throws(() => validateManifest({ ...manifest, anchor: { x: NaN, y: 0.5 } }));
  assert.throws(() => validateManifest({ ...manifest, frames: [] }));
  for (const invalid of [{ sourceTime: NaN }, { sourceTime: -1 }, { src: null }, { direction: 2 }]) {
    assert.throws(() => validateManifest({ ...manifest, frames: [{ ...poses[0], ...invalid }, ...poses.slice(1)] }));
  }
});
