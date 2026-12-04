import { useEffect, useMemo, useRef, useState } from 'react';
import { playNote, resumeAudio, scheduleClick, scheduleTone } from '../audio';
import { usePracticeKeys, type KeyEvent } from '../attacks';
import { useMidiKeys } from '../midi';
import { pitchName } from '../music';
import { ScreenPiano } from '../ScreenPiano';
import { emptyAssessment, secondsPerTick, type Assessment, type ScoreVoice } from './engine';
import { nextGuidedGroup } from './guided';
import { Score } from './Score';
import { SightOptions, SightTransport } from './SightControls';
import { GuidedVoicePractice, TimedVoicePractice } from './twoVoiceAssessment';
import { generateTwoVoiceScore, twoVoicePatterns, twoVoiceTimeline, voiceLabel, type TwoVoiceNote, type VoiceHand, type VoicePattern } from './twoVoiceScore';

type Phase = 'ready' | 'starting' | 'countin' | 'slow' | 'timed' | 'demo' | 'complete';
type Session = { kind: 'slow'; practice: GuidedVoicePractice } | { kind: 'demo' } | { kind: 'timed'; practice: TimedVoicePractice; startsAt: number };
type Result = { held: number; holdCount: number; missedReleases: TwoVoiceNote[] };
const nextSeed = () => Math.floor(Math.random() * 0x100000000);
const noteLabel = (note: TwoVoiceNote) => voiceLabel(note.voice) + ' ' + pitchName(note.midi);
const idleNotice = '先試聽指定聲部，或直接開始練習。';

export function TwoVoicePractice() {
  const [hand, setHand] = useState<VoiceHand>('right');
  const [pattern, setPattern] = useState<VoicePattern>('upper');
  const [seed, setSeed] = useState(nextSeed);
  const [voice, setVoice] = useState<ScoreVoice>();
  const [mode, setMode] = useState<'slow' | 'timed'>('slow');
  const [tempo, setTempo] = useState('60');
  const [octave, setOctave] = useState(4);
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('ready');
  const [notice, setNotice] = useState(idleNotice);
  const [tick, setTick] = useState(-1);
  const [pressed, setPressed] = useState<number[]>([]);
  const [assessment, setAssessment] = useState<Assessment>(emptyAssessment);
  const [earlyReleases, setEarlyReleases] = useState<ReadonlySet<string>>(new Set());
  const [result, setResult] = useState<Result>();
  const [guided, setGuided] = useState<{ holds: TwoVoiceNote[]; wrong: boolean }>();
  const active = useRef<Session | null>(null);
  const frame = useRef(0);
  const generation = useRef(0);
  const scheduled = useRef<(() => void)[]>([]);
  const physical = useRef(new Map<string, number>());
  const score = useMemo(() => generateTwoVoiceScore(hand, pattern, seed), [hand, pattern, seed]);
  const notes = useMemo(() => twoVoiceTimeline(score, voice), [score, voice]);
  const group = useMemo(() => phase === 'slow' ? nextGuidedGroup(score, hand, assessment, notes) : null, [phase, score, hand, assessment, notes]);
  const busy = phase !== 'ready' && phase !== 'complete';

  function clearRun() {
    generation.current++;
    active.current = null;
    cancelAnimationFrame(frame.current);
    scheduled.current.forEach(cancel => cancel());
    scheduled.current = [];
    physical.current.clear();
  }

  function reset(message = idleNotice) {
    clearRun();
    setPhase('ready');
    setTick(-1);
    setPressed([]);
    setAssessment(emptyAssessment());
    setEarlyReleases(new Set());
    setResult(undefined);
    setGuided(undefined);
    setNotice(message);
  }

  const interrupt = useRef(reset);
  interrupt.current = reset;
  useEffect(() => {
    function abort() {
      if (active.current) interrupt.current('練習已中止，請重新開始。');
    }
    function onBlur(event: FocusEvent) { if (event.target === window) abort(); }
    function onVisibility() { if (document.hidden) abort(); }
    window.addEventListener('blur', onBlur, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur, true);
      document.removeEventListener('visibilitychange', onVisibility);
      clearRun();
    };
  }, []);

  function finish(held: number, holdCount: number, early: ReadonlySet<string>) {
    clearRun();
    setPressed([]);
    setResult({ held, holdCount, missedReleases: notes.filter(note => early.has(note.id)) });
    setPhase('complete');
    setNotice('本輪練習完成。');
  }

  function updateGuided(practice: GuidedVoicePractice) {
    setAssessment(practice.visibleAssessment);
    setEarlyReleases(new Set(practice.earlyReleases));
    if (!practice.step) {
      finish(practice.holdCount - practice.earlyReleases.size, practice.holdCount, practice.earlyReleases);
      return;
    }
    const { holds } = practice.step;
    setGuided({ holds, wrong: Boolean(practice.feedback) });
    setTick(practice.step.tick);
    if (practice.missingHolds.length) {
      setNotice(`重新按住${practice.missingHolds.map(noteLabel).join('、')}，再彈目前的音。`);
    } else if (practice.feedback === 'wrong') {
      setNotice('音高不符，請再試一次。');
    } else if (holds.length) {
      setNotice(`繼續按住${holds.map(noteLabel).join('、')}，同時彈目前的音。`);
    } else {
      setNotice(practice.step.attacks.length > 1 ? '按住同一位置的兩個音，游標就會前進。' : '彈奏目前標出的音。');
    }
  }

  function input(event: KeyEvent) {
    if (event.kind === 'on') {
      if (physical.current.has(event.id)) return;
      physical.current.set(event.id, event.midi);
    } else if (!physical.current.delete(event.id)) return;
    setPressed([...physical.current.values()]);
    const session = active.current;
    if (event.kind === 'on' && event.source !== 'midi' && session?.kind !== 'demo') void playNote(event.midi).catch(() => {});
    if (session?.kind === 'slow') {
      session.practice.input(event);
      updateGuided(session.practice);
    } else if (session?.kind === 'timed' && session.startsAt !== Infinity) {
      const elapsed = (event.timestamp - session.startsAt) / 1000;
      if (elapsed < -.3) return;
      session.practice.input(event, elapsed);
      setAssessment(session.practice.assessment);
      setEarlyReleases(new Set(session.practice.earlyReleases));
    }
  }

  useMidiKeys(input, () => {
    if (active.current) reset('MIDI 輸入已中斷，請重新開始。');
    else { physical.current.clear(); setPressed([]); }
  });
  usePracticeKeys(octave, offset => setOctave(value => Math.max(1, Math.min(8, value + offset))), input);

  async function start(kind: 'slow' | 'timed' | 'demo') {
    if (busy || !ready) return;
    reset();
    if (kind === 'slow') {
      const practice = new GuidedVoicePractice(notes);
      active.current = { kind, practice };
      setPhase('slow');
      updateGuided(practice);
      return;
    }
    const bpm = Math.max(30, Math.min(160, Math.round(Number(tempo) || 60)));
    setTempo(String(bpm));
    const session: Exclude<Session, { kind: 'slow' }> = kind === 'timed'
      ? { kind, practice: new TimedVoicePractice(score, notes, bpm), startsAt: Infinity } : { kind };
    active.current = session;
    const ticket = generation.current;
    setPhase('starting');
    setNotice('正在準備播放。');
    try {
      const ctx = await resumeAudio();
      if (ticket !== generation.current) return;
      const beat = 60 / bpm, perTick = secondsPerTick(score, bpm);
      const base = ctx.currentTime + .08;
      const startAt = base + (session.kind === 'timed' ? 4 * beat : 0);
      const endAt = startAt + score.totalTicks * perTick;
      if (session.kind === 'demo') {
        for (const note of notes) {
          scheduled.current.push(scheduleTone(note.midi, startAt + note.tick * perTick, (note.end - note.tick) * perTick, .13));
        }
      } else {
        session.startsAt = performance.now() + (startAt - ctx.currentTime) * 1000;
        for (let count = 0; count < score.bars * 4 + 4; count++) {
          scheduled.current.push(scheduleClick(base + count * beat, count % 4 === 0));
        }
      }

      let playing = false;
      if (session.kind === 'timed') setPhase('countin');
      function advance() {
        if (ticket !== generation.current) return;
        const now = ctx.currentTime;
        if (now >= endAt + (session.kind === 'timed' ? .3 : 0)) {
          if (session.kind === 'demo') reset('示範播放完畢，可以開始練習。');
          else finish(session.practice.heldCount, session.practice.holds.length, session.practice.earlyReleases);
          return;
        }
        if (now >= startAt) {
          if (!playing) {
            playing = true;
            setPhase(session.kind);
            setNotice(session.kind === 'demo' ? '示範播放中。' : '跟著節拍彈奏，長音請按足拍數。');
          }
          setTick(Math.min(score.totalTicks - 1, Math.floor((now - startAt) / perTick)));
        } else if (session.kind === 'timed') {
          setNotice(`預備拍 · ${Math.min(4, Math.ceil((startAt - now) / beat))}`);
        }
        frame.current = requestAnimationFrame(advance);
      }
      frame.current = requestAnimationFrame(advance);
    } catch {
      if (ticket === generation.current) reset('音訊無法啟動，請再試一次。');
    }
  }

  const pitchScore = Math.round(100 * assessment.matches.length / Math.max(1, notes.length + assessment.extras));
  const rhythmScore = Math.round(100 * assessment.matches.filter(match => match.onTime).length / Math.max(1, notes.length));
  const startPractice = { label: result ? '重練這一題' : '開始練習', onClick: () => void start(mode) };
  const demo = { label: '試聽示範', onClick: () => void start('demo') };
  const stop = busy ? () => reset('已停止，可以重新開始。') : undefined;
  const fullscreenStatus = result ? '本輪完成' : guided?.holds.length
    ? `保持 ${guided.holds.map(noteLabel).join('、')} · ${notice}` : notice;
  return <div className="two-voice-practice">
    <div className="practice-workbench sight-workbench sight-practice-workbench">
    <aside><SightOptions label="練習設定">{() => <fieldset className="sight-settings two-voice-settings" disabled={busy}>
      <legend className="sr-only">同手二聲部設定</legend>
      <label>練習手別<select value={hand} onChange={event => {
        const hand = event.target.value as VoiceHand;
        reset(); setHand(hand); setOctave(hand === 'right' ? 4 : 3);
      }}><option value="right">右手</option><option value="left">左手</option></select></label>
      <label>題型<select value={pattern} onChange={event => { reset(); setPattern(event.target.value as VoicePattern); }}>
        {twoVoicePatterns.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
      </select></label>
      <label>練習聲部<select value={voice ?? 'both'} onChange={event => {
        reset(); setVoice(event.target.value === 'both' ? undefined : Number(event.target.value) as ScoreVoice);
      }}><option value="both">合練</option><option value="1">上聲部</option><option value="2">下聲部</option></select></label>
      <label>練習方式<select value={mode} onChange={event => {
        reset(); setMode(event.target.value === 'timed' ? 'timed' : 'slow');
      }}><option value="slow">引導慢練</option><option value="timed">跟拍挑戰</option></select></label>
      <label>每分鐘拍數<input type="number" min="30" max="160" value={tempo} onChange={event => setTempo(event.target.value)}/></label>
    </fieldset>}</SightOptions></aside>
    <section className="sight-sheet" aria-label="同手二聲部練習">
      <div className="sight-toolbar">
        <div><strong>同手二聲部</strong><span>{hand === 'right' ? '右手 C4–G4' : '左手 C3–G3'} · C 大調 · 4/4 拍</span></div>
      </div>
      <SightTransport start={startPractice} demo={demo} ready={ready} stop={stop} next={{ label: '換題', onClick: () => {
        reset(); setSeed(seed => { const next = nextSeed(); return next === seed ? (seed + 1) >>> 0 : next; });
      } }}/>
      {group ? <div className={`guided-panel${guided?.wrong ? ' guided-wrong' : ''}`} data-tick={group.tick}>
        <div className="guided-heading"><div><strong>第 {group.bar} 小節</strong><span>待彈 {group.remaining.map(note => pitchName(note.midi)).join('、')}</span>
          {!!guided?.holds.length && <span>保持 {guided.holds.map(noteLabel).join('、')}</span>}
        </div></div>
        <p className="guided-feedback" role="status">{notice}</p>
      </div> : <div className="sight-status" role="status">
        <p>{notice}</p>{phase === 'timed' && <strong>{assessment.matches.length} / {notes.length} 音</strong>}
      </div>}
      <Score exercise={score} hands={hand} voice={voice} tick={tick} cursor assessment={assessment}
        result={!!result} guidedGroup={group} wrong={guided?.wrong} onReady={setReady} earlyReleases={earlyReleases}
        fullscreenControls={<div className="score-fullscreen-controls">
          <SightTransport start={startPractice} demo={{ ...demo, label: '示範播放' }} ready={ready} stop={stop}/>
          <p role="status">{fullscreenStatus}</p>
        </div>}/>
    </section>
    </div>
    {result && <section className="sight-results" aria-label="二聲部結果">
      <h2>{mode === 'slow' ? '慢練完成' : '跟拍完成'}</h2>
      <div className="sight-result-grid guided-result-grid">
        <div><strong>{pitchScore}%</strong><span>音高正確率</span></div>
        {mode === 'timed' && <div><strong>{rhythmScore}%</strong><span>起音準拍率</span></div>}
        {result.holdCount > 0 && <div><strong>{result.held} / {result.holdCount}</strong><span>長音保持</span></div>}
      </div>
      {result.missedReleases.length > 0 && <div className="voice-release-results"><h3>提前放開</h3>
        <ul>{result.missedReleases.map(note => <li key={note.id}>第 {note.bar} 小節 · {noteLabel(note)}</li>)}</ul>
      </div>}
    </section>}
    <p className="two-voice-input-help">合練請用 MIDI 琴、電腦快捷鍵或多指觸控，同時按住需要保持的音。持音以放鍵時間判定。</p>
    <ScreenPiano low={hand === 'right' ? 60 : 48} high={hand === 'right' ? 71 : 59}
      octave={octave} setOctave={setOctave} pressed={pressed} onInput={input}/>
  </div>;
}
