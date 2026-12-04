import { ScoreDisplay, useCurrentScoreLine, type ScoreLayout } from '../ScoreDisplay';
import { ledgerSteps, staffStep, type Clef, type Note } from '../music';
import { handLabels, type Hand, type Hands } from '../pianoGrades';
import type { Question } from './model';

function ClefMark({ clef, x, bottom, size = 1 }: { clef: Clef; x: number; bottom: number; size?: number }) {
  return <text className="clef" x={x} y={bottom - (clef === 'bass' ? 13 : -1)} fontSize={(clef === 'bass' ? 37 : 48) * size}>{clef === 'bass' ? '𝄢' : '𝄞'}</text>;
}

function Heads({ notes, x, bottom, matched }: { notes: Note[]; x: number; bottom: number; matched: readonly number[] }) {
  if (!notes.length) return null;
  const steps = notes.map(staffStep);
  const down = steps.reduce((sum, step) => sum + step, 0) / steps.length >= 4;
  const ledger = [...new Set(steps.flatMap(ledgerSteps))];
  const ys = steps.map(step => bottom - step * 5);
  const stemX = x + (down ? -6 : 6);
  const accidentalPositions: number[] = [];
  return <g className="reading-ink">
    {ledger.map(step => <line key={step} x1={x - 12} x2={x + 17} y1={bottom - step * 5} y2={bottom - step * 5}/>)}
    <line x1={stemX} x2={stemX} y1={down ? Math.min(...ys) : Math.max(...ys)} y2={down ? Math.max(...ys) + 29 : Math.min(...ys) - 29}/>
    {notes.map((note, i) => {
      const noteX = i > 0 && steps[i] - steps[i - 1] === 1 ? x + (down ? -10 : 10) : x;
      let column = 0;
      if (note.accidental) {
        column = accidentalPositions.findIndex(previous => Math.abs(previous - ys[i]) >= 18);
        if (column < 0) column = accidentalPositions.length;
        accidentalPositions[column] = ys[i];
      }
      return <g key={note.midi}>
        {note.accidental && <text className="clef" x={x - 25 - 13 * column} y={ys[i] + 5} fontSize="20">{note.accidental}</text>}
        <ellipse data-midi={note.midi} className={matched.includes(note.midi) ? 'reading-hit' : ''} cx={noteX} cy={ys[i]} rx="6.5" ry="4.5" transform={'rotate(-20 ' + noteX + ' ' + ys[i] + ')'}/>
      </g>;
    })}
  </g>;
}

type ReadingProps = {
  questions: Question[]; index: number; keyCount: number; hands: Hands; matched: readonly number[]; wrong: boolean;
};

export function ReadingScore(props: ReadingProps) {
  return <div className="reading-score"><ScoreDisplay label="識譜練習五線譜">
    {layout => <ReadingLines {...props} {...layout}/>}
  </ScoreDisplay></div>;
}

function ReadingLines({ width, scale, expanded, ...props }: ScoreLayout & ReadingProps) {
  const start = 72 + Math.abs(props.keyCount) * 10;
  const defaultScale = Math.min(1.18, width / 360);
  const units = Math.max(start + 110, width / (defaultScale * scale));
  const fitting = Math.max(1, Math.floor((units - start - 8) / 108));
  const columns = expanded ? fitting : Math.min(fitting, Math.ceil(4 / scale));
  const activeRow = Math.floor(Math.min(props.index, props.questions.length - 1) / columns);
  const rows = expanded ? Math.ceil(props.questions.length / columns) : 1;

  const host = useCurrentScoreLine(activeRow, { width, scale, expanded });

  return <div ref={host}>{Array.from({ length: rows }, (_, i) => {
    const rowNumber = expanded ? i : activeRow;
    const rowStart = rowNumber * columns;
    return <ReadingLine key={rowStart} {...props} rowStart={rowStart} columns={columns} start={start}
      current={rowNumber === activeRow} width={units} row={props.questions.slice(rowStart, rowStart + columns)}/>;
  })}</div>;
}

function ReadingLine({ index, keyCount, hands, matched, wrong, row, rowStart, start, columns, width, current }: Omit<ReadingProps, 'questions'> & {
  row: Question[]; rowStart: number; start: number; columns: number; width: number; current: boolean;
}) {
  const staves: Hand[] = hands === 'both' ? ['right', 'left'] : [hands];
  const barWidth = (width - start - 8) / columns;
  const height = staves.length === 2 ? 263 : 160;
  return <svg data-current-line={current} role="img" aria-label={'第 ' + (rowStart + 1) + ' 至 ' + (rowStart + row.length) + ' 題五線譜'} viewBox={'0 0 ' + width + ' ' + height}>
      {row.map((_, i) => index === rowStart + i && <rect key={i} data-active-question={index + 1} className={wrong ? 'reading-cursor wrong' : 'reading-cursor'} x={start + barWidth * i + 1} y="24" width={barWidth - 2} height={height - 48} rx="8"/>)}
      {staves.length === 2 && <path className="staff-brace" d="M27 52 C12 56 21 116 9 124 C21 130 12 192 27 204"/>}
      {staves.map((hand, staffIndex) => {
        const bottom = 92 + staffIndex * 112;
        const staffClef: Clef = row[0]?.[hand][0]?.clef ?? (hand === 'left' ? 'bass' : 'treble');
        const sharpSteps = [8, 5, 9, 6, 3, 7, 4];
        const flatSteps = [4, 7, 3, 6, 2, 5, 1];
        return <g className="reading-staff" key={hand} data-hand={hand}>
          <text x="29" y={bottom - 46} className="staff-label">{handLabels[hand]}</text>
          {[0, 1, 2, 3, 4].map(line => <line className="staff-line" key={line} x1="28" x2={width - 8} y1={bottom - line * 10} y2={bottom - line * 10}/>)}
          <ClefMark clef={staffClef} x={32} bottom={bottom}/>
          {Array.from({ length: Math.abs(keyCount) }, (_, i) => <text className="clef" fontSize="18" key={i} x={64 + i * 10} y={bottom + 5 - ((keyCount > 0 ? sharpSteps : flatSteps)[i] - (staffClef === 'bass' ? 2 : 0)) * 5}>{keyCount > 0 ? '♯' : '♭'}</text>)}
          {row.map((question, i) => {
            const notes = question[hand];
            const clef = notes[0]?.clef;
            const previous = row.slice(0, i).reverse().find(item => item[hand].length)?.[hand][0]?.clef ?? staffClef;
            const x = start + i * barWidth;
            return <g data-question={rowStart + i + 1} className={rowStart + i < index ? 'reading-completed' : undefined} key={i}>
              {i > 0 && <line className="staff-line" x1={x} x2={x} y1={bottom - 40} y2={bottom}/>}
              {clef && clef !== previous && <ClefMark clef={clef} x={x + 6} bottom={bottom} size={.72}/>}
              <Heads notes={notes} x={x + barWidth * .60} bottom={bottom} matched={rowStart + i === index ? matched : []}/>
            </g>;
          })}
        </g>;
      })}
    </svg>;
}
