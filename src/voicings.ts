import { keyInfo, pianoNote, type Hand } from './pianoGrades';
import { keyAlteration, symbolFor, writtenPitch } from './grades';

export function harmonicVoicing(key: string, hand: Hand, root: number, size: number, anchor: number, variant: number, dominant = false) {
  if (!size) return [];
  const start = hand === 'left' ? -7 : 0;
  const end = hand === 'left' ? 4 : 14;
  const tones = Array.from({ length: end - start + 1 }, (_, i) => i + start).filter(d => [0, 2, 4].includes((d - root + 14) % 7));
  const candidates = tones.slice(0, tones.length - size + 1).map((_, i) => tones.slice(i, i + size))
    .sort((a, b) => Math.abs(a[0] - anchor) - Math.abs(b[0] - anchor));
  return candidates[variant % Math.min(candidates.length, 2)].map(degree => pianoNote(key, hand, degree, dominant));
}

export function writtenVoicing(key: string, hand: Hand, size: number, grade: number, variation: number, root: number) {
  if (!size) return [];
  const anchor = grade < 3 ? variation % 5 : hand === 'left' ? -4 + variation % 5 : variation % 7;
  const notes = size < 3
    ? Array.from({ length: size }, (_, i) => pianoNote(key, hand, anchor + i * (2 + variation % Math.max(1, Math.min(grade - 1, 4)))))
    : harmonicVoicing(key, hand, root, size, anchor, variation, root === 4);
  if (grade >= 4 && variation % 4 === 0) {
    const note = notes.at(-1)!;
    note.alteration = note.alteration === 0 ? (variation % 8 ? -1 : 1) : 0;
    note.midi = writtenPitch(note.letter, note.octave, note.alteration);
  }
  const highLeft = hand === 'left' && grade >= 6 && notes[0].midi >= 55 && variation % 7 === 0;
  return notes.map(note => ({ ...note, clef: highLeft ? 'treble' as const : note.clef,
    accidental: note.alteration === keyAlteration(keyInfo[key][0], note.letter) ? '' as const : symbolFor(note.alteration!) }));
}
