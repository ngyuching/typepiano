import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const base = process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/';
const portrait = { width: 768, height: 1024 };
const landscape = { width: 1024, height: 768 };
const errors = [];

try {
  await mkdir('artifacts', { recursive: true });
  const page = await browser.newPage({ viewport: portrait, hasTouch: true });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '#notes');
  const button = name => page.getByRole('button', { name, exact: true });
  const size = () => page.locator('.reading-score ellipse').first().evaluate(note => note.getBoundingClientRect().width);
  const before = await size();
  await button('放大譜面').tap();
  assert.ok(await size() > before * 1.1);
  await button('展開譜面').tap();
  assert.ok(await page.locator('.reading-score svg').count() > 1);
  assert.equal(await page.locator('[data-question="30"]').count(), 2);
  await button('全螢幕').tap();
  await page.waitForFunction(() => document.fullscreenElement?.classList.contains('score-display'));
  await button('退出全螢幕').tap();
  await page.waitForFunction(() => !document.fullscreenElement);
  await button('收合譜面').waitFor();
  await button('全螢幕').tap();
  await button('退出全螢幕').waitFor();
  await page.evaluate(() => document.exitFullscreen());
  await button('收合譜面').tap();
  assert.equal(await page.locator('.reading-score svg').count(), 1);
  await page.reload();
  assert.equal(await page.locator('.score-zoom output').textContent(), '115%');

  // Exercise the same path used in browsers and embeds that decline fullscreen.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Fullscreen unavailable'));
  });
  await page.goto(base + '#sight/library');
  await page.reload();
  const score = page.locator('.score-system');
  const ready = () => page.waitForFunction(() => {
    const score = document.querySelector('.score-system');
    return score?.dataset.renderedExercise && score.dataset.renderedExercise === score.dataset.exerciseId;
  });
  await ready();
  await page.locator('.sight-transport .primary-button').tap();
  await page.locator('.guided-target').first().waitFor();
  const exercise = await score.getAttribute('data-exercise-id');
  const target = await page.locator('.guided-target').first().getAttribute('data-event-id');
  await button('全螢幕').tap();
  for (const [name, viewport] of [['直向', portrait], ['橫向', landscape]]) {
    await page.setViewportSize(viewport);
    const dialog = page.getByRole('dialog');
    await page.waitForFunction(width => document.querySelector('.score-system-canvas')?.offsetWidth >= width - 24, viewport.width);
    await ready();
    const bounds = await dialog.boundingBox();
    assert.deepEqual(bounds, { x: 0, y: 0, ...viewport });
    const paper = await page.locator('.score-viewport').boundingBox();
    assert.ok(paper.height >= viewport.height - 80);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await score.getAttribute('data-exercise-id'), exercise);
    assert.equal(await page.locator('.guided-target').first().getAttribute('data-event-id'), target);
    const frame = await page.locator('.guided-target').first().boundingBox();
    const note = await page.locator('.score-note[data-event-id="' + target + '"]').first().boundingBox();
    assert.ok(Math.abs(frame.x + 9 - note.x) < 2 && Math.abs(frame.y + 8 - note.y) < 2);
    await page.screenshot({ path: 'artifacts/score-tablet-' + name + '.png' });
  }
  const noteWidth = () => page.locator('.score-note').first().evaluate(n => n.getBoundingClientRect().width);
  const normal = await noteWidth();
  while (await button('放大譜面').isEnabled()) await button('放大譜面').tap();
  await ready();
  assert.ok(await noteWidth() > normal * 1.4);
  while (await button('縮小譜面').isEnabled()) await button('縮小譜面').tap();
  await ready();
  assert.ok(await noteWidth() < normal * .8);
  assert.equal(await score.getAttribute('data-exercise-id'), exercise);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await button('停止').tap();
  assert.deepEqual(errors, []);
  console.log('Tablet score checks passed for native fullscreen, fallback, both orientations, zoom, and guided position.');
} finally {
  await browser.close();
}
