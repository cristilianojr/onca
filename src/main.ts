import { CharacterController } from './animation/controller.ts';

const nav = document.querySelector<HTMLDetailsElement>('.mobile-nav');
nav?.addEventListener('click', (event) => {
  if (event.target instanceof HTMLAnchorElement) nav.open = false;
});
nav?.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !nav.open) return;
  nav.open = false;
  nav.querySelector('summary')?.focus();
});

const hero = document.querySelector<HTMLElement>('.hero');
const stage = document.querySelector<HTMLElement>('.character');
const poster = document.querySelector<HTMLImageElement>('#character-poster');
const canvas = document.querySelector<HTMLCanvasElement>('#character-canvas');

if (hero && stage && poster && canvas && 'IntersectionObserver' in window && 'ResizeObserver' in window &&
    'decode' in HTMLImageElement.prototype) {
  const controller = new CharacterController(hero, stage, poster, canvas);
  let disposeDebug: (() => void) | undefined;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('calibrate')) {
    void import('./animation/debug.ts').then(({ attachDebug }) => { disposeDebug = attachDebug(hero, stage, canvas, controller); });
  }
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    disposeDebug?.();
    controller.dispose();
  });
}
