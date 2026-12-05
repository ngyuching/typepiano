import type { ImportedScore, MeasureVisit } from './engine';

/** One-based positions in the printed score, including any pickup. */
export type PracticeRange = { from: number; to: number };

export function rangeLabel({ from, to }: PracticeRange) {
  return from === to ? `第 ${from} 小節` : `第 ${from}–${to} 小節`;
}

export function selectPracticeRange(score: ImportedScore, range?: PracticeRange): ImportedScore {
  if (!range || !Number.isInteger(range.from) || !Number.isInteger(range.to) ||
      range.from < 1 || range.to > score.bars || range.from > range.to ||
      (range.from === 1 && range.to === score.bars)) return score;

  const selected = score.imported.visits.filter(visit => visit.bar + 1 >= range.from && visit.bar + 1 <= range.to);
  if (!selected.length) return score;
  const visits: MeasureVisit[] = [];
  let totalTicks = 0;
  // Keep the repeat order. Clip sustained notes at the range boundary or a jump.
  const segmentEnds: number[] = [];
  for (let i = selected.length - 1; i >= 0; i--) {
    const v = selected[i], next = selected[i + 1];
    segmentEnds[i] = next?.start === v.end && next.bar === v.bar + 1 ? segmentEnds[i + 1] : v.end;
  }
  for (const [index, visit] of selected.entries()) {
    const start = totalTicks;
    totalTicks += visit.end - visit.start;
    visits.push({ ...visit, start, end: totalTicks, events: visit.events.map(event => ({
      ...event,
      tick: start + event.tick - visit.start,
      notes: event.notes.map(note => ({
        ...note,
        soundingTicks: Math.min(note.soundingTicks ?? event.duration, segmentEnds[index] - event.tick),
      })),
    })) });
  }
  return {
    ...score, practiceRange: range, barTicks: selected[0].barTicks ?? score.barTicks, totalTicks,
    events: visits.flatMap(visit => visit.events), imported: { ...score.imported, visits },
  };
}
