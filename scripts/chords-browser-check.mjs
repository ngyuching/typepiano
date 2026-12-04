import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('note-garden-chords-v1', JSON.stringify({ roots: [0], qualities: ['major'], muted: false }));
    const input = { id: 'test', name: 'Test MIDI', state: 'connected', onmidimessage: null };
    window.testMidi = input;
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: new Map([['test', input]]), onstatechange: null }) });
  });
  await page.goto((process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/') + '#chords');
  await page.getByRole('heading', { name: '把音符，組成和弦。' }).waitFor();
  assert.equal(await page.locator('.chord-symbol').innerText(), 'C');
  const selectors = page.locator('.chord-selectors select');
  await selectors.nth(0).selectOption('6'); await selectors.nth(1).selectOption('diminished');
  assert.deepEqual(await page.locator('.chord-tones strong').allTextContents(), ['G♭4', 'B𝄫4', 'D𝄫5']);
  await page.getByRole('button', { name: '試聽齊奏', exact: true }).click();
  await page.getByRole('button', { name: '停止播放', exact: true }).waitFor();
  await page.getByRole('button', { name: '試聽分解', exact: true }).click();
  await page.getByRole('button', { name: '停止播放', exact: true }).click();
  await selectors.nth(0).selectOption('11'); await selectors.nth(1).selectOption('major7');
  assert.deepEqual(await page.locator('.chord-tones strong').allTextContents(), ['B4', 'D♯5', 'F♯5', 'A♯5']);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('w');
  assert.match(await page.locator('.chord-feedback').innerText(), /D♯5/);
  await page.getByRole('button', { name: '彈奏練習', exact: true }).click();
  assert.equal(await page.locator('.chord-tones').count(), 0);
  await page.getByRole('button', { name: '連接 MIDI', exact: true }).click();
  await page.getByRole('button', { name: '中斷 MIDI', exact: true }).waitFor();
  // Release and zero-velocity messages must not collect notes; any channel may play.
  await page.evaluate(() => {
    for (const data of [[0x80,60,60], [0x90,60,0]]) window.testMidi.onmidimessage({ data, timeStamp: performance.now() });
  });
  assert.equal(await page.locator('.collected').count(), 0);
  await page.evaluate(() => window.testMidi.onmidimessage({ data: [0x92,60,90], timeStamp: performance.now() }));
  await page.locator('.collected').waitFor();
  assert.equal(await page.locator('.collected').count(), 1);
  await page.keyboard.press('1'); assert.equal(await page.locator('.collected').count(), 1);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('1');
  assert.match(await page.locator('.chord-round-info').innerText(), /錯音 1 次/);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('3'); await page.keyboard.press('5');
  await page.getByRole('button', { name: '下一題 →' }).click();
  await page.locator('.piano-drawer summary').click();
  for (let i = 1; i < 10; i++) {
    if (i === 1) {
      await page.getByRole('button', { name: '顯示提示', exact: true }).click();
      await page.getByRole('button', { name: '隱藏提示', exact: true }).click();
      await page.getByRole('button', { name: '示範齊奏', exact: true }).click();
    }
    for (const midi of [67, 60, 64]) await page.locator(`[data-midi="${midi}"]`).click();
    await page.getByRole('button', { name: i === 9 ? '查看結果 →' : '下一題 →', exact: true }).click();
  }
  assert.deepEqual(await page.locator('.result-stats strong').allTextContents(), ['80%', '1', '1']);
  await page.getByRole('button', { name: '再練一輪 →' }).click();
  await page.locator('.chord-options summary').click();
  await page.locator('.chord-options fieldset').first().getByLabel('C', { exact: true }).click();
  assert.equal(await page.locator('.chord-options fieldset').first().locator('input:checked').count(), 1);
  await page.locator('.chord-options summary').click();
  await page.getByRole('button', { name: '♧ 識譜練習' }).click();
  await page.getByRole('heading', { name: '識譜練習', exact: true }).waitFor();
  await page.getByRole('button', { name: '♫ 視奏訓練' }).click();
  await page.locator('.score-system').waitFor();
  await page.getByRole('button', { name: '♬ 和弦學習' }).click();
  await page.locator('.piano-drawer summary').click();
  await page.getByRole('button', { name: '♫ 聲音開啟', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: '試聽齊奏', exact: true }).isDisabled(), true);
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/chords-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'artifacts/chords-mobile.png', fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  console.log('Chord browser checks passed: spelling, playback, shortcuts, MIDI events, 10 questions, statistics, settings, navigation, mobile.');
} finally { await browser.close(); }
