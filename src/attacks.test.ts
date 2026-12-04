import test from 'node:test';
import assert from 'node:assert/strict';
import { HeldKeys, type KeyEvent } from './attacks';
import { perHandLimit, textureAvailable, type Hands, type Texture } from './pianoGrades';
import { makeQuestions, questionPitches, readingDefaults } from './reading/model';
import { expectedNotes, generateExercise, sightDefaults, sightProfiles } from './sight/engine';

const event = (midi: number, timestamp: number, kind: KeyEvent['kind'] = 'on', id = String(midi)): KeyEvent => ({ kind, midi, timestamp, id, source: 'midi' });

test('together requires exact octaves, overlapping presses and a 120ms attack window', () => {
  const keys = new HeldKeys();
  keys.apply(event(48, 0));
  assert.equal(keys.evaluate([60, 64]), 'wrong');
  keys.apply(event(60, 15));
  assert.equal(keys.evaluate([60, 64]), 'retry');
  keys.clear();
  keys.apply(event(60, 10));
  keys.apply(event(60, 20, 'off'));
  keys.apply(event(64, 30));
  assert.equal(keys.evaluate([60, 64]), 'waiting');
  keys.apply(event(60, 150));
  assert.equal(keys.evaluate([60, 64]), 'correct');
  keys.clear();
  keys.apply(event(60, 10));
  keys.apply(event(64, 131));
  assert.equal(keys.evaluate([60, 64]), 'late');
});

test('together rejects an extra key and requires new attacks after advancing', () => {
  const keys = new HeldKeys();
  keys.apply(event(60, 0));
  keys.apply(event(65, 5));
  assert.equal(keys.evaluate([60, 64]), 'wrong');
  keys.apply(event(64, 15));
  assert.equal(keys.evaluate([60, 64]), 'retry');
  keys.clear();
  keys.apply(event(60, 20));
  keys.apply(event(64, 25));
  assert.equal(keys.evaluate([60, 64]), 'correct');
  keys.next();
  assert.equal(keys.apply(event(60, 35)), false);
  keys.apply(event(64, 40, 'off'));
  keys.apply(event(67, 45));
  assert.equal(keys.evaluate([60, 67]), 'wrong');
  keys.apply(event(60, 50, 'off'));
  keys.apply(event(67, 50, 'off'));
  keys.apply(event(60, 55));
  keys.apply(event(67, 60));
  assert.equal(keys.evaluate([60, 67]), 'correct');
});

const hands: Hands[] = ['both', 'left', 'right'];
const textures: Texture[] = ['single', 'double', 'multi'];
test('graded questions do not cross hands and respect each grade and texture', () => {
  for (const { grade, keys } of sightProfiles) for (const hand of hands) for (const texture of textures) {
    if (!textureAvailable(texture, grade, hand)) continue;
    for (const key of keys) {
      const questions = makeQuestions({ ...readingDefaults, grade, hands: hand, texture }, key, 30);
      for (const question of questions) {
        const pitches = questionPitches(question);
        assert.equal(new Set(pitches).size, pitches.length);
        assert.ok(question.left.length <= perHandLimit(grade) && question.right.length <= perHandLimit(grade));
        assert.ok(question.left.every(left => question.right.every(right => left.midi < right.midi)));
        assert.ok(question.left.every(note => note.midi >= 36) && question.right.every(note => note.midi <= 96));
        assert.ok(texture === 'multi' ? pitches.length >= 3 : pitches.length === (texture === 'single' ? 1 : 2));
      }
      if (grade === 1 && hand === 'both') assert.ok(questions.every((question, i) => i % 2 === 0 ? question.left.length === 1 : question.right.length === 1));
      if (grade >= 5 && hand === 'both' && texture === 'multi') assert.ok(questions.some(q => q.left.length === 2 && q.right.length === 2));
    }
  }
});

test('focused exercises supply four targets across every four bars for the selected hands', () => {
  for (const profile of sightProfiles) for (const part of hands) for (const focus of ['double', 'multi'] as const) {
    if (!textureAvailable(focus, profile.grade, part)) continue;
    for (const meter of profile.meters) for (const key of [profile.keys[0], profile.keys.at(-1)!]) for (const short of [false, true]) {
      const exercise = generateExercise({ ...sightDefaults, grade: profile.grade, hands: part, focus, short }, 29, { meter, key });
      const attacks = new Map<number, number[]>();
      for (const note of expectedNotes(exercise, part)) attacks.set(note.tick, [...(attacks.get(note.tick) ?? []), note.midi]);
      const targets = [...attacks].filter(([, pitches]) => focus === 'double' ? pitches.length === 2 : pitches.length >= 3);
      for (let bar = 0; bar <= exercise.bars - 4; bar++) {
        const span = targets.map(([tick]) => Math.floor(tick / exercise.barTicks)).filter(index => index >= bar && index < bar + 4);
        assert.ok(span.length >= 4 && new Set(span).size >= 2, exercise.id + ' bar ' + bar);
      }
      for (const note of exercise.events) {
        assert.ok(note.notes.length <= profile.chordSize);
        if (note.hand === 'right') for (const left of exercise.events.filter(other => other.hand === 'left' && other.tick < note.tick + note.duration && note.tick < other.tick + other.duration)) {
          assert.ok(left.notes.every(low => note.notes.every(high => low.midi < high.midi)), exercise.id);
        }
      }
    }
  }
});
