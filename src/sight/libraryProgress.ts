import type { PerformanceResult, SightReadingSettings } from './engine';
import { libraryById, type LibraryPiece } from './library';

export const libraryProgressKey = 'note-garden-library-progress-v1';
export const timedGoal = { pitch: 90, rhythm: 80 };
const flags = ['tried', 'right', 'left', 'guided', 'timed'] as const;
type Flag = typeof flags[number];
export type PieceProgress = Partial<Record<Flag, true>>;
export type LibraryProgress = Record<string, PieceProgress>;

export function addLibraryResult(progress: LibraryProgress, result: PerformanceResult): LibraryProgress {
  if (!libraryById.has(result.exerciseId) || !Number.isFinite(result.expected) || result.expected <= 0 ||
      !(result.matched > 0 || result.wrong > 0)) return progress;
  const previous = progress[result.exerciseId];
  const next: PieceProgress = { ...previous, tried: true };
  if (result.mode === 'slow' && result.matched === result.expected && result.wrong === 0 && result.hintedGroups === 0) {
    if (result.hands === 'both') next.guided = true;
    else if (result.hands === 'right' || result.hands === 'left') next[result.hands] = true;
  }
  if (result.mode === 'timed' && result.hands === 'both' &&
      result.pitchScore >= timedGoal.pitch && (result.rhythmScore ?? 0) >= timedGoal.rhythm) next.timed = true;
  if (flags.every(flag => previous?.[flag] === next[flag])) return progress;
  return { ...progress, [result.exerciseId]: next };
}

export function loadLibraryProgress(raw: string | null, history: PerformanceResult[]) {
  const progress: LibraryProgress = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? 'null');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [id, value] of Object.entries(parsed)) {
        if (!libraryById.has(id) || !value || typeof value !== 'object') continue;
        const entry: PieceProgress = {};
        for (const flag of flags) if (value[flag] === true) entry[flag] = true;
        if (flags.some(flag => entry[flag])) progress[id] = entry;
      }
    }
  } catch { /* Recover from recent results if saved progress is unavailable. */ }
  return history.reduce(addLibraryResult, progress);
}

export function progressLabel(value?: PieceProgress) {
  if (value?.timed) return '雙手跟拍達標';
  if (value?.guided) return '雙手慢練完成';
  if (value?.right && value.left) return '分手慢練完成';
  if (value?.right) return '右手慢練完成';
  if (value?.left) return '左手慢練完成';
  return value?.tried ? '練習中' : '未開始';
}

type Recommendation = { mode: SightReadingSettings['mode']; hands: SightReadingSettings['hands']; label: string };
export function nextPracticeStep(value?: PieceProgress): Recommendation | undefined {
  if (value?.timed) return;
  if (value?.guided) return { mode: 'timed', hands: 'both', label: '試雙手跟拍，先用舒服嘅速度' };
  if (!value?.right) return { mode: 'slow', hands: 'right', label: '先用右手慢練，不用追拍' };
  if (!value.left) return { mode: 'slow', hands: 'left', label: '換左手慢練，不用追拍' };
  return { mode: 'slow', hands: 'both', label: '合手慢練，先保持音符正確' };
}

export function nextUnfinishedPiece(pieces: readonly LibraryPiece[], current: LibraryPiece, progress: LibraryProgress) {
  const index = pieces.findIndex(piece => piece.id === current.id);
  return (index < 0 ? pieces : [...pieces.slice(index + 1), ...pieces.slice(0, index)]).find(piece => !progress[piece.id]?.timed);
}
