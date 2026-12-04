import { keyAlteration, writtenPitch } from './grades';
import type { Note } from './music';

export type Hand = 'left' | 'right';
export type Hands = Hand | 'both';
export type Texture = 'single' | 'double' | 'multi';
export type Focus = 'mixed' | Exclude<Texture, 'single'>;
export type AttackMode = 'sequential' | 'together';
export const syllabusUrl = 'https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20%26%202026%20Prac%20syllabus%2020240524_access.pdf#page=16';

const keyAdditions = [['C','G','F','Dm','Am'], ['D','Em','Gm'], ['A','Bb','Eb','Bm'], [], ['E','Ab','F#m','Cm'], ['C#m','Fm'], [], ['B','Db']];
export const pianoKeys = keyAdditions.map((_, i) => keyAdditions.slice(0, i + 1).flat());
export const keyInfo: Record<string, [number, string, boolean]> = {
  C: [0,'C',false], G: [1,'G',false], F: [-1,'F',false], Dm: [-1,'D',true], Am: [0,'A',true],
  D: [2,'D',false], Em: [1,'E',true], Gm: [-2,'G',true], A: [3,'A',false], Bb: [-2,'B',false], Eb: [-3,'E',false], Bm: [2,'B',true],
  E: [4,'E',false], Ab: [-4,'A',false], 'F#m': [3,'F',true], Cm: [-3,'C',true], 'C#m': [4,'C',true], Fm: [-4,'F',true], B: [5,'B',false], Db: [-5,'D',false],
};

export const perHandLimit = (grade: number) => grade < 3 ? 1 : grade < 8 ? 2 : 3;
export const minimumGrade = (texture: Texture, hands: Hands) => texture === 'single' ? 1 : texture === 'double' ? (hands === 'both' ? 2 : 3) : hands === 'both' ? 3 : 8;
export const textureLabels = { single: '單音', double: '雙音', multi: '多音' };
export const handLabels = { both: '雙手', left: '左手', right: '右手' };
export const textureAvailable = (texture: Texture, grade: number, hands: Hands) => grade >= minimumGrade(texture, hands);
export const textureHint = (grade: number, hands: Hands) => (['double', 'multi'] as const)
  .filter(texture => !textureAvailable(texture, grade, hands))
  .map(texture => `${hands === 'both' ? '雙手' : '單手'}${textureLabels[texture]}從 Grade ${minimumGrade(texture, hands)} 開始`).join('。');

export function voicingOptions(texture: Texture, grade: number, hands: Hands): [number, number][] {
  if (!textureAvailable(texture, grade, hands)) return [];
  if (texture === 'single') return hands === 'both' ? [[1, 0], [0, 1]] : hands === 'left' ? [[1, 0]] : [[0, 1]];
  if (hands !== 'both') {
    const size = texture === 'double' ? 2 : 3;
    return hands === 'left' ? [[size, 0]] : [[0, size]];
  }
  if (texture === 'double') return grade < 3 ? [[1, 1]] : [[1, 1], [2, 0], [0, 2]];
  if (grade < 5) return [[2, 1], [1, 2]];
  if (grade < 8) return [[2, 2], [2, 1], [1, 2]];
  return [[2, 2], [3, 1], [1, 3], [3, 2], [2, 3], [3, 3]];
}

export function pianoNote(key: string, hand: Hand, degree: number, dominant = false): Note {
  const [keyCount, tonic, minor] = keyInfo[key];
  const absolute = (hand === 'right' ? 4 : 3) * 7 + 'CDEFGAB'.indexOf(tonic) + degree;
  const letter = 'CDEFGAB'[absolute % 7];
  const octave = Math.floor(absolute / 7);
  const alteration = keyAlteration(keyCount, letter) + (minor && dominant && (degree % 7 + 7) % 7 === 6 ? 1 : 0);
  return { midi: writtenPitch(letter, octave, alteration), letter, octave, alteration, accidental: '', clef: hand === 'right' ? 'treble' : 'bass', key: keyCount };
}
