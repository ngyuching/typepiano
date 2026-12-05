import { useEffect, useState } from 'react';
import { rangeLabel, type PracticeRange } from './practiceRange';
import type { ImportedScore } from './engine';

export function PracticeRangeControls({ score, range, locked, onChange }: {
  score: ImportedScore; range?: PracticeRange; locked: boolean; onChange: (range?: PracticeRange) => void;
}) {
  const [from, setFrom] = useState(String(range?.from ?? 1));
  const [to, setTo] = useState(String(range?.to ?? score.bars));
  const appliedFrom = range?.from ?? 1, appliedTo = range?.to ?? score.bars;
  useEffect(() => {
    setFrom(String(appliedFrom));
    setTo(String(appliedTo));
  }, [appliedFrom, appliedTo]);
  const first = Number(from), last = Number(to);
  const valid = Number.isInteger(first) && Number.isInteger(last) && first >= 1 && first <= last && last <= score.bars;
  const unavailable = valid && !(first === 1 && last === score.bars) &&
    !score.imported.visits.some(v => v.bar + 1 >= first && v.bar + 1 <= last);
  return <form className="practice-range" onSubmit={event => {
    event.preventDefault();
    if (!locked && valid && !unavailable) onChange(first === 1 && last === score.bars ? undefined : { from: first, to: last });
  }}>
    <fieldset disabled={locked}>
      <legend>練習小節</legend>
      <label>由第幾小節<input type="number" min={1} max={score.bars} step={1} value={from} onChange={e => setFrom(e.target.value)} required/></label>
      <label>到第幾小節<input type="number" min={1} max={score.bars} step={1} value={to} onChange={e => setTo(e.target.value)} required/></label>
      <button type="submit" disabled={!valid || unavailable}>套用範圍</button>
      <button type="button" disabled={!range && first === 1 && last === score.bars} onClick={() => {
        setFrom('1'); setTo(String(score.bars)); onChange();
      }}>全曲</button>
    </fieldset>
    <p role="status">{unavailable ? '所選小節不在原譜的演奏次序中。' :
      `目前：${range ? rangeLabel(range) : '全曲'} · 按譜面順序由 1 開始數，弱起算第 1 小節。`}</p>
  </form>;
}
