import { writtenPitch } from '../grades';
import type { Note } from '../music';
import { keyInfo, meterInfo, TPQ, type Hand, type PracticeScore, type ScoreEvent } from './engine';
import { libraryScores, type LibraryScore } from './libraryScores';

export type LibraryPiece = PracticeScore & Pick<LibraryScore, 'title' | 'study' | 'grade'>;

const durations: Record<string, number> = {
  '1': 4 * TPQ, '2.': 3 * TPQ, '2': 2 * TPQ, '4.': 1.5 * TPQ,
  '4': TPQ, '8.': 0.75 * TPQ, '8': TPQ / 2, '16': TPQ / 4,
};

function readPitch(pitch: string, clef: ScoreEvent['clef'], key: number): Note {
  const match = /^([A-G])([b#]?)([0-8])$/.exec(pitch);
  if (!match) throw Error(`Invalid library pitch: ${pitch}`);
  const [, letter, sign, register] = match;
  const octave = Number(register);
  const alteration = sign === '#' ? 1 : sign === 'b' ? -1 : 0;
  return { letter, octave, alteration, accidental: '', midi: writtenPitch(letter, octave, alteration), clef, key };
}

function readStaff(score: LibraryScore, hand: Hand, barTicks: number, keyCount: number): ScoreEvent[] {
  const clef = hand === 'right' ? 'treble' : 'bass';
  const events: ScoreEvent[] = [];
  let tied: ScoreEvent | undefined;
  for (const [bar, measure] of score.measures.entries()) {
    let tick = bar * barTicks;
    const voice = measure[hand === 'right' ? 0 : 1];
    for (const token of voice.split(' ')) {
      const [pitch, length] = token.split('/');
      const wholeBarRest = token === 'R';
      const duration = wholeBarRest ? barTicks : durations[length?.replace(/~$/, '')];
      if (!duration) throw Error(`Invalid duration in ${score.id}: ${token}`);
      const notes = wholeBarRest || pitch === 'r' ? [] : pitch.split('+').map(p => readPitch(p, clef, keyCount));
      const event: ScoreEvent = { id: `${score.id}-${hand}-${tick}`, hand, bar, tick, duration, notes, clef };
      if (wholeBarRest) event.wholeBarRest = true;
      if (tied) {
        if (!notes.length || tied.notes.length !== notes.length || notes.some((n, i) => n.midi !== tied!.notes[i].midi)) {
          throw Error(`Unmatched tie in ${score.id}, measure ${bar + 1}`);
        }
        tied.tieTo = event.id;
        event.tieFrom = tied.id;
      }
      tied = token.endsWith('~') ? event : undefined;
      events.push(event);
      tick += duration;
    }
    if (tick !== (bar + 1) * barTicks) throw Error(`Incomplete measure in ${score.id}: ${hand} ${bar + 1}`);
  }
  if (tied) throw Error(`Unfinished tie in ${score.id}`);
  return events;
}

function readScore(score: LibraryScore): LibraryPiece {
  const { id, title, grade, key, meter, tempoText, study } = score;
  const timing = meterInfo(meter);
  const [keyCount] = keyInfo[key];
  const bars = score.measures.length;
  const events = [...readStaff(score, 'right', timing.barTicks, keyCount), ...readStaff(score, 'left', timing.barTicks, keyCount)];
  events.sort((a, b) => a.tick - b.tick);
  const phrases: PracticeScore['phrases'] = [];
  const dynamics: PracticeScore['dynamics'] = [];
  for (const [hand, firstMeasure, lastMeasure, dynamic] of score.phrases) {
    const sounding = events.filter(e => e.hand === hand && e.bar >= firstMeasure - 1 && e.bar < lastMeasure && e.notes.length);
    const first = sounding[0], last = sounding.at(-1);
    if (!first || !last) throw Error(`Empty phrase in ${id}`);
    if (first !== last) phrases.push({ hand, from: first.id, to: last.id });
    if (dynamic) dynamics.push({ eventId: first.id, value: dynamic });
  }
  return { id: 'library-' + id, title, study, grade, key, keyCount, meter, tempoText, bars, ...timing,
    totalTicks: bars * timing.barTicks, events, phrases, dynamics };
}

export const libraryPieces = libraryScores.map(readScore);
export const libraryById = new Map(libraryPieces.map(piece => [piece.id, piece]));
