import { motion } from './config.ts';
import type { CharacterController } from './controller.ts';

export function attachDebug(hero: HTMLElement, stage: HTMLElement, canvas: HTMLCanvasElement,
                            controller: CharacterController) {
  const events = new AbortController();
  const options = { signal: events.signal };
  const panel = document.createElement('aside');
  panel.className = 'calibration';
  panel.innerHTML = `
    <style>
      .calibration {position:fixed;inset:auto 1rem 1rem auto;z-index:9;max-width:min(26rem,calc(100% - 2rem));max-height:67vh;overflow:auto;padding:.85rem;background:var(--color-paper);border:1px solid var(--color-ink);font:13px/1.45 monospace}
      .calibration pre {white-space:pre-wrap;margin:.5rem 0}
      .calibration button,.calibration summary {cursor:pointer}
      .calibration fieldset {margin:.5rem 0;padding:.5rem}
      .calibration label {display:block}
      .calibration-target,.calibration-patch {position:fixed;z-index:8;pointer-events:none;border:2px solid var(--color-ink)}
      .calibration-target {width:14px;height:14px;border-radius:50%;transform:translate(-50%,-50%)}
    </style>
    <details open>
      <summary>Character calibration</summary>
      <button type="button" data-preview="0">Load neutral pose</button>
      <pre data-readout></pre>
      <fieldset>
        <legend>Source frame</legend>
        <label>Frame <input data-frame type="range" step="1" disabled> <output></output></label>
        <button type="button" data-preview="-1">Left</button>
        <button type="button" data-preview="0">Neutral</button>
        <button type="button" data-preview="1">Right</button>
        <button type="button" data-return>Return to center</button>
        <label>Save current frame as
          <select data-direction>
            <option value="-1">Left</option>
            <option value="0">Neutral</option>
            <option value="1">Right</option>
          </select>
        </label>
        <button type="button" data-mark>Save frame</button>
        <button type="button" data-export>Export calibration</button>
      </fieldset>
      <label><input type="checkbox" data-focal> Show focal point</label>
      <label><input type="checkbox" data-patch> Show patch bounds</label>
      <label><input type="checkbox" data-compare> Compare unblended source background</label>
    </details>`;

  const target = document.createElement('div');
  target.className = 'calibration-target';
  const patch = document.createElement('div');
  patch.className = 'calibration-patch';
  target.hidden = patch.hidden = true;
  target.ariaHidden = patch.ariaHidden = 'true';
  document.body.append(panel, target, patch);
  const frame = panel.querySelector<HTMLInputElement>('[data-frame]')!;
  const readout = panel.querySelector('pre')!;
  const marks = new Map<number, number>();
  const checked = (name: string) => panel.querySelector<HTMLInputElement>(`[data-${name}]`)!.checked;
  const number = (value?: number) => value?.toFixed(3) ?? '—';

  function update() {
    const d = controller.diagnostics;
    const poses = d.manifest?.frames;
    const at = (direction: number) => poses?.find((pose) => pose.direction === direction)?.sourceTime;
    if (poses) {
      frame.disabled = false;
      frame.min = String(poses[0].sourceFrame);
      frame.max = String(poses[poses.length - 1].sourceFrame);
      if (d.selected) frame.value = String(d.selected.sourceFrame);
    }
    panel.querySelector('output')!.value = d.selected ? String(d.selected.sourceFrame) : '—';
    readout.textContent = [
      `Pointer x: ${number(d.pointer?.x)} | Anchor: ${number(d.anchor?.x)}, ${number(d.anchor?.y)}`,
      `Hero x: ${number(d.bounds?.left)} … ${number(d.bounds?.right)}`,
      `Normalized target / current: ${number(d.target)} / ${number(d.current)}`,
      `Frame target / shown: ${d.selected?.sourceFrame ?? '—'} / ${d.displayed?.sourceFrame ?? '—'}`,
      `Time target / shown: ${number(d.desiredTime)} / ${number(d.displayed?.sourceTime)} s`,
      `Left / neutral / right: ${number(at(-1))} / ${number(at(0))} / ${number(at(1))} s`,
      `Sensitivity: ${motion.sensitivity} | Dead zone: ${motion.deadZone} | Smoothing: ${motion.smoothing}`,
      `Canvas patch sequence | Seek: n/a | ${d.active ? 'active' : 'paused'}`,
      `Poses: ${d.loaded}/${poses?.length ?? '?'} ready, ${d.failed} failed${d.loading ? ' (loading manifest)' : ''}`,
      `Poster: ${d.manifest?.width ?? '?'} × ${d.manifest?.height ?? '?'} | Canvas: ${canvas.width} × ${canvas.height}`,
      `Source background: ${d.manifest?.backgroundColor ?? '—'}`,
      ...[...marks].map(([direction, sourceFrame]) => `Saved frame on ${{ '-1': 'left', 0: 'neutral', 1: 'right' }[direction as -1 | 0 | 1]}: ${sourceFrame}`),
    ].join('\n');
    target.hidden = !checked('focal') || !d.active || !d.anchor;
    if (d.anchor) Object.assign(target.style, { left: `${d.anchor.x}px`, top: `${d.anchor.y}px` });
    patch.hidden = !checked('patch') || !d.active || !d.manifest;
    if (!patch.hidden && d.manifest) {
      const rect = stage.getBoundingClientRect();
      const { width, height, patch: region } = d.manifest;
      Object.assign(patch.style, {
        left: `${rect.left + region.x / width * rect.width}px`,
        top: `${rect.top + region.y / height * rect.height}px`,
        width: `${region.width / width * rect.width}px`,
        height: `${region.height / height * rect.height}px`,
      });
    }
  }

  frame.addEventListener('input', () => {
    const pose = controller.diagnostics.manifest?.frames.find((entry) => entry.sourceFrame === frame.valueAsNumber);
    if (pose) void controller.preview(pose.direction);
  }, options);
  panel.addEventListener('click', (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const button = event.target;
    if ('preview' in button.dataset) void controller.preview(Number(button.dataset.preview));
    if ('return' in button.dataset) void controller.preview();
    if ('mark' in button.dataset) {
      const selected = controller.diagnostics.selected;
      const direction = Number(panel.querySelector<HTMLSelectElement>('[data-direction]')!.value);
      if (selected) marks.set(direction, selected.sourceFrame);
      update();
    }
    if ('export' in button.dataset) {
      const manifest = controller.diagnostics.manifest;
      const calibration = { motion, manifest, selectedFrames: [...marks].map(([direction, sourceFrame]) => ({ direction, sourceFrame })) };
      const blob = new Blob([JSON.stringify(calibration, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'character-calibration.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }, options);
  panel.addEventListener('change', () => {
    stage.style.maskImage = checked('compare') ? 'none' : '';
    update();
  }, options);
  hero.addEventListener('character:state', update, options);
  update();
  return () => {
    events.abort();
    stage.style.maskImage = '';
    panel.remove();
    target.remove();
    patch.remove();
  };
}
