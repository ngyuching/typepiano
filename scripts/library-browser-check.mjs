import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { expectedNotes } from '../src/sight/engine.ts';
import { libraryPieces } from '../src/sight/library.ts';
import { applySettings, openSightOptions } from './browser-settings.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : { channel: 'msedge' }) });
const base = process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/';
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.route('https://fonts.googleapis.com/**', route => route.abort());
await page.addInitScript(() => {
  const key = 'note-garden-sight-settings-v1';
  if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ grade: 7, short: true, bpm: 160, preview: 0 }));
  const input = { id: 'library-piano', name: 'Library Test Piano', state: 'connected', onmidimessage: null };
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: new Map([[input.id, input]]) }) });
  window.libraryTestInput = input;
});
const tab = name => page.getByRole('tab', { name, exact: true });
const button = name => page.getByRole('button', { name, exact: true });
async function rendered(id) {
  await page.waitForFunction(id => {
    const score = document.querySelector('.score-system');
    return score?.dataset.renderedExercise && score.dataset.renderedExercise === (id ?? score.dataset.exerciseId);
  }, id);
}
async function choose(piece) {
  await openSightOptions(page, '選擇曲目');
  await button('Grade ' + piece.grade).click();
  await page.locator('.library-titles').getByRole('button', { name: new RegExp(piece.title) }).click();
  await rendered(piece.id);
}
try {
  await page.goto(base + '#sight/library');
  await rendered(libraryPieces[0].id);
  assert.equal(await tab('視奏曲庫').getAttribute('aria-selected'), 'true');
  const progress = page.getByRole('region', { name: '練習進度' });
  await progress.getByText(/本曲：未開始/).waitFor();
  await progress.getByText(/下一步：先用右手慢練/).waitFor();
  for (const piece of libraryPieces) {
    await choose(piece);
    assert.equal(await page.locator('.sight-toolbar strong').innerText(), piece.title);
    assert.ok((await page.locator('.library-study').textContent()).includes(piece.study));
    const ids = await page.locator('.score-note').evaluateAll(nodes => [...new Set(nodes.map(n => n.dataset.eventId))]);
    assert.deepEqual(ids.sort(), piece.events.map(e => e.id).sort(), piece.title);
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('note-garden-sight-generated-v2')), null);
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/sight-library-desktop.png' });
  await button('下一首短曲').click();
  await rendered(libraryPieces.find(p => p.grade === 4).id);

  const bridge = libraryPieces.find(p => p.id === 'library-ribbon-bridge');
  await choose(bridge);
  const otherTab = await context.newPage();
  await otherTab.goto(base + '#sight/library');
  const otherProgress = otherTab.getByRole('region', { name: '練習進度' });
  await otherProgress.getByText(/本曲：未開始/).waitFor();
  await button('連接 MIDI').click();
  await page.getByText('已連接 1 個輸入裝置', { exact: false }).waitFor();
  await button('全螢幕').click();
  const fullscreen = page.getByRole('dialog');
  await fullscreen.getByRole('button', { name: '開始練習', exact: true }).click();
  await page.locator('.guided-panel').waitFor();
  assert.ok(await page.locator('.library-picker button').first().isDisabled());
  await page.evaluate(notes => {
    for (const { midi } of notes) for (const command of [0x90, 0x80]) {
      window.libraryTestInput.onmidimessage({ data: Uint8Array.of(command, midi, 80), timeStamp: performance.now() });
    }
  }, expectedNotes(bridge, 'both'));
  await fullscreen.getByRole('status').getByText('本輪完成').waitFor();
  await fullscreen.getByRole('button', { name: '退出全螢幕', exact: true }).click();
  await page.getByRole('heading', { name: '慢練完成，音符都找到了。' }).waitFor();
  assert.ok((await page.locator('.sight-history tbody').textContent()).includes(bridge.title));
  await progress.getByText(/本曲：雙手慢練完成/).waitFor();
  await progress.getByText(/下一步：試雙手跟拍/).waitFor();
  await otherProgress.getByText(/本曲：雙手慢練完成/).waitFor();
  await otherTab.getByRole('button', { name: '下一首短曲', exact: true }).click();
  await otherTab.waitForFunction(id => document.querySelector('.score-system')?.dataset.renderedExercise !== id, bridge.id);
  assert.equal(await otherTab.evaluate(id => JSON.parse(localStorage.getItem('note-garden-library-progress-v1'))[id]?.guided, bridge.id), true);
  await otherTab.close();
  await button('♫ 示範播放').click();
  await page.getByText('已聆聽 · 非首次視奏', { exact: true }).waitFor();
  await tab('即時生成').click();
  await rendered();
  const randomId = await page.locator('.score-system').getAttribute('data-exercise-id');
  assert.ok(randomId.startsWith('sr-v'));
  await tab('即時生成').press('ArrowRight');
  await rendered(bridge.id);
  await page.evaluate(() => localStorage.removeItem('note-garden-sight-results-v1'));
  await page.reload();
  await rendered(bridge.id);
  await progress.getByText(/本曲：雙手慢練完成/).waitFor();
  await progress.getByRole('button', { name: '套用建議設定' }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('note-garden-sight-library-v1')).settings.mode === 'timed');
  assert.equal(await page.locator('.guided-panel').count(), 0);
  await page.getByText('已聆聽 · 非首次視奏', { exact: true }).waitFor();

  const boat = libraryPieces.find(p => p.id === 'library-reed-boat');
  await choose(boat);
  await page.getByLabel('練習方式').selectOption('timed');
  await applySettings(page);
  await button('開始練習 →').click();
  await page.getByRole('heading', { name: '保持音樂流動，每一拍都在進步。' }).waitFor({ timeout: 20000 });
  assert.equal(await page.locator('.sight-result-grid strong').first().innerText(), '0%');
  await page.setViewportSize({ width: 390, height: 844 });
  const gradeTwo = libraryPieces.filter(piece => piece.grade === 2);
  await choose(gradeTwo.at(-1));
  assert.equal(await page.locator('.library-titles button').count(), gradeTwo.length);
  assert.equal(await button('選擇曲目').getAttribute('aria-expanded'), 'false');
  await button('下一首短曲').click();
  await rendered(gradeTwo[0].id);
  await page.locator('.library-study summary').click();
  await page.getByText(gradeTwo[0].study, { exact: true }).waitFor();
  await page.screenshot({ path: 'artifacts/sight-library-mobile.png', fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.deepEqual(errors, []);
  console.log(`Rendered all ${libraryPieces.length} scores, completed guided and timed runs, checked practice milestones, recommended settings, tab changes, persistence and mobile layout.`);
} finally {
  await browser.close();
}
