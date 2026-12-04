import { spell } from '../music';
import type { PracticeScore, ScoreEvent } from '../sight/engine';
import type { Stroke } from './hanon';

export const hanonNoteTicks = 120;

export function hanonScore(id: string, steps: Stroke[]): PracticeScore {
  const firstBar = steps[0].bar;
  const bars = steps[steps.length - 1].bar - firstBar + 1;
  const events: ScoreEvent[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const strokes = steps.slice(bar * 8, bar * 8 + 8);
    for (const hand of ['right', 'left'] as const) {
      const mean = strokes.reduce((sum, step) => sum + step[hand], 0) / strokes.length;
      const clef = mean >= 60 ? 'treble' : 'bass';
      strokes.forEach((step, i) => {
        const index = bar * 8 + i;
        events.push({ id: hand + '-' + index, hand, bar, tick: index * hanonNoteTicks, duration: strokes.length === 1 ? 960 : hanonNoteTicks,
          notes: [{ ...spell(step[hand], clef), finger: step.finger[hand] }], clef });
      });
    }
  }
  return { id, key: 'C', keyCount: 0, meter: '2/4', bars, barTicks: 960, totalTicks: bars * 960, beatTicks: 480,
    groups: [1, 1], events, phrases: [], dynamics: [], tempoText: '', title: '哈農指法練習' };
}
