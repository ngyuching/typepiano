import test from 'node:test';
import assert from 'node:assert/strict';
import { writtenPitch } from '../grades';
import { assessInput, emptyAssessment, expectedNotes, secondsPerTick, sightDefaults, sightProfiles, slowInput, summarize } from './engine';
import { libraryById, libraryPieces } from './library';
import { exerciseMusicXML } from './musicxml';
import { nextGuidedGroup } from './guided';

test('the library contains distinct complete two-staff scores within each grade', () => {
  assert.equal(libraryById.size, libraryPieces.length);
  assert.deepEqual([1, 2, 3, 4].map(grade => libraryPieces.filter(piece => piece.grade === grade).length), [4, 12, 4, 4]);
  const melodies = new Set<string>();
  for (const piece of libraryPieces) {
    const profile = sightProfiles[piece.grade - 1];
    assert.ok(profile.keys.includes(piece.key) && profile.meters.includes(piece.meter), piece.title);
    assert.equal(piece.bars, profile.bars);
    const melody = expectedNotes(piece, 'right');
    const contour = melody.map((note, i) => [note.tick, i ? note.midi - melody[i - 1].midi : 0]);
    assert.ok(!melodies.has(JSON.stringify(contour)), piece.title);
    melodies.add(JSON.stringify(contour));
    for (const hand of ['left', 'right'] as const) {
      const staff = piece.events.filter(e => e.hand === hand);
      const positions: number[] = [];
      for (let bar = 0; bar < piece.bars; bar++) {
        let tick = bar * piece.barTicks;
        for (const e of staff.filter(e => e.bar === bar)) {
          assert.equal(e.tick, tick);
          tick += e.duration;
          assert.ok(e.notes.length <= profile.chordSize);
          if (piece.grade === 1 && !e.wholeBarRest) assert.ok([240, 480, 960, 1440].includes(e.duration));
          if (piece.grade === 2) assert.ok(e.duration >= 240);
          for (const n of e.notes) {
            assert.equal(n.midi, writtenPitch(n.letter, n.octave, n.alteration!));
            assert.ok(n.midi >= 36 && n.midi <= 108);
            positions.push(n.octave * 7 + 'CDEFGAB'.indexOf(n.letter));
          }
          if (e.notes.length > 1) assert.ok(e.notes.at(-1)!.midi - e.notes[0].midi <= 12);
        }
        assert.equal(tick, (bar + 1) * piece.barTicks);
      }
      assert.ok(positions.length);
      if (piece.grade <= 2) assert.ok(Math.max(...positions) - Math.min(...positions) <= 4, piece.title);
    }
    const sounding = piece.events.filter(e => e.notes.length);
    let handsTogether = false;
    for (const r of sounding.filter(e => e.hand === 'right')) {
      for (const l of sounding.filter(e => e.hand === 'left' && e.tick < r.tick + r.duration && e.tick + e.duration > r.tick)) {
        handsTogether = true;
        assert.ok(l.notes.at(-1)!.midi < r.notes[0].midi, piece.title);
      }
    }
    assert.equal(handsTogether, piece.grade > 1, piece.title);
  }
});

test('fixed scores engrave and use the same playable onsets for guided and timed practice', () => {
  for (const piece of libraryPieces) {
    const xml = exerciseMusicXML(piece);
    assert.ok(xml.includes(`<work-title>${piece.title}</work-title>`));
    assert.equal(xml.match(/<measure number=/g)?.length, piece.bars);
    assert.ok(!xml.includes('undefined'));
    const ids = new Map(piece.events.map(e => [e.id, e]));
    assert.equal(ids.size, piece.events.length);
    for (const e of piece.events.filter(e => e.tieFrom)) {
      const previous = ids.get(e.tieFrom!)!;
      assert.equal(previous.tieTo, e.id);
      assert.equal(previous.tick + previous.duration, e.tick);
      assert.deepEqual(previous.notes.map(n => n.midi), e.notes.map(n => n.midi));
    }
    for (const hands of ['both', 'left', 'right'] as const) {
      const notes = expectedNotes(piece, hands);
      let guided = emptyAssessment(), timed = emptyAssessment();
      for (const n of notes) {
        assert.ok(!ids.get(n.eventId)!.tieFrom);
        guided = slowInput(notes, guided, n.midi);
        timed = assessInput(notes, timed, n.midi, n.tick * secondsPerTick(piece, 60), piece, 60);
      }
      assert.equal(nextGuidedGroup(piece, hands, guided), null);
      assert.equal(guided.matches.length, notes.length);
      const result = summarize(piece, { ...sightDefaults, hands, mode: 'timed' }, timed, false);
      assert.deepEqual([result.exerciseId, result.pitchScore, result.rhythmScore], [piece.id, 100, 100]);
    }
  }
});
