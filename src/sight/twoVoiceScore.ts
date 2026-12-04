import { pianoNote } from '../pianoGrades';
import { expectedNotes, meterInfo, seededRandom, TPQ, type ExpectedNote, type Hand, type PracticeScore, type ScoreEvent, type ScoreVoice } from './engine';

export const twoVoicePatterns = [
  { id: 'upper', label: '上聲部保持' },
  { id: 'lower', label: '下聲部保持' },
  { id: 'alternate', label: '兩部輪流保持' },
] as const;

export type VoicePattern = typeof twoVoicePatterns[number]['id'];
export type VoiceHand = Extract<Hand, 'right' | 'left'>;
export type TwoVoiceNote = ExpectedNote & { voice: ScoreVoice; bar: number; end: number };
export const voiceLabel = (voice: ScoreVoice) => voice === 1 ? '上聲部' : '下聲部';

// Positive values are notes and negative values are rests, in quarter-note beats.
const rhythmicPairs = [
  { held: [4], moving: [1, 1, 1, 1] },
  { held: [2, -0.5, 0.5, 1], moving: [1, 0.5, 0.5, 0.5, 0.5, 1] },
  { held: [2, 2], moving: [0.5, 0.5, 1, 1, 1] },
  { held: [-1, 3], moving: [1, 1, 1, 1] },
  { held: [2, 2], moving: [1, 1, -0.5, 0.5, 1] },
] as const;

const contours = [[0, 1, 2, 3, 2], [3, 2, 1, 0, 1], [0, 2, 1, 2, 3], [2, 1, 2, 3, 2], [1, 0, 1, 2, 1]];

export function generateTwoVoiceScore(hand: VoiceHand, pattern: VoicePattern, seed: number): PracticeScore {
  const rng = seededRandom(seed);
  const draw = (size: number) => Math.floor(rng() * size);
  const meter = '4/4', timing = meterInfo(meter), bars = 4;
  const clef = hand === 'right' ? 'treble' : 'bass';
  const motif = draw(contours.length), firstHolder = draw(2);
  const events: ScoreEvent[] = [];

  for (let bar = 0; bar < bars; bar++) {
    const upperHolds = pattern === 'upper' || (pattern === 'alternate' && (bar + firstHolder) % 2 === 0);
    const rhythm = rhythmicPairs[(draw(rhythmicPairs.length) + bar) % rhythmicPairs.length];
    const anchor = upperHolds ? 4 - draw(2) : draw(2);
    const contour = contours[(motif + (bar % 2 === 0 ? 0 : 1 + draw(contours.length - 1))) % contours.length];
    for (const voice of [1, 2] as const) {
      const holds = (voice === 1) === upperHolds;
      const lengths = holds ? rhythm.held : rhythm.moving;
      let tick = bar * timing.barTicks, motion = 0;
      for (const [index, length] of lengths.entries()) {
        const duration = Math.abs(length) * TPQ;
        // Scale a contour into the keys on the moving voice's side of the held note.
        const low = upperHolds ? 0 : anchor + 1;
        const high = upperHolds ? anchor - 1 : 4;
        const degree = holds ? anchor : low + Math.round(contour[motion % contour.length] * (high - low) / 3);
        const notes = length < 0 ? [] : [pianoNote('C', hand, degree)];
        events.push({ id: `voice-${voice}-${bar}-${index}`, hand, voice, bar, tick, duration, notes, clef });
        if (length > 0) motion++;
        tick += duration;
      }
    }
  }

  return {
    id: `two-voice-${hand}-${pattern}-${seed}`, title: '同手二聲部', key: 'C', keyCount: 0,
    meter, bars, ...timing, totalTicks: bars * timing.barTicks, staffHands: [hand],
    events: events.sort((a, b) => a.tick - b.tick), phrases: [], dynamics: [], tempoText: 'Andante',
  };
}

export function twoVoiceTimeline(score: PracticeScore, voice?: ScoreVoice): TwoVoiceNote[] {
  const events = new Map(score.events.map(event => [event.id, event]));
  return expectedNotes(score, 'both').flatMap(note => {
    const event = events.get(note.eventId)!;
    if (!event.voice || (voice && event.voice !== voice)) return [];
    return [{ ...note, voice: event.voice, bar: event.bar + 1, end: event.tick + event.duration }];
  });
}
