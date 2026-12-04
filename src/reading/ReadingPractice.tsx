import { useEffect, useRef, useState } from 'react';
import { HeldKeys, usePracticeKeys, type KeyEvent } from '../attacks';
import { playNote } from '../audio';
import { keyLabel } from '../grades';
import { useMidiKeys } from '../midi';
import { pitchName } from '../music';
import { handLabels, keyInfo, syllabusUrl, textureAvailable, textureHint, textureLabels } from '../pianoGrades';
import { PracticeSettings } from '../PracticeSettings';
import { ScreenPiano } from '../ScreenPiano';
import { createReading, makeQuestions, normalizeReading, questionPitches, type ReadingSettings } from './model';
import { ReadingScore } from './ReadingScore';

const storage = 'note-garden-piano-reading-v1';
function load() {
  try { return normalizeReading(JSON.parse(localStorage.getItem(storage) ?? 'null')); }
  catch { return normalizeReading(null); }
}

type Progress = { index: number; answered: number; firstCorrect: number; errors: number; missed: boolean; matched: number[]; finished: boolean };
const emptyProgress = (): Progress => ({ index: 0, answered: 0, firstCorrect: 0, errors: 0, missed: false, matched: [], finished: false });

export function ReadingPractice() {
  const [settings, setSettings] = useState(load);
  const [round, setRound] = useState(() => createReading(settings));
  const [progress, setProgress] = useState(emptyProgress);
  const state = useRef({ round, progress });
  const keys = useRef(new HeldKeys());
  const physical = useRef(new Map<string, number>());
  const [pressed, setPressed] = useState<number[]>([]);
  const [octave, setOctave] = useState(4);
  const [message, setMessage] = useState('看譜後，彈出目前音組。');
  const [wrong, setWrong] = useState(false);
  useEffect(() => { try { localStorage.setItem(storage, JSON.stringify(settings)); } catch { /* Optional storage. */ } }, [settings]);

  function update(next: Progress, nextRound = state.current.round) {
    state.current = { round: nextRound, progress: next };
    setRound(nextRound);
    setProgress(next);
  }

  function restart(nextSettings = settings, repeat = false) {
    keys.current.next();
    setSettings(nextSettings);
    update(emptyProgress(), repeat ? round : createReading(nextSettings));
    setWrong(false);
    setMessage('看譜後，彈出目前音組。');
  }

  function input(event: KeyEvent) {
    const fresh = keys.current.apply(event);
    if (event.kind === 'off') physical.current.delete(event.id);
    else if (fresh) physical.current.set(event.id, event.midi);
    const held = [...new Set(physical.current.values())];
    setPressed(held);
    const { round, progress } = state.current;
    if (!fresh || progress.finished) return;
    if (!settings.muted && event.source !== 'midi') void playNote(event.midi).catch(() => {});
    const current = round.questions[progress.index];
    const pitches = questionPitches(current);
    const together = settings.attack === 'together' && pitches.length > 1;
    const outcome = together ? keys.current.evaluate(pitches) : pitches.includes(event.midi) ? 'correct' : 'wrong';
    if (outcome === 'retry') return;
    if (outcome === 'waiting') {
      setMessage('繼續按住目前的音。');
      return;
    }
    if (outcome !== 'correct') {
      update({ ...progress, errors: progress.errors + 1, missed: true });
      setWrong(true);
      setMessage(outcome === 'late' ? '起音相隔太久，放開琴鍵再一起彈。' : '彈了 ' + pitchName(event.midi) + '。' + (together ? '放開琴鍵後再試。' : '再確認音高和八度。'));
      return;
    }
    const matched = together ? pitches : [...new Set([...progress.matched, event.midi])];
    setWrong(false);
    if (matched.length < pitches.length) {
      update({ ...progress, matched });
      setMessage('繼續找出其餘的音。');
      return;
    }
    keys.current.next();
    const index = progress.index + 1;
    const end = index === round.questions.length;
    const finished = end && settings.mode === 'standard';
    const refill = end && !finished;
    update({ index: refill ? 0 : index, answered: progress.answered + 1, firstCorrect: progress.firstCorrect + Number(!progress.missed), errors: progress.errors, matched: [], missed: false, finished },
      refill ? { ...round, questions: makeQuestions(settings, round.key, 12, current) } : round);
    setMessage(finished ? '本輪完成。' : '答對了。看下一組音。');
  }

  useMidiKeys(input, () => {
    keys.current.clear();
    physical.current.clear();
    setPressed([]);
    setMessage('MIDI 連線已變更。接回後可繼續作答。');
  });
  usePracticeKeys(octave, step => setOctave(current => Math.max(1, Math.min(8, current + step))), input);
  const target = progress.finished ? [] : questionPitches(round.questions[progress.index]);
  const remaining = target.length - (settings.attack === 'together' ? keys.current.matchingCount(target) : progress.matched.length);
  const label = textureLabels[settings.texture];
  const [, , minor] = keyInfo[round.key];
  return <>
    <div className="practice-workbench reading-workbench">
      <aside>
        <PracticeSettings value={settings} onApply={next => restart(normalizeReading(next))}
          primary={(draft, patch) => <>
            <fieldset className="grade-panel"><legend>ABRSM 鋼琴分級</legend><div className="grade-buttons">{Array.from({ length: 8 }, (_, i) => i + 1).map(grade => <button key={grade} className={draft.grade === grade ? 'active' : ''} aria-pressed={draft.grade === grade} onClick={() => patch(normalizeReading({ ...draft, grade }))}>Grade {grade}</button>)}</div></fieldset>
            <div className="studio-fields">
              <label>聲部<select value={draft.hands} onChange={event => patch(normalizeReading({ ...draft, hands: event.target.value as ReadingSettings['hands'] }))}>{Object.entries(handLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>題型<select value={draft.texture} onChange={event => patch({ texture: event.target.value as ReadingSettings['texture'] })}>{Object.entries(textureLabels).map(([value, label]) => <option key={value} value={value} disabled={!textureAvailable(value as ReadingSettings['texture'], draft.grade, draft.hands)}>{label}</option>)}</select></label>
              {draft.texture !== 'single' && <label>作答方式<select value={draft.attack} onChange={event => patch({ attack: event.target.value as ReadingSettings['attack'] })}><option value="sequential">逐音慢練</option><option value="together">齊奏練習</option></select></label>}
            </div>
            <p className="grade-hint">{textureHint(draft.grade, draft.hands)}</p>
          </>}
          advanced={(draft, patch) => <div className="studio-fields"><label>題數<select value={draft.mode} onChange={event => patch({ mode: event.target.value as ReadingSettings['mode'] })}><option value="standard">30 題練習</option><option value="infinite">無限練習</option></select></label></div>}
        />
        <details className="practice-help"><summary>分級與齊奏判定</summary><p>齊奏需在 120 毫秒內起音，且各音需同時按住。</p><a href={syllabusUrl} target="_blank" rel="noreferrer">ABRSM 鋼琴視奏分級</a></details>
      </aside>
      <section className="sheet-card reading-paper" aria-label="識譜練習樂譜">
        <div className="studio-score-toolbar"><div><h2>{label}識譜</h2><span>Grade {settings.grade} · {keyLabel(round.keyCount, minor)} · {handLabels[settings.hands]}</span></div><button onClick={() => restart()}>重新開始</button></div>
        <ReadingScore questions={round.questions} index={progress.index} keyCount={round.keyCount} hands={settings.hands} matched={progress.matched} wrong={wrong}/>
        <div className={'reading-feedback' + (wrong ? ' wrong' : '')} role="status"><strong>{progress.finished ? '完成' : '第 ' + (progress.answered + 1) + (settings.mode === 'standard' ? ' / 30 題' : ' 題')}</strong><span>{message}</span><span>{remaining > 0 && '尚需 ' + remaining + ' 音 · '}錯音 {progress.errors} 次</span></div>
        {progress.finished && <div className="result reading-result"><h2>完成 30 題{label}識譜</h2><p>首次答對率 {Math.round(progress.firstCorrect / progress.answered * 100)}% · 錯音 {progress.errors} 次</p><div className="result-actions"><button onClick={() => restart(settings, true)}>重練本輪</button><button className="primary-button" onClick={() => restart()}>下一輪</button></div></div>}
      </section>
    </div>
    <ScreenPiano low={36} high={96} octave={octave} setOctave={setOctave} pressed={pressed} onInput={input}/>
  </>;
}
