import { keyInfo, pianoKeys, textureAvailable, voicingOptions, type AttackMode, type Hands, type Texture } from '../pianoGrades';
import type { Note } from '../music';
import { writtenVoicing } from '../voicings';

export type ReadingSettings = { grade: number; hands: Hands; texture: Texture; attack: AttackMode; mode: 'standard' | 'infinite'; muted: boolean };
export const readingDefaults: ReadingSettings = { grade: 1, hands: 'both', texture: 'single', attack: 'sequential', mode: 'standard', muted: false };
export type Question = { left: Note[]; right: Note[] };

export function normalizeReading(raw: Partial<ReadingSettings> | null): ReadingSettings {
  const s = { ...readingDefaults, ...raw };
  if (!Number.isInteger(s.grade) || s.grade < 1 || s.grade > 8) s.grade = 1;
  if (s.hands !== 'left' && s.hands !== 'right') s.hands = 'both';
  if ((s.texture !== 'double' && s.texture !== 'multi') || !textureAvailable(s.texture, s.grade, s.hands)) s.texture = 'single';
  if (s.attack !== 'together') s.attack = 'sequential';
  if (s.mode !== 'infinite') s.mode = 'standard';
  s.muted = s.muted === true;
  return s;
}

export function questionPitches(question: Question) {
  return [...question.left, ...question.right].map(note => note.midi);
}

export function makeQuestions(settings: ReadingSettings, key: string, count: number, previous?: Question, random = Math.random): Question[] {
  const options = voicingOptions(settings.texture, settings.grade, settings.hands);
  const handOffset = Number(!!previous?.left.length && !previous.right.length);
  return Array.from({ length: count }, (_, i) => {
    const offset = (i + handOffset) % options.length;
    const [left, right] = settings.texture === 'single' ? options[offset] : options[i % options.length];
    const variant = Math.floor(random() * 840) + i;
    const make = (variation: number) => {
      const root = [0, 3, 4, 5][variation % 4];
      return { left: writtenVoicing(key, 'left', left, settings.grade, variation, root), right: writtenVoicing(key, 'right', right, settings.grade, variation + 2, root) };
    };
    let question = make(variant);
    for (let j = 1; previous && questionPitches(question).join(',') === questionPitches(previous).join(',') && j <= 10; j++) question = make(variant + j);
    previous = question;
    return question;
  });
}

export function createReading(settings: ReadingSettings) {
  const keys = pianoKeys[settings.grade - 1];
  const key = keys[Math.floor(Math.random() * keys.length)];
  return { key, keyCount: keyInfo[key][0], questions: makeQuestions(settings, key, settings.mode === 'standard' ? 30 : 12) };
}
