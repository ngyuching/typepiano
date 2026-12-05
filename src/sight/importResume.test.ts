import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sightDefaults, type ImportedScore, type ScoreEvent } from './engine';
import { loadImportResume, saveImportResume, scoreFingerprint } from './importResume';

const score = (fingerprint = 'a'.repeat(64)) => {
  const events: ScoreEvent[] = [0, 1].map(bar => ({
    id: String(bar), hand: 'left', bar, tick: bar * 480, duration: 480, clef: 'bass',
    notes: [{ midi: 48 } as ScoreEvent['notes'][number]],
  }));
  return {
    bars: 2, events, imported: { initialBpm: 150, fingerprint, visits: events.map((event, i) => ({
      bar: i, start: event.tick, end: event.tick + 480, writtenStart: event.tick, events: [event],
      accents: [], beatTicks: 480,
    })) },
  } as unknown as ImportedScore;
};

function memory() {
  let raw: string | null = null;
  return { getItem() { return raw; }, setItem(_key: string, value: string) { raw = value; } };
}

test('fingerprint depends on score text, tolerates newline differences and distinguishes content edits', async () => {
  const a = await scoreFingerprint('<score>\nA</score>');
  assert.match(a ?? '', /^[a-f0-9]{64}$/);
  assert.equal(await scoreFingerprint('\ufeff  <score>\r\nA</score>\r\n'), a);
  assert.notEqual(await scoreFingerprint('<score>\nB</score>'), a);
});

test('stores only settings for the matching score, with range and latest start', () => {
  const m = memory();
  const settings = { ...sightDefaults, mode: 'timed', hands: 'left', bpm: 50, preview: 0 } as const;
  saveImportResume(m, score(), settings, { from: 2, to: 2 });
  assert.deepEqual(loadImportResume(m, score()), {
    mode: 'timed', hands: 'left', bpm: 50, preview: 0, attack: 'sequential', range: { from: 2, to: 2 },
  });
  assert.equal(loadImportResume(m, score('b'.repeat(64))), undefined);
  saveImportResume(m, score(), { ...settings, bpm: 55 });
  assert.equal(loadImportResume(m, score())?.bpm, 55);
  assert.equal(loadImportResume(m, score())?.range, undefined);
  assert.doesNotMatch(m.getItem()!, /metronome|score-partwise|events|title/);
});

test('ignores corrupt settings and avoids overwriting a playable snapshot', () => {
  const m = memory();
  saveImportResume(m, score(), { ...sightDefaults, hands: 'left' });
  saveImportResume(m, score(), { ...sightDefaults, hands: 'right' });
  assert.equal(loadImportResume(m, score())?.hands, 'left');
  m.setItem('', m.getItem()!.replace('"bpm":60', '"bpm":"60"'));
  assert.equal(loadImportResume(m, score()), undefined);
  m.setItem('', '{broken');
  assert.equal(loadImportResume(m, score()), undefined);
});

test('keeps the last 30 distinct scores without evicting the most recent', () => {
  const m = memory();
  for (let i = 0; i < 31; i++) {
    saveImportResume(m, score(i.toString(16).padStart(64, '0')), sightDefaults);
  }
  assert.equal(Object.keys(JSON.parse(m.getItem()!)).length, 30);
  assert.equal(loadImportResume(m, score('0'.repeat(64))), undefined);
  assert.equal(loadImportResume(m, score('1e'.padStart(64, '0')))?.bpm, sightDefaults.bpm);
});
