import { expectedNotes, sightTempoRange, type ImportedScore, type SightReadingSettings } from './engine';
import { selectPracticeRange, type PracticeRange } from './practiceRange';

const storageKey = 'note-garden-import-resume-v1';
const maxScores = 30;
const isFingerprint = (value: string) => /^[a-f0-9]{64}$/.test(value);
type ResumeStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type ImportResume = Pick<SightReadingSettings, 'mode' | 'hands' | 'bpm' | 'attack' | 'preview'> & {
  range?: PracticeRange;
};

/** Identify the extracted score text, not the title, filename or zip metadata. */
export async function scoreFingerprint(xml: string) {
  try {
    const text = xml.trim().replace(/\r\n?/g, '\n');
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { return undefined; } // Import still works without Web Crypto.
}

function records(storage: ResumeStorage): [string, unknown][] {
  try {
    const value: unknown = JSON.parse(storage.getItem(storageKey) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value).filter(([key]) => isFingerprint(key))
      : [];
  } catch { return []; }
}

function validate(score: ImportedScore, value: unknown): ImportResume | undefined {
  if (!value || typeof value !== 'object') return;
  const { mode, hands, bpm, attack, preview, range } = value as ImportResume;
  const { min, max } = sightTempoRange(score.imported.initialBpm);
  if ((mode !== 'slow' && mode !== 'timed') || (hands !== 'both' && hands !== 'left' && hands !== 'right') ||
      !Number.isInteger(bpm) || bpm < min || bpm > max || (attack !== 'together' && attack !== 'sequential') ||
      ![0, 15, 30, 60].includes(preview)) return;
  if (range !== undefined && (!range || !Number.isInteger(range.from) || !Number.isInteger(range.to) ||
      range.from < 1 || range.from > range.to || range.to > score.bars)) return;
  const selected = selectPracticeRange(score, range);
  if ((range && selected === score && (range.from !== 1 || range.to !== score.bars)) ||
      !expectedNotes(selected, hands).length) return;
  return { mode, hands, bpm, attack, preview, range: selected.practiceRange };
}

export function loadImportResume(storage: ResumeStorage, score: ImportedScore) {
  const key = score.imported.fingerprint;
  if (key) return validate(score, records(storage).find(([fingerprint]) => key === fingerprint)?.[1]);
}

export function saveImportResume(storage: ResumeStorage, score: ImportedScore, settings: SightReadingSettings, range?: PracticeRange) {
  const key = score.imported.fingerprint;
  if (!key || !isFingerprint(key)) return;
  const value = validate(score, { ...settings, range });
  if (!value) return;
  const previous = records(storage).filter(([fingerprint]) => fingerprint !== key);
  storage.setItem(storageKey, JSON.stringify(Object.fromEntries([[key, value], ...previous.slice(0, maxScores - 1)])));
}
