import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { applySettings, openAdvanced, openSightOptions } from './browser-settings.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const JSZip = createRequire(require.resolve('opensheetmusicdisplay'))('jszip');
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : { channel: 'msedge' }) });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.route('https://fonts.googleapis.com/**', route => route.abort());

// A bass-staff pickup leads into a repeated bar with two voices and a partially tied chord.
const pitch = (step, duration, extra = '', ties = '') =>
  `<note>${extra}<pitch><step>${step}</step><octave>3</octave></pitch><duration>${duration}</duration>${ties}<voice>1</voice></note>`;
const tie = type => `<tie type="${type}"/>`;
const xml = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="0" implicit="yes"><attributes><divisions>2</divisions><time><beats>2</beats><beat-type>4</beat-type></time>
  <clef><sign>F</sign><line>4</line></clef></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit>
  <per-minute>144</per-minute></metronome></direction-type><sound tempo="144"/></direction>${pitch('C', 1)}</measure>
  <measure number="1"><barline location="left"><repeat direction="forward"/></barline>
  ${pitch('D', 2, '', tie('start'))}${pitch('F', 2, '<chord/>')}${pitch('D', 2, '', tie('stop'))}${pitch('G', 2, '<chord/>')}
  <backup><duration>4</duration></backup><forward><duration>2</duration></forward>
  <note><pitch><step>B</step><alter>-1</alter><octave>2</octave></pitch><duration>2</duration><voice>2</voice></note>
  <barline location="right"><repeat direction="backward"/></barline></measure>
  <measure number="2"><attributes><time><beats>1</beats><beat-type>4</beat-type></time></attributes>${pitch('C', 2)}</measure></part></score-partwise>`;

const fileInput = page.getByLabel('MusicXML 樂譜檔案');
const button = name => page.getByRole('button', { name, exact: true });
async function upload(name, buffer) {
  await fileInput.setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) });
}
async function rendered(title) {
  await page.waitForFunction(title => {
    const score = document.querySelector('.score-system');
    return document.querySelector('.sight-toolbar strong')?.textContent === title &&
      score?.dataset.renderedExercise && score.dataset.renderedExercise === score.dataset.exerciseId;
  }, title);
}

try {
  await page.goto((process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173/') + '#sight/import');
  await upload('example.xml', xml);
  await rendered('example');
  assert.match(await page.locator('.sight-toolbar').innerText(), /3 小節 · ♩ = 144/);
  const model = await page.evaluate(async xml => {
    const { parseMusicXML } = await import('/src/sight/importMusicXML.ts');
    const { demonstrationNotes } = await import('/src/sight/engine.ts');
    const score = parseMusicXML(xml, 'example.xml');
    return { bars: score.imported.visits.map(v => v.bar), tones: demonstrationNotes(score, 'left').map(t => [t.tick, t.midi, t.duration])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]), length: score.totalTicks };
  }, xml);
  assert.deepEqual(model.bars, [0, 1, 1, 2]);
  assert.equal(model.length, 2640);
  assert.deepEqual(model.tones, [[0,48,240], [240,50,960], [240,53,480], [720,46,480], [720,55,480],
    [1200,50,960], [1200,53,480], [1680,46,480], [1680,55,480], [2160,48,480]]);
  const tempo = await page.evaluate(async xml => {
    const { parseMusicXML } = await import('/src/sight/importMusicXML.ts');
    const marked = xml.replace('<sound tempo="144"/>', '').replace('<beat-unit>quarter</beat-unit>', '<beat-unit>eighth</beat-unit><beat-unit-dot/>');
    return parseMusicXML(marked, 'tempo.xml').imported.initialBpm;
  }, xml);
  assert.equal(tempo, 108);
  await openSightOptions(page);
  const handOptions = await page.getByLabel('聲部').locator('option').evaluateAll(options => options.map(o => [o.value, o.disabled]));
  assert.deepEqual(handOptions, [['both', false], ['right', true], ['left', false]]);
  await page.getByLabel('聲部').selectOption('left');
  await applySettings(page);
  await rendered('example');
  await button('開始練習 →').click();
  await page.locator('.guided-target.guided-left').waitFor();
  await page.locator('.piano-drawer summary').click();
  for (const [, midi] of model.tones) await page.locator(`.screen-piano [data-midi="${midi}"]`).click();
  await page.getByRole('heading', { name: '慢練完成，音符都找到了。' }).waitFor();
  assert.match(await page.locator('.sight-history tbody').textContent(), /example/);

  const range = page.locator('.practice-range');
  await page.getByLabel('由第幾小節').fill('3');
  await page.getByLabel('到第幾小節').fill('2');
  assert.equal(await button('套用範圍').isDisabled(), true);
  await page.getByLabel('由第幾小節').fill('2');
  await button('套用範圍').click();
  await range.getByText('目前：第 2 小節', { exact: false }).waitFor();
  assert.match(await page.locator('.sight-status').innerText(), /0 \/ 8 音/);
  await page.getByRole('tab', { name: '即時生成' }).click();
  await page.getByRole('tab', { name: '匯入 MusicXML' }).click();
  await range.getByText('目前：第 2 小節', { exact: false }).waitFor();
  await button('開始練習 →').click();
  assert.equal(await page.getByLabel('由第幾小節').isDisabled(), true);
  await page.locator('.guided-target.guided-left').waitFor();
  if (await page.locator('.piano-drawer').getAttribute('open') === null) await page.locator('.piano-drawer summary').click();
  for (const [, midi] of model.tones.filter(([tick]) => tick >= 240 && tick < 2160)) {
    await page.locator(`.screen-piano [data-midi="${midi}"]`).click();
  }
  await page.getByRole('heading', { name: '慢練完成，音符都找到了。' }).waitFor();
  assert.match(await page.locator('.sight-result-grid').innerText(), /8 \/ 8/);
  assert.match(await page.locator('.sight-history tbody').textContent(), /example · 第 2 小節/);
  assert.equal(await page.locator('.score-note.missed').count(), 0);
  await button('重練段落 →').click();
  await button('停止').click();
  await button('全曲').click();
  await range.getByText('目前：全曲', { exact: false }).waitFor();
  assert.match(await page.locator('.sight-status').innerText(), /0 \/ 10 音/);

  await upload('broken.xml', '<score-partwise>');
  await page.getByRole('alert').waitFor();
  await rendered('example');
  await upload('broken.mxl', 'not a compressed score');
  await page.getByRole('alert').filter({ hasText: 'MXL' }).waitFor();
  await upload('弱起.xml', Buffer.from('\ufeff' + xml.replace('<sound tempo="144"/>', '<sound tempo="192"/>'), 'utf16le'));
  await rendered('弱起');
  assert.match(await page.locator('.sight-toolbar').innerText(), /♩ = 192/);
  const zip = new JSZip();
  zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="score/main.xml"/></rootfiles></container>');
  zip.file('score/main.xml', xml);
  await upload('compressed.mxl', await zip.generateAsync({ type: 'nodebuffer' }));
  await rendered('compressed');
  assert.match(await page.locator('.import-resume').innerText(), /第 2 小節 · 左手 · 引導慢練/);
  await openSightOptions(page);
  await page.getByLabel('練習方式').selectOption('timed');
  await openAdvanced(page);
  await page.getByLabel('預覽時間').selectOption('0');
  await applySettings(page);
  await button('♫ 示範播放').click();
  await page.getByText('示範結束。', { exact: false }).waitFor();
  await button('開始練習 →').click();
  await page.getByRole('heading', { name: '保持音樂流動，每一拍都在進步。' }).waitFor();
  assert.equal(await page.locator('.sight-result-grid strong').nth(3).innerText(), '10');
  await page.getByLabel('由第幾小節').fill('3');
  await button('套用範圍').click();
  await button('♫ 示範播放').click();
  await page.getByText('示範結束。', { exact: false }).waitFor();
  await button('開始練習 →').click();
  await page.getByRole('heading', { name: '保持音樂流動，每一拍都在進步。' }).waitFor();
  assert.equal(await page.locator('.sight-result-grid strong').nth(3).innerText(), '1');
  assert.equal(await page.locator('.score-note.missed').count(), 1);
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('tab', { name: '即時生成' }).click();
  await page.getByRole('tab', { name: '匯入 MusicXML' }).click();
  await rendered('compressed');
  // A new page loses the File object, but can offer the exact score's saved practice settings.
  await openSightOptions(page);
  await page.getByLabel('聲部').selectOption('left');
  await openAdvanced(page);
  await page.getByLabel('速度 BPM').fill('50');
  await applySettings(page);
  await button('開始練習 →').click();
  await button('停止').click();
  await page.reload();
  await page.getByRole('heading', { name: '選擇練習樂譜' }).waitFor();
  await upload('renamed.musicxml', xml);
  await rendered('renamed');
  const offer = page.locator('.import-resume');
  await offer.waitFor();
  assert.match(await offer.innerText(), /第 3 小節 · 左手 · 跟拍挑戰 · 50 BPM/);
  await range.getByText('目前：全曲', { exact: false }).waitFor(); // No silent apply.
  await page.getByRole('tab', { name: '即時生成' }).click();
  await page.getByRole('tab', { name: '匯入 MusicXML' }).click();
  await button('恢復上次練習設定').click();
  await offer.waitFor({ state: 'hidden' });
  await range.getByText('目前：第 3 小節', { exact: false }).waitFor();
  assert.equal(await page.getByLabel('由第幾小節').inputValue(), '3');
  assert.equal(await page.getByLabel('到第幾小節').inputValue(), '3');
  assert.match(await page.locator('.sight-toolbar').innerText(), /♩ = 50/);
  await openSightOptions(page);
  assert.equal(await page.getByLabel('聲部').inputValue(), 'left');
  assert.equal(await page.getByLabel('練習方式').inputValue(), 'timed');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button('開始練習 →').click();
  await page.getByRole('heading', { name: '保持音樂流動，每一拍都在進步。' }).waitFor();
  assert.equal(await page.locator('.sight-result-grid strong').nth(3).innerText(), '1');
  const previousScoreId = await page.locator('.score-system').getAttribute('data-exercise-id');
  await upload('renamed.musicxml', xml.replace('<step>C</step>', '<step>A</step>'));
  await page.waitForFunction(id => {
    const scoreId = document.querySelector('.score-system')?.dataset.exerciseId;
    return scoreId && scoreId !== id;
  }, previousScoreId);
  await rendered('renamed');
  assert.equal(await offer.count(), 0);
  assert.deepEqual(errors, []);
  console.log('MusicXML and MXL import, practice ranges, pickup, voices, ties, repeats, hand selection, playback, scoring, reload/resume and mobile layout passed.');
} finally {
  await browser.close();
}
