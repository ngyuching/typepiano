import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { applySettings, openAdvanced } from './browser-settings.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({ channel: 'msedge', headless: true });

try {
  await mkdir('artifacts', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const port = { id: 'test-piano', name: 'Test Piano', state: 'connected', onmidimessage: null };
    const access = { inputs: new Map([[port.id, port]]), onstatechange: null };
    let requests = 0;
    navigator.requestMIDIAccess = async () => { requests++; return access; };
    window.testMidi = {
      requests: () => requests,
      connection: online => { port.state = online ? 'connected' : 'disconnected'; access.onstatechange?.(); },
      send(events) {
        const now = performance.now();
        for (const [midi, kind, offset] of events) {
          port.onmidimessage?.({ data: new Uint8Array([kind === 'on' ? 0x90 : 0x80, midi, 90]), timeStamp: now + offset });
        }
      }
    };
  });
  await page.goto(base + '#notes');
  await page.getByRole('heading', { name: '識譜練習', exact: true }).waitFor();
  const chooseGrade = grade => page.getByRole('button', { name: 'Grade ' + grade, exact: true }).click();
  assert.ok(await page.getByLabel('題型').locator('option[value=double]').evaluate(option => option.disabled));
  await chooseGrade(2);
  assert.ok(await page.getByLabel('題型').locator('option[value=multi]').evaluate(option => option.disabled));
  await page.getByLabel('題型').selectOption('double');
  await page.getByLabel('作答方式').selectOption('together');
  await applySettings(page);
  const status = page.locator('.reading-feedback');
  const score = page.locator('.reading-score');
  const activePitches = () => score.evaluate(svg => {
    const question = svg.querySelector('[data-active-question]').dataset.activeQuestion;
    return [...svg.querySelectorAll('[data-question="' + question + '"] [data-midi]')].map(note => Number(note.dataset.midi)).sort((a,b) => a-b);
  });
  const active = () => score.locator('[data-active-question]').getAttribute('data-active-question');
  const midi = events => page.evaluate(events => window.testMidi.send(events), events);
  const off = (...notes) => notes.map(note => [note, 'off', 25]);
  const together = notes => midi([...notes.map((note, index) => [note, 'on', index * 5]), ...off(...notes)]);
  assert.equal(await page.locator('.piano-drawer').getAttribute('open'), null);
  await page.getByRole('button', { name: '連接 MIDI', exact: true }).click();
  await page.getByText('MIDI 已連接').waitFor();
  const [bass, treble] = await activePitches();
  assert.ok(bass < treble);
  assert.equal(await score.locator('[data-hand=left] [data-question="1"] ellipse').count(), 1);
  assert.equal(await score.locator('[data-hand=right] [data-question="1"] ellipse').count(), 1);
  await midi([[bass - 12, 'on', 0], [treble, 'on', 5], ...off(bass - 12, treble)]);
  assert.equal(await active(), '1');
  await midi([[bass, 'on', 0], [bass, 'off', 10], [treble, 'on', 20], [treble, 'off', 30]]);
  assert.equal(await active(), '1');
  await midi([[bass, 'on', 0], [treble, 'on', 121], ...off(bass, treble)]);
  await status.getByText(/相隔太久/).waitFor();
  await midi([[bass, 'on', 0], [bass + 1, 'on', 5], [treble, 'on', 10], ...off(bass, bass + 1, treble)]);
  assert.equal(await active(), '1');
  await midi([[bass, 'on', 0], [treble, 'on', 20]]);
  assert.equal(await active(), '2');
  const next = await activePitches();
  await midi(next.filter(note => note !== bass && note !== treble).map(note => [note, 'on', 22]));
  assert.equal(await active(), '2');
  await midi(off(...new Set([bass, treble, ...next])));
  await together(next);
  assert.equal(await active(), '3');
  const third = await activePitches();
  await midi([[third[0], 'on', 0]]);
  await page.evaluate(() => window.testMidi.connection(false));
  await page.getByText('等待 MIDI 裝置').waitFor();
  await page.evaluate(() => window.testMidi.connection(true));
  await page.getByText('MIDI 已連接').waitFor();
  await together(third);
  assert.equal(await active(), '4');
  await together(await activePitches());
  assert.equal(await active(), '5');
  assert.equal(await score.locator('[data-question="1"]').count(), 0);

  await chooseGrade(5);
  await page.getByLabel('題型').selectOption('multi');
  await page.getByLabel('作答方式').selectOption('sequential');
  await openAdvanced(page);
  await page.getByLabel('題數').selectOption('infinite');
  await applySettings(page);
  assert.equal((await activePitches()).length, 4);
  for (let i = 0; i < 13; i++) {
    for (const note of (await activePitches()).reverse()) await midi([[note, 'on', 0], [note, 'off', 5]]);
  }
  assert.match(await status.innerText(), /14 題/);
  await page.screenshot({ path: 'artifacts/practice-studio-desktop.png' });

  await page.getByRole('button', { name: /視奏訓練/ }).click();
  await page.getByText('MIDI 已連接').waitFor();
  assert.equal(await page.evaluate(() => window.testMidi.requests()), 1);
  await chooseGrade(5);
  await page.getByLabel('短曲重點').selectOption('multi');
  await applySettings(page);
  const ready = () => page.waitForFunction(() => {
    const system = document.querySelector('.score-system');
    return system?.dataset.renderedExercise === system?.dataset.exerciseId && !!system?.dataset.renderedExercise;
  });
  await ready();
  const id = await page.locator('.score-system').getAttribute('data-exercise-id');
  await page.getByLabel('作答方式').selectOption('together');
  await applySettings(page);
  assert.equal(await page.locator('.score-system').getAttribute('data-exercise-id'), id);
  await page.getByRole('button', { name: /開始練習/ }).click();
  const expected = await page.evaluate(async () => {
    const engine = await import('/src/sight/engine.ts');
    const id = document.querySelector('.score-system').dataset.exerciseId;
    const [, , seed, , key, meter] = id.split('-');
    const settings = engine.sanitizeSight(JSON.parse(localStorage.getItem('note-garden-sight-settings-v1')));
    const exercise = engine.generateExercise(settings, +seed, { key, meter });
    const groups = Map.groupBy(engine.expectedNotes(exercise, settings.hands), note => note.tick);
    return [...groups.values()].map(group => group.map(note => note.midi));
  });
  assert.ok(expected[0].length >= 3);
  const guided = page.locator('.guided-panel');
  await guided.waitFor();
  await page.screenshot({ path: 'artifacts/practice-studio-sight.png' });
  await midi([[expected[0][0], 'on', 0], [expected[0][0], 'off', 5]]);
  assert.equal(await guided.getAttribute('data-tick'), '0');
  const scroll = page.locator('.score-system-scroll');
  const initialSystem = await scroll.getAttribute('data-active-system');
  const midiTop = await page.locator('.shared-midi').evaluate(el => el.getBoundingClientRect().top);
  for (const group of expected) await together(group);
  await page.getByRole('heading', { name: /慢練完成/ }).waitFor();
  assert.notEqual(await scroll.getAttribute('data-active-system'), initialSystem);
  assert.equal(await page.locator('.shared-midi').evaluate(el => el.getBoundingClientRect().top), midiTop);
  assert.match(await page.locator('.guided-result-grid').innerText(), /0\s*答錯次數/);
  await page.getByRole('button', { name: /和弦學習/ }).click();
  await page.getByText('MIDI 已連接').waitFor();
  assert.equal(await page.evaluate(() => window.testMidi.requests()), 1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /識譜練習/ }).click();
  await page.locator('.reading-score').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.reading-staff [data-question]').length === 4);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: 'artifacts/practice-studio-mobile.png', fullPage: true });
  const drawer = page.locator('.piano-drawer');
  assert.equal(await drawer.getAttribute('open'), null);
  await drawer.locator('summary').click();
  await drawer.locator('button[data-midi="60"]').waitFor();
  assert.ok(await drawer.getAttribute('open') !== null);
  assert.deepEqual(errors, []);

  const touch = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
  await touch.addInitScript(() => {
    Math.random = () => 0;
    localStorage.setItem('note-garden-piano-reading-v1', JSON.stringify({ grade: 3, hands: 'right', texture: 'double', attack: 'together' }));
  });
  await touch.goto(base + '#notes');
  await touch.locator('.piano-drawer summary').click();
  const touchNotes = await touch.locator('[data-question="1"] [data-midi]').evaluateAll(notes => notes.map(note => note.dataset.midi));
  const points = [];
  for (const note of touchNotes) {
    const button = touch.locator('.piano-key[data-midi="' + note + '"]');
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    points.push({ x: box.x + box.width / 2, y: box.y + box.height - 18, id: points.length });
  }
  const cdp = await touch.context().newCDPSession(touch);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.locator('[data-active-question="2"]').waitFor();
  console.log('Practice studio checks passed, including grade gates, held MIDI, reconnect, current row, sight focus, shared MIDI, and mobile multitouch.');
} finally { await browser.close(); }
