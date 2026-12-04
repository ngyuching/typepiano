import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { exerciseMusicXML } from '../sight/musicxml';
import { hanonSteps, studies } from './hanon';
import { hanonScore } from './score';

// Computed independently from the two sounding pitches at each onset of the
// Mutopia reference MIDI files, sorted bass first after merging their tracks.
const reference = ['bcdccecc199eda80', 'a15fb74a5cb46d99', '3b016cb0c7fd35d1', 'f58bf183d18eb2cd',
  '9aa8c6fd63cae6c0', '4a8a47f81cce45d0', '7e5270d527081372', 'f05a4e8debc3b016', 'cca2f1b7050579cc', 'f19686809bbb96ef'];

test('all ten Hanon studies agree with their reference performance through the final note', () => {
  assert.equal(studies.length, reference.length);
  for (let n = 1; n <= studies.length; n++) {
    const steps = hanonSteps(n, 'full');
    const bytes = Buffer.from(steps.flatMap(step => [step.left, step.right]));
    assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0, 16), reference[n - 1], 'study ' + n);
    const up = hanonSteps(n, 'up');
    assert.equal(up.length, 112);
    assert.deepEqual([...up, ...hanonSteps(n, 'down')], steps);
    assert.ok(steps.every(s => [s.finger.right, s.finger.left].every(f => Number.isInteger(f) && f >= 1 && f <= 5)));
    const score = hanonScore(String(n), steps);
    assert.equal(score.events.at(-1)!.duration, 960);
    assert.equal(score.events.at(-1)!.tick + 960, score.totalTicks);
    const xml = exerciseMusicXML(score);
    assert.equal(xml.match(/<fingering /g)?.length, steps.length * 2);
  }
});
