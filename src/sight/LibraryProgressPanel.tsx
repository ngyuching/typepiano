import type { SightReadingSettings } from './engine';
import type { LibraryPiece } from './library';
import { nextPracticeStep, nextUnfinishedPiece, progressLabel, timedGoal, type LibraryProgress as Progress } from './libraryProgress';

export function LibraryProgress({ piece, gradePieces, progress, settings, locked, onSettings, onPiece }: {
  piece: LibraryPiece; gradePieces: LibraryPiece[]; progress: Progress; settings: SightReadingSettings; locked: boolean;
  onSettings: (value: SightReadingSettings) => void; onPiece: (piece: LibraryPiece) => void;
}) {
  const state = progress[piece.id];
  const completed = gradePieces.filter(item => progress[item.id]?.timed).length;
  const step = nextPracticeStep(state);
  const next = !step ? nextUnfinishedPiece(gradePieces, piece, progress) : undefined;
  return <section className="library-progress" aria-label="練習進度">
    <div role="status">
      <strong>Grade {piece.grade} · {completed} / {gradePieces.length} 首跟拍達標</strong>
      <span>本曲：{progressLabel(state)}</span>
    </div>
    <p>{step ? `下一步：${step.label}。` : next ? `下一步：試試〈${next.title}〉。` : '本級曲目都已達標，可以溫習或試下一級。'}</p>
    {step && (step.mode !== settings.mode || step.hands !== settings.hands) &&
      <button type="button" disabled={locked} onClick={() => onSettings({ ...settings, mode: step.mode, hands: step.hands })}>套用建議設定</button>}
    {next && <button type="button" disabled={locked} onClick={() => onPiece(next)}>前往建議曲目</button>}
    <details><summary>點樣計進度？</summary>
      <p>慢練目標：完成所有音符、無錯音、無提示。跟拍目標：雙手音高 ≥ {timedGoal.pitch}%，起音 ≥ {timedGoal.rhythm}%。只屬本站練習目標，唔係 ABRSM 評級。</p>
    </details>
  </section>;
}
