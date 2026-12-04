export const motion = {
  smoothing: 13,
  deadZone: 0.035,
  sensitivity: 1,
  settle: 0.002,
  concurrency: 4,
  maxPixelRatio: 1.5,
};

export interface CharacterAnchor { x: number; y: number }

export interface Pose {
  src: string | null;
  direction: number;
  sourceFrame: number;
  sourceTime: number;
}

export interface Manifest {
  version: number;
  width: number;
  height: number;
  fps: number;
  backgroundColor: string;
  anchor: CharacterAnchor;
  patch: { x: number; y: number; width: number; height: number; decodedWidth: number; decodedHeight: number };
  frames: Pose[];
}

export function validateManifest(data: Manifest): Manifest {
  const dimension = (n: number) => Number.isFinite(n) && n > 0;
  const unit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  const { width, height, fps, patch, anchor, frames } = data;
  if (data.version !== 1 || ![width, height, fps].every(dimension) ||
      !unit(anchor?.x) || !unit(anchor?.y) || !patch ||
      ![patch.width, patch.height, patch.decodedWidth, patch.decodedHeight].every(dimension) ||
      !unit(patch.x / width) || !unit(patch.y / height) ||
      patch.x + patch.width > width || patch.y + patch.height > height ||
      !Array.isArray(frames) || frames.length < 3) {
    throw new Error('Invalid character geometry');
  }

  const ascending = frames[0].direction < frames[1].direction;
  if (!frames.some((pose) => pose.direction === -1) ||
      !frames.some((pose) => pose.direction === 1) ||
      !frames.some((pose) => pose.direction === 0) ||
      frames.some((pose, index) =>
        !unit((pose.direction + 1) / 2) ||
        !Number.isFinite(pose.sourceTime) || pose.sourceTime < 0 ||
        !Number.isInteger(pose.sourceFrame) || pose.sourceFrame < 0 ||
        (pose.direction === 0 ? pose.src !== null : !/^frames\/head-\d+\.webp$/.test(pose.src ?? '')) ||
        (index > 0 && (ascending
          ? pose.direction <= frames[index - 1].direction
          : pose.direction >= frames[index - 1].direction)))) {
    throw new Error('Invalid character poses');
  }
  return data;
}
