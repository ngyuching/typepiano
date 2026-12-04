import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const demoAudio = window.demoAudio = { frequencies: [], cancellations: 0 };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      demoAudio.frequencies.push(Math.round(this.frequency.value));
      return start.apply(this, args);
    };
    const stop = OscillatorNode.prototype.stop;
    OscillatorNode.prototype.stop = function (...args) {
      if (!args.length) demoAudio.cancellations += 1;
      return stop.apply(this, args);
    };
    const port = { id: 'test', state: 'connected', name: 'Test Piano', onmidimessage: null };
    const access = { inputs: new Map([[port.id, port]]), onstatechange: null };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access });
    window.testMidi = {
      send(events) {
        for (const [note, velocity, timestamp] of events) {
          port.onmidimessage?.({ data: [0x90, note, velocity], timeStamp: timestamp });
        }
      },
      connect(on) { port.state = on ? 'connected' : 'disconnected'; access.onstatechange?.(); },
    };
  });
  await page.goto((process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/') + '#notes');
  await page.getByRole('button', { name: /指法練習/ }).click();
  const ready = () => page.waitForFunction(() => !!document.querySelector('.score-system')?.dataset.renderedExercise);
  const progress = value => page.waitForFunction(n => document.querySelector('progress')?.value === n, value);
  const send = events => page.evaluate(events => window.testMidi.send(events), events);
  await ready();
  await mkdir('artifacts', { recursive: true });
  const guide = page.locator('.hanon-guide');
  assert.deepEqual(await guide.locator('dt').allTextContents(), ['練什麼', '怎麼練', '怎樣算彈穩']);
  const guideTitles = new Set();
  for (let study = 1; study <= 10; study++) {
    await page.getByRole('button', { name: '哈農第 ' + study + ' 首', exact: true }).click();
    guideTitles.add(await guide.locator('summary strong').innerText());
    assert.ok((await guide.locator('dd').allTextContents()).every(Boolean));
  }
  assert.equal(guideTitles.size, 10);
  await guide.getByText(/左手上行的 E–F–E–F/).waitFor();
  await guide.locator('summary').click();
  assert.equal(await guide.getAttribute('open'), null);
  await guide.locator('summary').click();
  await page.getByRole('button', { name: '哈農第 1 首', exact: true }).click();
  await ready();
  await page.screenshot({ path: 'artifacts/hanon-desktop.png' });
  await page.getByRole('button', { name: '連接 MIDI' }).click();
  await page.getByText('MIDI 已連接').waitFor();
  await send([[60,90,0],[60,0,1]]);
  await page.getByText(/彈到了 C4/).waitFor();
  await progress(0);
  await send([[48,90,10],[36,90,140],[48,0,141],[36,0,142]]);
  await page.getByText(/起音相隔太久/).waitFor();
  await send([[36,90,150],[48,90,151],[52,90,180],[40,90,182],[36,0,185],[48,0,186],[52,0,187],[40,0,188]]);
  await progress(2);
  const listen = page.getByRole('button', { name: '試聽示範' });
  const stopDemo = page.getByRole('button', { name: '停止播放' });
  await listen.click();
  await page.waitForFunction(() => window.demoAudio.frequencies.length >= 6);
  assert.deepEqual(await page.evaluate(() => window.demoAudio.frequencies.slice(0, 6)), [131, 262, 392, 65, 131, 196]);
  await page.locator('.hanon-cue').getByText('E3', { exact: true }).waitFor();
  await send([[53,90,190],[41,90,191],[53,0,192],[41,0,193]]);
  await progress(2);
  await stopDemo.click();
  await page.waitForFunction(() => window.demoAudio.cancellations > 0);
  await page.locator('.hanon-cue').getByText('F3', { exact: true }).waitFor();
  await send([[53,90,200]]);
  await page.evaluate(() => window.testMidi.connect(false));
  await page.getByText('等待 MIDI 裝置').waitFor();
  await page.evaluate(() => window.testMidi.connect(true));
  await page.getByText('MIDI 已連接').waitFor();
  await send([[41,90,300]]);
  await progress(2);
  await send([[53,90,310],[41,0,320],[53,0,320]]);
  await progress(3);
  await page.getByRole('button', { name: '重練本段' }).click();
  await progress(0);
  await page.getByLabel('練習手別').selectOption('left');
  await ready();
  await send([[36,90,400],[36,0,410]]);
  await progress(1);
  await page.getByLabel('練習手別').selectOption('right');
  await page.getByLabel('練習段落').selectOption('down');
  await page.getByRole('button', { name: '哈農第 10 首', exact: true }).click();
  await ready();
  assert.equal(await page.locator('.hanon-cue strong').innerText(), 'G5');
  await page.evaluate(() => { window.demoAudio.frequencies = []; window.demoAudio.cancellations = 0; });
  await listen.click();
  await page.waitForFunction(() => window.demoAudio.frequencies.length >= 3);
  assert.deepEqual(await page.evaluate(() => window.demoAudio.frequencies.slice(0, 3)), [784, 1568, 2352]);
  await page.getByRole('button', { name: '哈農第 9 首', exact: true }).click();
  await listen.waitFor();
  await page.waitForFunction(() => window.demoAudio.cancellations > 0);
  await page.getByRole('button', { name: '哈農第 10 首', exact: true }).click();
  await ready();
  const start = await page.locator('.score-system-scroll').getAttribute('data-active-system');
  await page.evaluate(async () => {
    const { hanonSteps } = await import('/src/technique/hanon.ts');
    window.testMidi.send(hanonSteps(10, 'down').flatMap(({ right }, i) => [[right,90,i*20],[right,0,i*20+10]]));
  });
  await progress(113);
  await page.getByText('已完成哈農第 10 首下行練習').waitFor();
  assert.notEqual(await page.locator('.score-system-scroll').getAttribute('data-active-system'), start);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('哈農練習曲').selectOption('6');
  await guide.getByText(/5 指反覆回到同一鍵/).waitFor();
  await page.getByRole('button', { name: '重練本段' }).click();
  await ready();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'artifacts/hanon-mobile.png', fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Hanon demonstration and MIDI practice passed on desktop and mobile.');
} finally { await browser.close(); }
