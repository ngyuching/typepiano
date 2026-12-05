import assert from 'node:assert/strict';
import test from 'node:test';
import type { PerformanceResult } from './engine';
import { libraryPieces } from './library';
import { addLibraryResult, loadLibraryProgress, nextPracticeStep, nextUnfinishedPiece, progressLabel } from './libraryProgress';

const grade = libraryPieces.filter(piece => piece.grade === 2);
const [first, second, third] = grade;
const round = (changes: Partial<PerformanceResult> = {}): PerformanceResult => ({
  id: 'run', exerciseId: first.id, grade: first.grade, mode: 'slow', hands: 'both', bpm: 60, completedAt: '',
  listened: false, expected: 20, matched: 20, missed: 0, extras: 0, wrong: 0, pitchScore: 100,
  rhythmScore: null, hintedGroups: 0, ...changes,
});

test('guided milestones go from right hand to left hand, both hands, then timed', () => {
  const right = addLibraryResult({}, round({ hands: 'right' }));
  assert.equal(nextPracticeStep(undefined)?.hands, 'right');
  assert.equal(progressLabel(right[first.id]), '右手慢練完成');
  assert.equal(nextPracticeStep(right[first.id])?.hands, 'left');
  const bothSeparately = addLibraryResult(right, round({ hands: 'left' }));
  assert.equal(nextPracticeStep(bothSeparately[first.id])?.hands, 'both');
  const bothTogether = addLibraryResult(bothSeparately, round());
  assert.equal(nextPracticeStep(bothTogether[first.id])?.mode, 'timed');
});

test('ambiguous old hint metadata, assisted play, mistakes, and single-hand timed do not advance combined goals', () => {
  for (const overrides of [{ hintedGroups: undefined }, { hintedGroups: 1 }, { wrong: 1 }, { matched: 19 },
    { mode: 'timed', hands: 'left', rhythmScore: 100 }] as const) {
    assert.deepEqual(addLibraryResult({}, round(overrides))[first.id], { tried: true });
  }
  assert.deepEqual(addLibraryResult({}, round({ exerciseId: 'import-x' })), {});
  assert.deepEqual(addLibraryResult({}, round({ matched: 0, wrong: 0 })), {});
});

test('timed goal requires both thresholds together and survives later scores', () => {
  const near = addLibraryResult({}, round({ mode: 'timed', pitchScore: 90, rhythmScore: 79 }));
  assert.equal(near[first.id].timed, undefined);
  const reached = addLibraryResult(near, round({ mode: 'timed', pitchScore: 90, rhythmScore: 80 }));
  assert.equal(progressLabel(reached[first.id]), '雙手跟拍達標');
  assert.equal(nextPracticeStep(reached[first.id]), undefined);
  assert.equal(addLibraryResult(reached, round({ mode: 'timed', pitchScore: 75, rhythmScore: 90 })), reached);
});

test('saved progress survives an empty history and merges existing recent results without downgrading', () => {
  const saved = JSON.stringify({ [first.id]: { tried: true, timed: true }, [second.id]: { guided: 'bad' }, other: { timed: true } });
  assert.deepEqual(loadLibraryProgress(saved, []), { [first.id]: { tried: true, timed: true } });
  assert.deepEqual(loadLibraryProgress(saved, [round({ exerciseId: second.id })]), {
    [first.id]: { tried: true, timed: true }, [second.id]: { tried: true, guided: true },
  });
  assert.deepEqual(loadLibraryProgress('{broken', [round()]), { [first.id]: { tried: true, guided: true } });
});

test('next piece skips mastered pieces in the same grade and wraps', () => {
  assert.equal(nextUnfinishedPiece(grade, first, { [second.id]: { timed: true } })?.id, third.id);
  assert.equal(nextUnfinishedPiece(grade, grade.at(-1)!, {})?.id, first.id);
  assert.equal(nextUnfinishedPiece(grade, first, Object.fromEntries(grade.map(p => [p.id, { timed: true }]))), undefined);
});
