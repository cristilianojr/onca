import { chromium, firefox, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.env.WILD_TEST_URL ?? 'http://127.0.0.1:5173';
const production = process.env.WILD_PROD_URL;
const engine = process.env.WILD_ENGINE ?? 'chromium';
const executablePath = process.env.WILD_BROWSER_PATH ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const output = process.env.WILD_SCREENSHOTS ?? '.qa/chrome';
const browser = await { chromium, firefox, webkit }[engine].launch({ executablePath, headless: true });
await mkdir(output, { recursive: true });
const shots = [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]];

async function check(name, fn) {
  await fn();
  console.log(`PASS ${name}`);
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const page = await desktop.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const ready = () => page.waitForFunction(() => document.querySelector('pre')?.textContent.includes('27/27 ready'));
  const poster = () => page.waitForFunction(() => document.querySelector('#character-poster')?.naturalWidth === 580);
  const active = () => page.waitForFunction(() => document.querySelector('pre')?.textContent.includes('active'));
  const shown = (frame) => page.waitForFunction((n) => new RegExp(`Frame target / shown: .* / ${n}\\b`)
    .test(document.querySelector('pre')?.textContent ?? ''), frame);
  const go = async (x, y) => page.mouse.move(x, y);
  await page.goto(base + '/?calibrate');
  await poster();
  await active();

  await check('neutral poster first, progressive decoding, direction and body consistency', async () => {
    assert.equal(await page.locator('#character-canvas').isHidden(), true);
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
      .filter((entry) => entry.name.includes('/frames/')).length), 0);
    await go(1, 450);
    await ready();
    await shown(29);
    await page.locator('.calibration').evaluate((panel) => panel.style.visibility = 'hidden');
    const bodyClip = { x: 970, y: 455, width: 180, height: 385 };
    await page.screenshot({ path: join(output, 'pose-left.png') });
    const bodyLeft = await page.screenshot({ clip: bodyClip });
    await go(1439, 410);
    await shown(3);
    await page.screenshot({ path: join(output, 'pose-right.png') });
    const bodyRight = await page.screenshot({ clip: bodyClip });
    assert.deepEqual(bodyLeft, bodyRight, 'The body region must be pixel-identical');
    await page.locator('.calibration').evaluate((panel) => panel.style.visibility = '');
    const hero = await page.locator('.hero').boundingBox();
    const stage = await page.locator('.character').boundingBox();
    const center = stage.x + stage.width * (292 / 580);
    assert.ok(center > hero.width * 0.69);
    await go(center, 380);
    await shown(13);
    await go(center + 3, 530);
    await shown(13);
    await page.mouse.move(1, 450, { steps: 24 });
    await shown(29);
    const midpoint = (center + hero.x) / 2;
    await go(midpoint, 450);
    await page.waitForFunction(() => /Frame target \/ shown: 19 \/ 19|Frame target \/ shown: 18 \/ 18/.test(document.querySelector('pre')?.textContent ?? ''));
    await page.locator('.button-primary').hover();
    await page.waitForFunction(() => /Normalized target \/ current: -0\.[7-9]/.test(document.querySelector('pre')?.textContent ?? ''));
    assert.equal(await page.locator('#character-canvas').isVisible(), true);
    await page.locator('.hero').dispatchEvent('pointerleave');
    await shown(13);
  });

  await check('offscreen suspension and re-entry', async () => {
    await go(1, 450);
    await shown(29);
    await page.evaluate(() => {
      const spacer = Object.assign(document.createElement('div'), { id: 'test-spacer' });
      spacer.style.height = '100vh';
      document.body.append(spacer);
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
    });
    await page.waitForFunction(() => document.querySelector('pre')?.textContent.includes('paused'));
    assert.equal(await page.locator('#character-canvas').isHidden(), true);
    await page.evaluate(() => {
      document.querySelector('#test-spacer').remove();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await active();
    await go(2, 450);
    await shown(29);
  });

  await check('live resize recalibrates the center and settled frames stop updating', async () => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const stage = await page.locator('.character').boundingBox();
    const anchor = stage.x + stage.width * (292 / 580);
    await go(anchor, 360);
    await shown(13);
    await page.evaluate(() => {
      window.testUpdates = 0;
      document.querySelector('.hero').addEventListener('character:state', () => window.testUpdates++);
    });
    await page.waitForTimeout(250);
    const first = await page.evaluate(() => window.testUpdates);
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(() => window.testUpdates), first);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await check('visibilitychange and live reduced-motion preference', async () => {
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.locator('#character-canvas').isHidden(), true);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await go(3, 450);
    await shown(29);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.querySelector('pre')?.textContent.includes('0/27 ready'));
    assert.equal(await page.locator('#character-canvas').isHidden(), true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await go(1, 451);
    await ready();
    await shown(29);
  });

  await check('calibration controls, guides and export', async () => {
    await page.getByRole('button', { name: 'Right', exact: true }).click();
    await shown(3);
    await page.locator('[data-frame]').press('End');
    await shown(29);
    await page.getByLabel('Show focal point').check();
    await page.getByLabel('Show patch bounds').check();
    assert.equal(await page.locator('.calibration-target').isVisible(), true);
    assert.equal(await page.locator('.calibration-patch').isVisible(), true);
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save frame' }).click();
    await page.getByRole('button', { name: 'Export calibration' }).click();
    const download = await saved;
    assert.equal(download.suggestedFilename(), 'character-calibration.json');
    const calibration = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.deepEqual(calibration.selectedFrames, [{ direction: -1, sourceFrame: 29 }]);
    await page.getByRole('button', { name: 'Return to center' }).click();
    await shown(13);
  });

  await check('individual frame, corrupted manifest and missing poster fallbacks', async () => {
    await page.route('**/frames/head-29.webp', (route) => route.abort());
    await page.reload();
    await poster();
    await active();
    await go(1, 450);
    await shown(28);
    await page.unroute('**/frames/head-29.webp');
    await page.route('**/manifest.json', (route) => route.fulfill({ body: '{ corrupt' }));
    await page.reload();
    await poster();
    await active();
    await go(1, 451);
    await page.waitForFunction(() => document.querySelector('pre')?.textContent.includes('paused') &&
      document.querySelector('.interaction')?.hidden);
    assert.equal(await page.locator('#character-canvas').isHidden(), true);
    await page.unroute('**/manifest.json');
    await page.route('**/poster.webp', (route) => route.abort());
    await page.reload();
    await page.locator('.button-primary').click();
    assert.ok(page.url().endsWith('#perspective'));
    assert.equal(await page.locator('#character-canvas').isHidden(), true);
    await page.unroute('**/poster.webp');
  });

  await check('responsive framing and no page overflow in eight viewports', async () => {
    const visual = await desktop.newPage();
    for (const [width, height] of shots) {
      await visual.setViewportSize({ width, height });
      await visual.goto(base);
      await visual.waitForFunction(() => document.querySelector('#character-poster')?.naturalWidth === 580);
      await visual.evaluate(() => document.fonts.ready);
      const layout = await visual.evaluate(() => {
        const stage = document.querySelector('.character').getBoundingClientRect();
        const header = document.querySelector('.header').getBoundingClientRect();
        const content = document.querySelector('.hero-copy').getBoundingClientRect();
        return { wide: document.documentElement.scrollWidth > innerWidth,
          headTop: stage.top + stage.height * 0.05, top: header.bottom,
          headLeft: stage.left + stage.width * (503 - 350) / 580,
          contentRight: content.right, contentBottom: content.bottom };
      });
      assert.equal(layout.wide, false);
      assert.ok(layout.headTop >= layout.top, 'Face must clear the navigation');
      assert.ok(width <= 800 ? layout.contentBottom < layout.headTop : layout.contentRight < layout.headLeft,
        `Copy must clear the character at ${width} × ${height}: ${JSON.stringify(layout)}`);
      await visual.screenshot({ path: join(output, `${width}x${height}.png`), fullPage: width === 1440 || width === 390 });
    }
    await visual.close();
  });

  await check('touch, keyboard, no JavaScript and reduced motion avoid animated requests', async () => {
    for (const settings of [{ hasTouch: true, isMobile: engine === 'chromium' },
      { reducedMotion: 'reduce' }, { javaScriptEnabled: false }]) {
      const context = await browser.newContext({ ...settings, viewport: { width: 390, height: 844 } });
      const mobile = await context.newPage();
      mobile.setDefaultTimeout(9000);
      const requests = [];
      mobile.on('request', (req) => requests.push(req.url()));
      await mobile.goto(base);
      if (settings.hasTouch) await mobile.screenshot({ path: join(output, 'touch-390x844.png') });
      const menu = mobile.locator('.mobile-nav summary');
      await menu.focus();
      await mobile.keyboard.press('Enter');
      await mobile.getByRole('link', { name: 'Our perspective', exact: true }).click();
      assert.ok(mobile.url().endsWith('#perspective'));
      await mobile.locator('.text-link').focus();
      await mobile.keyboard.press('Enter');
      assert.ok(mobile.url().endsWith('#experience'));
      assert.equal(await mobile.locator('#character-canvas').isHidden(), true);
      assert.equal(requests.some((url) => /manifest\.json|\/frames\//.test(url)), false);
      await context.close();
    }
  });

  await check('build excludes source video and calibration UI', async () => {
    const files = await readdir('dist', { recursive: true });
    assert.ok(files.every((path) => !/\.mp4$|debug-/.test(path)));
    const script = files.find((path) => /assets[\\/]index.*\.js$/.test(path));
    assert.doesNotMatch(await readFile(join('dist', script), 'utf8'), /character:state|Character calibration/);
    const access = await page.request.get(base + '/assets/source/character/jaguar-head-original.mp4');
    assert.ok(access.status() >= 400);
    assert.deepEqual(errors, []);
  });

  await check('page teardown releases the canvas and stops tracking', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + '/?calibrate');
    await poster();
    await active();
    await go(2, 430);
    await shown(29);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
    const canvas = page.locator('#character-canvas');
    assert.equal(await canvas.isHidden(), true);
    assert.equal(await canvas.getAttribute('width'), '1');
    assert.equal(await page.locator('.calibration').count(), 0);
    await go(1438, 430);
    assert.equal(await canvas.isHidden(), true);
  });

  if (production) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const prod = await context.newPage();
    await prod.addInitScript(() => {
      window.quality = { lcp: 0, cls: 0 };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.quality.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.quality.cls += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await prod.goto(production + '/?calibrate');
    await prod.evaluate(() => document.fonts.ready);
    await prod.waitForFunction(() => window.quality.lcp > 0);
    assert.equal(await prod.locator('.calibration').count(), 0);
    const quality = await prod.evaluate(() => window.quality);
    await prod.mouse.move(1, 420);
    await prod.locator('#character-canvas').waitFor({ state: 'visible' });
    await prod.waitForFunction(() => performance.getEntriesByType('resource')
      .filter((entry) => entry.name.includes('/frames/')).length === 26);
    await prod.waitForTimeout(500);
    const samples = [];
    for (let index = 0; index < 9; index++) {
      await prod.evaluate(() => {
        const canvas = document.querySelector('#character-canvas');
        const signature = () => canvas.hidden ? 'poster' : canvas.toDataURL();
        const previous = signature();
        window.turnTiming = new Promise((resolve) => {
          document.querySelector('.hero').addEventListener('pointermove', (event) => {
            const start = performance.now();
            const untilChange = () => {
              const elapsed = performance.now() - start;
              if (signature() !== previous || elapsed > 900) {
                requestAnimationFrame(() => resolve(performance.now() - event.timeStamp));
              } else {
                requestAnimationFrame(untilChange);
              }
            };
            requestAnimationFrame(untilChange);
          }, { once: true });
        });
      });
      await prod.mouse.move(index % 2 === 0 ? 1439 : 1, 420);
      samples.push(await prod.evaluate(() => window.turnTiming));
      await prod.waitForTimeout(450);
    }
    console.log('MEASURED', JSON.stringify({
      ...quality,
      warmPointerToRafAfterFirstChangedCanvasMs: samples.map((sample) => Math.round(sample)),
      note: 'Local production preview, headless lab sample. Pointer measurement includes a frame after draw and is not INP.',
    }));
    await context.close();
  }
} finally {
  await browser.close();
}
