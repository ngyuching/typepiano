import test from 'node:test';
import assert from 'node:assert/strict';
import { collect, createRound, defaultSettings, emptyAttempt, isComplete, makeChord, normalizeSettings, qualities, roots, summarize } from './model';

test('all 84 root-position chords have correct pitches and degree spelling', () => {
  const naturals: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  for (let root = 0; root < roots.length; root++) for (const quality of qualities) {
    const chord = makeChord(root, quality.id);
    assert.deepEqual(chord.notes.map(n => n.midi), quality.intervals.map(i => 60 + roots[root][2] + i));
    chord.notes.forEach((note, index) => {
      const match = /^([A-G])(𝄫|♭|♯|𝄪)?([45])$/u.exec(note.name)!;
      assert.ok(match, note.name);
      assert.equal(match[1], 'CDEFGAB'[(roots[root][1] + index * 2) % 7]);
      const offset = ({ '𝄫': -2, '♭': -1, '♯': 1, '𝄪': 2 } as Record<string, number>)[match[2]] || 0;
      assert.equal(naturals[match[1]] + (+match[3] + 1) * 12 + offset, note.midi);
      assert.ok(note.midi >= 60 && note.midi <= 83);
    });
  }
  assert.deepEqual(makeChord(6, 'diminished').notes.map(n => n.name), ['G♭4', 'B𝄫4', 'D𝄫5']);
  assert.deepEqual(makeChord(11, 'augmented').notes.map(n => n.name), ['B4', 'D♯5', 'F𝄪5']);
  assert.deepEqual(makeChord(1, 'major7').notes.map(n => n.name), ['D♭4', 'F4', 'A♭4', 'C5']);
});
test('collect in any order; exact octave, duplicates, errors, and completion lock', () => {
  const chord = makeChord(0, 'major'); let a = emptyAttempt();
  a = collect(chord, a, 72); assert.equal(a.errors, 1);
  a = collect(chord, a, 67); const previous = a;
  assert.equal(collect(chord, a, 67), previous);
  a = collect(chord, a, 60); assert.equal(isComplete(chord, a), false);
  a = collect(chord, a, 64); assert.equal(isComplete(chord, a), true);
  assert.equal(collect(chord, a, 61), a);
});
test('assistance and mistakes exclude first-correct; summary counts assisted questions once', () => {
  assert.deepEqual(summarize([{ ...emptyAttempt(), assisted: true }, { ...emptyAttempt(), errors: 2 }, emptyAttempt(), emptyAttempt()]), { firstRate: 50, errors: 2, assisted: 1 });
  assert.deepEqual(summarize([]), { firstRate: 0, errors: 0, assisted: 0 });
});
test('rounds respect selected pool, avoid adjacent repeats and allow singleton pools', () => {
  const round = createRound(defaultSettings);
  assert.equal(round.length, 10);
  round.forEach((chord, i) => { assert.ok(defaultSettings.roots.includes(chord.root)); assert.ok(defaultSettings.qualities.includes(chord.quality)); if (i) assert.notEqual(chord.symbol, round[i - 1].symbol); });
  assert.ok(createRound({ roots: [1], qualities: ['minor7'], muted: false }).every(c => c.symbol === 'D♭m7'));
  assert.deepEqual(normalizeSettings({ roots: [-1, 20], qualities: [], muted: 'yes' as never }), defaultSettings);
  assert.deepEqual(normalizeSettings({ roots: [1, 1], qualities: ['minor7', 'bad'] as never }), { roots: [1], qualities: ['minor7'], muted: false });
});
