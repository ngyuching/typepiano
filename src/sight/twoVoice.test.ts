import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyEvent } from '../attacks';
import { pianoNote } from '../pianoGrades';
import { TPQ, type ScoreEvent } from './engine';
import { exerciseMusicXML } from './musicxml';
import { GuidedVoicePractice, TimedVoicePractice } from './twoVoiceAssessment';
import { generateTwoVoiceScore, twoVoicePatterns, twoVoiceTimeline } from './twoVoiceScore';

const { barTicks } = generateTwoVoiceScore('right', 'upper', 0);
const note = (voice: 1 | 2, degree: number, tick: number, duration: number): ScoreEvent => ({
  id: `${voice}-${tick}`, voice, tick, duration, hand: 'right', clef: 'treble', bar: 0,
  notes: [pianoNote('C', 'right', degree)],
});
const fixture = {
  ...generateTwoVoiceScore('right', 'upper', 0),
  bars: 1, totalTicks: barTicks,
  events: [note(1, 4, 0, barTicks), ...[0, 1, 2, 3].map((degree, i) => note(2, degree, i * TPQ, TPQ))],
};
const timeline = twoVoiceTimeline(fixture);
const key = (kind: KeyEvent['kind'], midi: number, id = String(midi)): KeyEvent => ({ kind, midi, id, timestamp: 0, source: 'midi' });

test('both hands and all three patterns generate deterministic, playable counterpoint over 100 seeds', () => {
  for (const hand of ['right', 'left'] as const) {
    for (const { id: pattern } of twoVoicePatterns) {
      const signatures = new Set<string>();
      for (let seed = 0; seed < 100; seed++) {
        const score = generateTwoVoiceScore(hand, pattern, seed);
        const notes = twoVoiceTimeline(score);
        const heldVoices = new Set<number>();
        assert.deepEqual(score, generateTwoVoiceScore(hand, pattern, seed));
        assert.deepEqual(score.staffHands, [hand]);
        assert.equal(score.bars, 4);
        assert.equal(score.key, 'C');
        assert.equal(score.meter, '4/4');
        for (let bar = 0; bar < score.bars; bar++) {
          for (const voice of [1, 2]) {
            let nextTick = bar * barTicks;
            for (const event of score.events.filter(event => event.bar === bar && event.voice === voice)) {
              assert.equal(event.tick, nextTick);
              assert.equal(event.hand, hand);
              assert.ok(event.notes.length <= 1);
              nextTick += event.duration;
            }
            assert.equal(nextTick, (bar + 1) * barTicks);
          }
        }
        const low = hand === 'right' ? 60 : 48;
        let holdCheckpoints = 0;
        for (const attack of notes) {
          assert.ok(attack.midi >= low && attack.midi <= low + 7);
          for (const other of notes.filter(other => other.voice !== attack.voice && other.tick <= attack.tick && other.end > attack.tick)) {
            assert.ok(attack.voice === 1 ? attack.midi > other.midi : attack.midi < other.midi);
            if (other.tick < attack.tick) {
              holdCheckpoints++;
              heldVoices.add(other.voice);
            }
          }
        }
        assert.ok(holdCheckpoints >= 2);
        assert.deepEqual([...heldVoices].sort(), pattern === 'alternate' ? [1, 2] : [pattern === 'upper' ? 1 : 2]);
        signatures.add(JSON.stringify(notes.map(({ voice, midi, tick, end }) => [voice, midi, tick, end])));
      }
      assert.ok(signatures.size >= 90);
    }
  }
});

test('MusicXML encodes two independent clocks and opposite stems on one staff', () => {
  const xml = exerciseMusicXML(fixture);
  assert.match(xml, /<staves>1<\/staves>/);
  assert.match(xml, /<voice>1<\/voice><type>whole<\/type><staff>1<\/staff>/);
  assert.match(xml, /<backup><duration>1920<\/duration><\/backup>/);
  assert.match(xml, /<voice>2<\/voice><type>quarter<\/type><stem>down<\/stem><staff>1<\/staff>/);
  assert.match(exerciseMusicXML(generateTwoVoiceScore('left', 'upper', 0)), /<clef number="1"><sign>F<\/sign>[\s\S]*?<voice>1<\/voice><type>half<\/type><stem>up<\/stem>/);
});

test('guided practice waits for both attacks and lets a held key be repaired at the current checkpoint', () => {
  const practice = new GuidedVoicePractice(timeline);
  practice.input(key('on', 60));
  practice.input(key('off', 60));
  practice.input(key('on', 67));
  assert.equal(practice.step.tick, 0);
  assert.equal(practice.visibleAssessment.matches.length, 1);
  practice.input(key('on', 60));
  assert.equal(practice.step.tick, TPQ);
  practice.input(key('off', 67));
  practice.input(key('on', 62));
  assert.equal(practice.step.tick, TPQ);
  assert.equal(practice.feedback, 'early');
  assert.equal(practice.missingHolds[0].midi, 67);
  practice.input(key('off', 62));
  practice.input(key('on', 67));
  practice.input(key('off', 67));
  assert.equal(practice.earlyReleases.size, 1);
  practice.input(key('on', 67));
  for (const midi of [62, 64, 65]) {
    practice.input(key('on', midi));
    practice.input(key('off', midi));
  }
  assert.equal(practice.step, undefined);
  assert.equal(practice.assessment.matches.length, timeline.length);
  assert.equal(practice.assessment.wrong, 0);
  assert.equal(practice.holdCount, 1);
  assert.equal(new GuidedVoicePractice(twoVoiceTimeline(fixture, 1)).holdCount, 0);
});

test('timed holds use their matched key release and keep onset scores independent', () => {
  const hold = timeline[0];
  const early = new TimedVoicePractice(fixture, timeline, 60);
  early.input(key('on', hold.midi), 0);
  early.input(key('off', hold.midi, 'other-device'), 1);
  assert.equal(early.earlyReleases.size, 0);
  early.input(key('off', hold.midi), 3.879);
  assert.equal(early.heldCount, 0);
  assert.deepEqual([...early.earlyReleases], [hold.id]);
  assert.equal(early.assessment.matches[0].onTime, true);

  const withinTolerance = new TimedVoicePractice(fixture, twoVoiceTimeline(fixture, 1), 60);
  withinTolerance.input(key('on', hold.midi), 0);
  withinTolerance.input(key('off', hold.midi), 3.88);
  assert.equal(withinTolerance.heldCount, 1);
  assert.equal(withinTolerance.earlyReleases.size, 0);

  const missed = new TimedVoicePractice(fixture, timeline, 60);
  assert.equal(missed.heldCount, 0);
  assert.equal(missed.holds.length, 1);
  assert.equal(missed.earlyReleases.size, 0);
});
