import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, hasTouch: true });
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Math.random = () => 0;
    const input = { id: 'voice-test', name: 'Voice Test MIDI', state: 'connected', onmidimessage: null };
    const access = { inputs: new Map([[input.id, input]]), onstatechange: null };
    window.voiceTest = {
      access, input, audio: [],
      send(kind, midi, timeStamp = performance.now()) {
        input.onmidimessage({ data: new Uint8Array([kind === 'on' ? 0x90 : 0x80, midi, kind === 'on' ? 100 : 0]), timeStamp });
      },
    };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access, configurable: true });
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when, ...args) {
      window.voiceTest.audio.push({ frequency: this.frequency.value, time: performance.now() + (when - this.context.currentTime) * 1000 });
      return start.call(this, when, ...args);
    };
  });
  await page.goto((process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/') + '#sight');
  await page.getByRole('tab', { name: '同手二聲部' }).click();
  assert.match(page.url(), /#sight\/two-voice$/);
  const sheet = page.locator('.two-voice-practice .score-system');
  const waitForScore = () => page.waitForFunction(() => {
    const score = document.querySelector('.two-voice-practice .score-system');
    return score?.dataset.renderedExercise && score.dataset.renderedExercise === score.dataset.exerciseId;
  });
  await waitForScore();
  const getNotes = async (voice) => page.evaluate(async voice => {
    const { generateTwoVoiceScore, twoVoiceTimeline } = await import('/src/sight/twoVoiceScore.ts');
    const [, hand, pattern, seed] = document.querySelector('.score-system').dataset.exerciseId.match(/^two-voice-(right|left)-(\w+)-(\d+)$/);
    return twoVoiceTimeline(generateTwoVoiceScore(hand, pattern, Number(seed)), voice);
  }, voice);
  const scoreId = await sheet.getAttribute('data-exercise-id');
  const all = await getNotes();
  for (const note of all) {
    assert.equal(await sheet.locator(`[data-event-id="${note.eventId}"][data-voice="${note.voice}"]`).count(), 1);
  }
  const selection = page.getByLabel('練習聲部');
  await selection.selectOption('1');
  assert.equal(await sheet.getAttribute('data-exercise-id'), scoreId);
  assert.equal(await sheet.locator('.score-note[data-voice="2"]').first().evaluate(note => note.style.opacity), '0.3');
  await page.getByRole('button', { name: '試聽示範' }).click();
  await page.waitForFunction(() => window.voiceTest.audio.length > 0);
  const demo = await page.evaluate(() => window.voiceTest.audio.map(tone => tone.frequency));
  assert.deepEqual(demo, all.filter(note => note.voice === 1).flatMap(note => (
    [1, 2, 3].map(harmonic => Math.fround(440 * 2 ** ((note.midi - 69) / 12) * harmonic))
  )));
  await page.getByRole('button', { name: '停止', exact: true }).click();
  await page.getByRole('button', { name: '連接 MIDI', exact: true }).click();
  await page.getByText('已連接 1 個輸入裝置', { exact: false }).waitFor();

  const send = (kind, midi) => page.evaluate(([kind, midi]) => window.voiceTest.send(kind, midi), [kind, midi]);
  const begin = () => page.getByRole('button', { name: '開始練習', exact: true }).click();
  await begin();
  const guide = page.locator('.two-voice-practice .guided-panel');
  const waitForTick = tick => page.locator(`.two-voice-practice .guided-panel[data-tick="${tick}"]`).waitFor();
  const advancesPast = tick => page.waitForFunction(tick => {
    const current = document.querySelector('.two-voice-practice .guided-panel')?.dataset.tick;
    return current !== undefined && Number(current) > tick;
  }, tick);
  await guide.waitFor();
  assert.equal(await sheet.locator('.guided-lower').count(), 0);
  const firstUpper = all.find(note => note.voice === 1);
  await send('on', firstUpper.midi);
  await advancesPast(firstUpper.tick);
  await send('off', firstUpper.midi);
  await page.getByRole('button', { name: '停止', exact: true }).click();
  await selection.selectOption('both');
  await begin();
  await guide.waitFor();
  assert.equal(await sheet.locator('.guided-upper').count(), 1);
  assert.equal(await sheet.locator('.guided-lower').count(), 1);
  const firstLower = all.find(note => note.voice === 2);
  await send('on', firstUpper.midi);
  await sheet.locator('.score-note[data-voice="1"].matched').first().waitFor();
  assert.equal(await guide.getAttribute('data-tick'), '0');
  assert.equal(await sheet.locator('.score-note[data-voice="2"].matched').count(), 0);
  await send('on', firstLower.midi);
  const secondTick = all.find(note => note.tick > 0).tick;
  await waitForTick(secondTick);
  await send('off', firstLower.midi);
  await send('off', firstUpper.midi);
  await guide.getByText(/重新按住上聲部 G4/).waitFor();
  const nextNote = all.find(note => note.tick === secondTick);
  await send('on', nextNote.midi);
  await send('off', nextNote.midi);
  assert.equal(await guide.getAttribute('data-tick'), String(secondTick));
  await send('on', firstUpper.midi);
  await send('on', nextNote.midi);
  await advancesPast(secondTick);
  await page.evaluate(() => {
    voiceTest.input.state = 'disconnected';
    voiceTest.access.inputs.clear();
    voiceTest.access.onstatechange();
  });
  await page.getByText('MIDI 輸入已中斷，請重新開始。').waitFor();
  await page.evaluate(() => {
    voiceTest.input.state = 'connected';
    voiceTest.access.inputs.set(voiceTest.input.id, voiceTest.input);
    voiceTest.access.onstatechange();
  });
  await page.getByText('已連接 1 個輸入裝置', { exact: false }).waitFor();

  await page.getByLabel('練習手別').selectOption('left');
  await page.getByLabel('題型').selectOption('alternate');
  await waitForScore();
  const left = await getNotes();
  assert.ok(left.every(note => note.midi >= 48 && note.midi <= 55));
  assert.ok(await sheet.locator('.score-note[data-voice="1"]').count() > 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await waitForScore();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await begin();
  await page.locator('.piano-drawer summary').click();
  const initial = left.filter(note => note.tick === left[0].tick);
  const keys = initial.map(note => ['1', 'q', '2', 'w', '3', '4', 'r', '5'][note.midi - 48]);
  for (const key of keys) await page.keyboard.down(key);
  await advancesPast(left[0].tick);
  for (const key of keys) await page.keyboard.up(key);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.getByText('練習已中止，請重新開始。').waitFor();
  await begin();
  const cdp = await page.context().newCDPSession(page);
  await page.locator(`.screen-piano button[data-midi="${initial[0].midi}"]`).scrollIntoViewIfNeeded();
  const points = await Promise.all(initial.map(async (note, id) => {
    const box = await page.locator(`.screen-piano button[data-midi="${note.midi}"]`).boundingBox();
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * .8), id };
  }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  await advancesPast(left[0].tick);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.getByRole('button', { name: '停止', exact: true }).click();

  await page.getByRole('button', { name: '練習設定', exact: true }).click();
  await page.getByLabel('練習手別').selectOption('right');
  await page.getByLabel('題型').selectOption('upper');
  await page.getByLabel('練習方式').selectOption('timed');
  await page.getByLabel('每分鐘拍數').fill('160');
  await selection.selectOption('1');
  await waitForScore();
  const timed = await getNotes(1);
  const firstHold = timed.find(note => note.end - note.tick >= 960);
  const lastHold = timed.find(note => note.end === 7680 && note.end - note.tick >= 960);
  assert.ok(lastHold && firstHold !== lastHold);
  await page.evaluate(() => { voiceTest.audio.length = 0; });
  await begin();
  await page.waitForFunction(() => window.voiceTest.audio.length === 20);
  await page.evaluate(({ notes, earlyId }) => {
    const start = voiceTest.audio[4].time, msPerTick = 60000 / 160 / 480;
    const events = notes.flatMap(note => [
      { kind: 'on', midi: note.midi, at: start + note.tick * msPerTick },
      { kind: 'off', midi: note.midi, at: start + (note.id === earlyId ? note.tick * msPerTick + 50 : note.end * msPerTick - 10) },
    ]);
    for (const event of events.sort((a, b) => a.at - b.at)) {
      setTimeout(() => voiceTest.send(event.kind, event.midi, event.at), Math.max(0, event.at - performance.now()));
    }
  }, { notes: timed, earlyId: firstHold.id });
  await page.waitForFunction(() => performance.now() >= voiceTest.audio[4].time + 5500);
  assert.equal(await page.getByRole('heading', { name: '跟拍完成' }).count(), 0);
  await page.getByRole('heading', { name: '跟拍完成' }).waitFor();
  const stats = page.getByRole('region', { name: '二聲部結果' });
  assert.deepEqual(await stats.locator('.sight-result-grid strong').allTextContents(),
    ['100%', '100%', `${timed.filter(note => note.end - note.tick >= 960).length - 1} / ${timed.filter(note => note.end - note.tick >= 960).length}`]);
  assert.equal(await stats.locator('.voice-release-results li').count(), 1);
  const marked = sheet.locator('.score-note.early-release');
  assert.equal(await marked.count(), 1);
  assert.ok(await marked.evaluate(note => [...note.querySelectorAll('path, rect')]
    .some(shape => getComputedStyle(shape).fill === 'rgb(155, 80, 9)')));
  await page.getByRole('button', { name: '換題', exact: true }).click();
  await waitForScore();
  assert.notEqual(await sheet.getAttribute('data-exercise-id'), scoreId);
  assert.deepEqual(errors, []);
  console.log('PASS: two-voice notation, isolated demonstration and practice, guided recovery, MIDI loss and blur, keyboard and multi-touch, and timed hold results');
} finally {
  await browser.close();
}
