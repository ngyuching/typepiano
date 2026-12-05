import assert from 'node:assert/strict';
import test from 'node:test';
import { demonstrationNotes, emptyAssessment, expectedNotes, measureAtTick, sightDefaults, summarize, type ImportedScore, type MeasureVisit, type ScoreEvent } from './engine';
import { selectPracticeRange } from './practiceRange';

function sample() {
  const bars = [0, 1, 2, 1, 2, 3];
  const duration = [240, 960, 480, 720];
  const writtenStarts = [0, 240, 1200, 1680];
  let tick = 0;
  const visits: MeasureVisit[] = bars.map((bar, index) => {
    const start = tick;
    tick += duration[bar];
    const midi = 60 + bar;
    const events: ScoreEvent[] = [{
      id: String(index), notationId: String(bar), hand: 'right', bar, tick: start, clef: 'treble',
      duration: duration[bar], notes: [{ midi, letter: 'C', octave: 4, alteration: 0, accidental: '', clef: 'treble', key: 0,
        soundingTicks: bar === 2 ? 960 : duration[bar] }],
    }];
    return { bar, start, end: tick, writtenStart: writtenStarts[bar], beatTicks: 480, barTicks: bar === 2 ? 480 : 960, accents: [0], events };
  });
  return {
    id: 'sample', title: 'Sample', bars: 4, key: 'C', keyCount: 0, meter: '2/4', barTicks: 960, beatTicks: 480,
    totalTicks: tick, groups: [1, 1], events: visits.flatMap(v => v.events), phrases: [], dynamics: [], tempoText: '',
    imported: { xml: {} as XMLDocument, staffHands: ['right'], writtenEvents: visits.slice(0, 3).flatMap(v => v.events), visits },
  } satisfies ImportedScore;
}

test('range uses printed bar positions, rebases playback, and preserves repeats and notation references', () => {
  const original = sample();
  const selected = selectPracticeRange(original, { from: 2, to: 3 });
  assert.deepEqual(selected.imported.visits.map(v => [v.bar, v.start, v.writtenStart]), [
    [1, 0, 240], [2, 960, 1200], [1, 1440, 240], [2, 2400, 1200],
  ]);
  assert.equal(selected.totalTicks, 2880);
  assert.equal(measureAtTick(selected, 1450)?.bar, 1);
  assert.deepEqual(expectedNotes(selected, 'right').map(n => n.eventId), ['1', '2', '3', '4']);
  assert.deepEqual(expectedNotes(selected, 'left'), []);
  assert.equal(selected.imported.writtenEvents, original.imported.writtenEvents);
  assert.equal(selected.imported.xml, original.imported.xml);
  assert.equal(original.imported.visits[1].start, 240);
  assert.deepEqual(summarize(selected, sightDefaults, emptyAssessment(), false).practiceRange, { from: 2, to: 3 });
});

test('selected demonstration clips tones at jumps and the final bar without modifying original notes', () => {
  const original = sample();
  const selected = selectPracticeRange(original, { from: 3, to: 3 });
  assert.equal(selected.barTicks, 480);
  assert.deepEqual(demonstrationNotes(selected, 'both').map(t => [t.tick, t.duration]), [[0, 480], [480, 480]]);
  assert.equal(original.imported.visits[2].events[0].notes[0].soundingTicks, 960);
});

test('full score and invalid or unvisited intervals leave the score unchanged', () => {
  const original = sample();
  for (const range of [undefined, { from: 1, to: 4 }, { from: 3, to: 2 }, { from: 0, to: 2 }, { from: 2, to: 5 }, { from: 1.5, to: 2 }]) {
    assert.equal(selectPracticeRange(original, range), original);
  }
  original.imported.visits = original.imported.visits.filter(v => v.bar !== 3);
  assert.equal(selectPracticeRange(original, { from: 4, to: 4 }), original);
});
