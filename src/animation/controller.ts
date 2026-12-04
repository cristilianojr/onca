import { motion, validateManifest } from './config.ts';
import type { CharacterAnchor, Manifest } from './config.ts';
import { applyResponse, focalPoint, nearestPose, normalizePointer, smooth, timeAt } from './mapping.ts';
import { FrameRenderer } from './renderer.ts';

const base = `${import.meta.env.BASE_URL}assets/character/`;
const connection = (navigator as Navigator & {
  connection?: EventTarget & { saveData?: boolean; effectiveType?: string };
}).connection;

export class CharacterController {
  private readonly events = new AbortController();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly fine = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  private readonly resize = new ResizeObserver(() => this.invalidateGeometry());
  private readonly intersection: IntersectionObserver;
  private manifest?: Manifest;
  private renderer?: FrameRenderer;
  private request?: AbortController;
  private visible = false;
  private unavailable = false;
  private geometryDirty = true;
  private bounds?: DOMRect;
  private anchor?: CharacterAnchor;
  private pointer?: CharacterAnchor;
  private target = 0;
  private current = 0;
  private manual = false;
  private raf = 0;
  private updatedAt = 0;
  private readonly hint: HTMLElement;

  constructor(private readonly hero: HTMLElement, private readonly stage: HTMLElement,
              private readonly poster: HTMLImageElement, private readonly canvas: HTMLCanvasElement) {
    this.hint = hero.querySelector<HTMLElement>('.interaction')!;
    const { signal } = this.events;
    hero.addEventListener('pointermove', this.onPointer, { signal, passive: true });
    hero.addEventListener('pointerenter', this.onPointer, { signal, passive: true });
    hero.addEventListener('pointerleave', this.onLeave, { signal });
    hero.addEventListener('pointercancel', this.onLeave, { signal });
    document.addEventListener('scroll', this.invalidateGeometry, { signal, passive: true, capture: true });
    document.addEventListener('visibilitychange', this.sync, { signal });
    window.addEventListener('resize', this.invalidateGeometry, { signal, passive: true });
    this.fine.addEventListener('change', this.sync, { signal });
    this.reduced.addEventListener('change', this.sync, { signal });
    connection?.addEventListener('change', this.sync, { signal });
    poster.addEventListener('error', this.onPosterError, { signal });
    poster.addEventListener('load', this.sync, { signal });
    this.resize.observe(hero);
    this.resize.observe(stage);
    this.intersection = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting && entry.intersectionRatio > 0;
      this.sync();
    });
    this.intersection.observe(hero);
    if (poster.complete && !poster.naturalWidth) this.onPosterError();
    this.sync();
  }

  private get eligible() {
    return !this.unavailable && !this.reduced.matches && (this.fine.matches || this.manual)
      && !connection?.saveData && !['2g', 'slow-2g'].includes(connection?.effectiveType ?? '');
  }

  private get active() {
    return this.eligible && this.visible && !document.hidden && this.poster.naturalWidth > 0;
  }

  private sync = () => {
    this.hint.hidden = !this.eligible || !this.poster.naturalWidth;
    this.renderer?.setActive(this.active, this.target);
    if (!this.active) {
      this.pointer = undefined;
      this.current = this.target = 0;
      cancelAnimationFrame(this.raf);
      this.raf = this.updatedAt = 0;
      this.renderer?.draw(0);
      if (!this.eligible) {
        this.request?.abort();
        this.request = undefined;
        this.renderer?.dispose();
        this.renderer = undefined;
      }
      this.emit();
      return;
    }
    this.invalidateGeometry();
    if (this.pointer && !this.renderer) void this.start();
    this.emit();
  };

  private onPointer = (event: PointerEvent) => {
    if (!this.eligible || document.hidden || this.manual || event.pointerType === 'touch') return;
    this.pointer = { x: event.clientX, y: event.clientY };
    if (!this.renderer) void this.start();
    this.schedule();
  };

  private onLeave = () => {
    if (this.manual) return;
    this.pointer = undefined;
    this.schedule();
  };

  private invalidateGeometry = () => {
    this.geometryDirty = true;
    if (this.renderer) this.schedule();
  };

  private fail(reason: unknown) {
    this.unavailable = true;
    if (import.meta.env.DEV) console.warn('Character animation using its static fallback', reason);
    this.sync();
  }

  private onPosterError = () => {
    this.poster.hidden = true;
    this.fail('Poster unavailable');
  };

  private async start() {
    if (this.request || this.renderer || !this.active) return;
    const request = new AbortController();
    this.request = request;
    try {
      if (!this.manifest) {
        const response = await fetch(base + 'manifest.json', { signal: request.signal });
        if (!response.ok) throw new Error(`Manifest: HTTP ${response.status}`);
        this.manifest = validateManifest(await response.json());
      }
      if (request.signal.aborted || !this.active) return;
      this.renderer = new FrameRenderer(this.canvas, this.manifest, base, () => this.schedule());
      this.invalidateGeometry();
    } catch (error) {
      if (!request.signal.aborted) this.fail(error);
    } finally {
      if (this.request === request) this.request = undefined;
    }
  }

  private schedule() {
    if (!this.raf && this.active && this.renderer) this.raf = requestAnimationFrame(this.render);
  }

  private render = (now: number) => {
    this.raf = 0;
    if (!this.active || !this.renderer || !this.manifest) return;
    if (this.geometryDirty) {
      const stage = this.stage.getBoundingClientRect();
      this.bounds = this.hero.getBoundingClientRect();
      this.anchor = focalPoint(stage, this.manifest.anchor);
      this.renderer.resize(stage.width);
      this.geometryDirty = false;
    }
    const { pointer, bounds, anchor } = this;
    if (!this.manual) {
      const inside = pointer && bounds && anchor && pointer.y >= bounds.top && pointer.y <= bounds.bottom
        && pointer.x >= bounds.left && pointer.x <= bounds.right;
      this.target = inside
        ? applyResponse(normalizePointer(pointer.x, bounds.left, anchor.x, bounds.right), motion.deadZone, motion.sensitivity)
        : 0;
    }
    const elapsed = this.updatedAt ? (now - this.updatedAt) / 1000 : 1 / 60;
    this.current = this.manual ? this.target : smooth(this.current, this.target, elapsed, motion.smoothing);
    if (Math.abs(this.current - this.target) < motion.settle) this.current = this.target;
    this.renderer.setActive(true, this.target);
    this.renderer.draw(this.current);
    this.hint.hidden = this.renderer.failed === this.manifest.frames.length - 1;
    this.emit();
    this.updatedAt = this.current === this.target ? 0 : now;
    if (this.updatedAt) this.schedule();
  };

  private emit() {
    if (import.meta.env.DEV) this.hero.dispatchEvent(new Event('character:state'));
  }

  get diagnostics() {
    const poses = this.manifest?.frames ?? [];
    return {
      manifest: this.manifest, pointer: this.pointer, anchor: this.anchor,
      bounds: this.bounds, target: this.target, current: this.current,
      selected: nearestPose(poses, this.target), desiredTime: timeAt(poses, this.target),
      displayed: this.renderer?.displayed, loaded: this.renderer?.loaded ?? 0,
      failed: this.renderer?.failed ?? 0, active: this.active, loading: !!this.request,
    };
  }

  async preview(direction?: number) {
    this.manual = true;
    this.pointer = undefined;
    this.target = direction ?? 0;
    if (direction !== undefined) this.current = direction;
    this.sync();
    await this.start();
    if (direction === undefined) this.manual = false;
    this.schedule();
  }

  dispose() {
    this.events.abort();
    this.request?.abort();
    this.resize.disconnect();
    this.intersection.disconnect();
    cancelAnimationFrame(this.raf);
    this.renderer?.dispose();
    this.renderer = undefined;
  }
}
