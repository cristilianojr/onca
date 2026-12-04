import { motion } from './config.ts';
import type { Manifest, Pose } from './config.ts';
import { nearestPose } from './mapping.ts';

type Frame = { image: HTMLImageElement; pose: Pose };

export class FrameRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly frames = new Map<Pose, HTMLImageElement>();
  private readonly pending = new Set<Frame>();
  private readonly queue: Pose[];
  private active = false;
  private rendered?: Pose;
  failed = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly manifest: Manifest,
    private readonly base: string,
    private readonly onChange: () => void,
  ) {
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) throw new Error('Canvas 2D is unavailable');
    this.context = context;
    const { patch, width, height } = manifest;
    Object.assign(canvas.style, {
      inset: 'auto',
      left: `${patch.x / width * 100}%`,
      top: `${patch.y / height * 100}%`,
      width: `${patch.width / width * 100}%`,
      height: `${patch.height / height * 100}%`,
    });
    this.queue = manifest.frames.filter((pose) => pose.src);
  }

  get loaded() { return this.frames.size + 1; }
  get displayed() { return this.rendered; }

  setActive(active: boolean, direction: number) {
    this.active = active;
    this.load(direction);
  }

  load(direction: number) {
    if (!this.active || this.pending.size >= motion.concurrency || !this.queue.length) return;
    this.queue.sort((a, b) => Math.abs(a.direction - direction) - Math.abs(b.direction - direction));
    while (this.queue.length && this.pending.size < motion.concurrency) {
      const pose = this.queue.shift()!;
      const image = new Image();
      const request = { image, pose };
      this.pending.add(request);
      image.decoding = 'async';
      image.src = this.base + pose.src;
      image.decode().then(() => {
        if (!this.pending.delete(request)) return;
        this.frames.set(pose, image);
        this.onChange();
      }, () => {
        if (!this.pending.delete(request)) return;
        this.failed++;
        if (import.meta.env.DEV) console.warn('Character pose unavailable', pose.src);
        this.onChange();
      });
    }
  }

  resize(stageWidth: number) {
    const { width, patch } = this.manifest;
    const ratio = Math.min(devicePixelRatio || 1, motion.maxPixelRatio);
    const scale = stageWidth / width * ratio;
    const w = Math.max(1, Math.round(Math.min(patch.width * scale, patch.decodedWidth * 1.5)));
    const h = Math.max(1, Math.round(w * patch.height / patch.width));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.rendered = undefined;
  }

  draw(direction: number) {
    const available = this.manifest.frames.filter((pose) => !pose.src || this.frames.has(pose));
    this.drawPose(nearestPose(available, direction));
  }

  drawPose(pose?: Pose) {
    if (this.rendered === pose) return;
    this.rendered = pose;
    const { width, height } = this.canvas;
    this.context.clearRect(0, 0, width, height);
    const image = pose ? this.frames.get(pose) : undefined;
    this.canvas.hidden = !image;
    if (image) this.context.drawImage(image, 0, 0, width, height);
  }

  dispose() {
    this.active = false;
    for (const { image } of this.pending) image.removeAttribute('src');
    this.pending.clear();
    this.frames.clear();
    this.queue.length = 0;
    this.rendered = undefined;
    this.canvas.hidden = true;
    this.canvas.width = 1;
    this.canvas.height = 1;
  }
}
