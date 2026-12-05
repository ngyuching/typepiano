import { useEffect, useMemo, useRef, useState } from 'react';
import { audioContext, playNote, resumeAudio, scheduleClick, scheduleTone } from '../audio';
import { useMidiKeys } from '../midi';
import { HeldKeys, usePracticeKeys, type KeyEvent } from '../attacks';
import { ScreenPiano } from '../ScreenPiano';
import { keyLabel } from '../grades';
import { syllabusUrl, textureAvailable, textureHint } from '../pianoGrades';
import { assessInput, beatLabel, demonstrationNotes, emptyAssessment, expectedNotes, measureAtTick, sanitizeSight, secondsPerTick, sightDefaults, sightProfiles, sightTempoRange, slowInput, summarize, type Assessment, type Exercise, type ImportedScore, type PerformanceResult, type SightReadingSettings } from './engine';
import { readMusicXML } from './importMusicXML';
import { loadImportResume, saveImportResume, type ImportResume } from './importResume';
import { rangeLabel, selectPracticeRange, type PracticeRange } from './practiceRange';
import { PracticeRangeControls } from './PracticeRangeControls';
import { generateFreshExercise, generationHistoryKey, parseGeneratedHistory, rememberGenerated } from './diversity';
import { libraryById, libraryPieces, type LibraryPiece } from './library';
import { LibraryProgress } from './LibraryProgressPanel';
import { addLibraryResult, libraryProgressKey, loadLibraryProgress, nextPracticeStep, progressLabel } from './libraryProgress';
import { Guidance } from './Guidance';
import { nextGuidedGroup } from './guided';
import { Score } from './Score';
import { SightOptions, SightTransport } from './SightControls';
import { TwoVoicePractice } from './TwoVoicePractice';
import './sight.css';
import { PracticeSettings } from '../PracticeSettings';
const settingsKey='note-garden-sight-settings-v1';const resultsKey='note-garden-sight-results-v1';
const libraryKey = 'note-garden-sight-library-v1';
type Source = 'generated' | 'library' | 'import' | 'two-voice';
type ReadySource = 'generated' | 'library' | ImportedScore;
type Round = { settings: SightReadingSettings; exercise: Exercise | LibraryPiece | ImportedScore };
type SightMemory = {
  generated?: { settings: SightReadingSettings; exercise: Exercise; listened: boolean };
  library?: { settings: SightReadingSettings; exercise: LibraryPiece };
  heardPieces: Set<string>;
};
let recentImport: { settings: SightReadingSettings; exercise: ImportedScore; listened: boolean; range?: PracticeRange; resume?: ImportResume } | undefined;
const sources = [{ id: 'generated', label: '即時生成' }, { id: 'library', label: '視奏曲庫' }, { id: 'import', label: '匯入 MusicXML' }, { id: 'two-voice', label: '同手二聲部' }] as const;
function loadSettings(){try{return sanitizeSight(JSON.parse(localStorage.getItem(settingsKey)||'{}'));}catch{return sightDefaults;}}
function loadHistory():PerformanceResult[]{try{const value=JSON.parse(localStorage.getItem(resultsKey)||'[]');return Array.isArray(value)?value.filter(v=>v&&typeof v.id==='string'&&typeof v.pitchScore==='number').slice(0,20):[];}catch{return [];}}
function freshScore(settings: SightReadingSettings) {
  let stored: string | null = null;
  try { stored = localStorage.getItem(generationHistoryKey); } catch { /* Optional storage. */ }
  return generateFreshExercise(settings, parseGeneratedHistory(stored));
}
function loadRound(source: ReadySource, memory: SightMemory): Round {
  if (typeof source !== 'string') {
    if (recentImport?.exercise === source) return recentImport;
    const settings = loadSettings();
    const { staffHands, initialBpm } = source.imported;
    const hands = staffHands.length === 1 ? staffHands[0] : 'both';
    return { exercise: source, settings: sanitizeSight({ ...settings, hands, focus: 'mixed', short: false, bpm: initialBpm ?? settings.bpm }, initialBpm) };
  }
  const lastRound = memory[source];
  if (lastRound) return lastRound;
  const settings = loadSettings();
  if (source === 'generated') return { settings, exercise: freshScore(settings) };
  let saved: { pieceId?: string; settings?: Partial<SightReadingSettings> } | null = null;
  try { saved = JSON.parse(localStorage.getItem(libraryKey) || 'null'); } catch { /* Optional storage. */ }
  const piece = libraryById.get(saved?.pieceId ?? '') ?? libraryPieces.find(p => p.grade === settings.grade) ?? libraryPieces[0];
  return { exercise: piece, settings: sanitizeSight({ ...settings, ...saved?.settings, grade: piece.grade, focus: 'mixed', short: false }) };
}
function heardBefore(exercise: Round['exercise'], memory: SightMemory) {
  if ('generatorVersion' in exercise) return memory.generated?.exercise.id === exercise.id && memory.generated.listened;
  if (exercise.imported) return recentImport?.exercise === exercise && recentImport.listened;
  if (memory.heardPieces.has(exercise.id)) return true;
  try { return localStorage.getItem(libraryKey + '-heard-' + exercise.id) === '1'; } catch { return false; }
}
type Phase='idle'|'preview'|'countin'|'playing'|'slow'|'demo'|'complete'|'aborted';
type Run={phase:Phase;kind:'timed'|'slow'|'demo';start:number;previewEnd:number;nextClick:number;nextEvent:number;tones:ReturnType<typeof demonstrationNotes>;assessment:Assessment;hintedGroups:Set<number>;cancel:(()=>void)[]};
export function SightReading({ source, onSourceChange }: { source: Source; onSourceChange: (value: Source) => void }) {
  const memory = useRef<SightMemory>({ heardPieces: new Set() });
  const tabs = useRef<HTMLDivElement>(null);
  return <main className="sight-main">
    <section className="intro sight-intro"><div><h1>視奏訓練</h1><p>{source === 'import' ? '用自己的鋼琴樂譜逐音慢練，或跟著節拍彈奏。' : source === 'two-voice' ? '用同一隻手保持一個音，同時彈出另一條旋律。' : '原創鋼琴短曲 · 按 ABRSM 鋼琴視奏範圍循序練習'}</p></div>
      <div className="studio-switch sight-source-tabs" role="tablist" aria-label="視奏曲目來源" ref={tabs}>
        {sources.map(({ id, label }, index) => <button key={id} type="button" role="tab" id={'sight-tab-' + id}
          aria-selected={source === id} aria-controls={'sight-panel-' + id} tabIndex={source === id ? 0 : -1}
          onClick={() => onSourceChange(id)} onKeyDown={event => {
            if (!['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            const offset = event.key === 'ArrowLeft' ? -1 : 1;
            const next = sources[event.key === 'Home' ? 0 : event.key === 'End' ? sources.length - 1 : (index + offset + sources.length) % sources.length].id;
            tabs.current?.querySelector<HTMLButtonElement>('#sight-tab-' + next)?.focus();
            onSourceChange(next);
          }}>{label}</button>)}
      </div>
    </section>
    {sources.map(({ id }) => <div key={id} role="tabpanel" id={'sight-panel-' + id} aria-labelledby={id === source ? 'sight-tab-' + id : undefined} hidden={id !== source}>
      {id === source && (id === 'import' ? <ImportPractice memory={memory.current}/> : id === 'two-voice' ? <TwoVoicePractice/> : <SightPractice source={id} memory={memory.current}/>)}
    </div>)}
  </main>;
}
function ImportPractice({ memory }: { memory: SightMemory }) {
  const [piece, setPiece] = useState(() => recentImport?.exercise);
  const [error, setError] = useState(''), [loading, setLoading] = useState(false), [locked, setLocked] = useState(false);
  const input = useRef<HTMLInputElement>(null), request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  async function select(file: File) {
    const ticket = ++request.current;
    setLoading(true); setError('');
    try {
      const next = await readMusicXML(file);
      if (request.current === ticket) setPiece(next);
    } catch (err) {
      if (request.current === ticket) setError(err instanceof Error ? err.message : '讀取失敗，請重新選擇樂譜。');
    } finally {
      if (request.current === ticket) setLoading(false);
    }
  }
  return <>
    <section className="musicxml-picker" aria-label="匯入鋼琴樂譜">
      <div><h2>{piece ? '匯入的樂譜' : '選擇練習樂譜'}</h2><p>單譜表或雙譜表鋼琴譜 · .musicxml、.xml、.mxl · 檔案只在此瀏覽器讀取</p></div>
      <input hidden ref={input} type="file" aria-label="MusicXML 樂譜檔案" accept=".musicxml,.xml,.mxl" disabled={locked} onChange={event => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void select(file);
      }}/>
      <button type="button" className="primary-button" disabled={locked} onClick={() => input.current?.click()}>{piece ? '更換樂譜' : '選擇樂譜'}</button>
      {loading && <p role="status">正在讀取樂譜…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
    {piece && <SightPractice key={piece.id} source={piece} memory={memory} onLockChange={setLocked}/>}
  </>;
}
function SightPractice({ source, memory, onLockChange }: { source: ReadySource; memory: SightMemory; onLockChange?: (locked: boolean) => void }) {
  const [{ settings, exercise: baseExercise }, setRound] = useState(() => loadRound(source, memory));
  const importedSource = typeof source === 'string' ? undefined : source;
  const [range, setRange] = useState(() => recentImport?.exercise === source ? recentImport.range : undefined);
  const [resume, setResume] = useState(() => {
    if (!importedSource) return undefined;
    if (recentImport?.exercise === importedSource) return recentImport.resume;
    try { return loadImportResume(localStorage, importedSource); } catch { return undefined; }
  });
  const exercise = useMemo(() => importedSource ? selectPracticeRange(importedSource, range) : baseExercise, [baseExercise, importedSource, range]);
  const piece = 'study' in exercise ? exercise : undefined;
  const imported = exercise.imported;
  const generated = 'generatorVersion' in exercise;
  const [scoreReady, setScoreReady] = useState(false);
  const expected = useMemo(() => expectedNotes(exercise, settings.hands), [exercise, settings.hands]);
  const availableHands = useMemo(() => new Set(exercise.events.filter(e => e.notes.length).map(e => e.hand)), [exercise]);
  const gradePieces = piece ? libraryPieces.filter(p => p.grade === piece.grade) : [];
  const [phase,setPhase]=useState<Phase>('idle');
  const [assessment,setAssessment]=useState(emptyAssessment);const [tick,setTick]=useState(-1);const [count,setCount]=useState(0);const [listened,setListened]=useState(()=>heardBefore(exercise,memory));const listenedRef=useRef(listened);
  const [result,setResult]=useState<PerformanceResult|null>(null);const [history,setHistory]=useState(loadHistory);const [notice,setNotice]=useState('先觀察調號、拍子與雙手位置，再開始視奏。');
  const [progress, setProgress] = useState(() => {
    if (!piece) return {};
    let stored: string | null = null;
    try { stored = localStorage.getItem(libraryProgressKey); } catch { /* Optional storage. */ }
    return loadLibraryProgress(stored, history);
  });
  const inLibrary = Boolean(piece);
  useEffect(() => {
    if (!inLibrary) return;
    let mounted = true;
    function refresh(save: boolean) {
      try {
        const raw = localStorage.getItem(libraryProgressKey);
        const merged = loadLibraryProgress(raw, history);
        if (save) {
          const value = JSON.stringify(merged);
          if (value !== raw) localStorage.setItem(libraryProgressKey, value);
        }
        if (mounted) setProgress(merged);
      } catch { /* Practice also works without browser storage. */ }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === libraryProgressKey) refresh(false);
    }
    window.addEventListener('storage', onStorage);
    // Merge completed rounds with the latest milestones while holding the cross-tab lock.
    if (navigator.locks) void navigator.locks.request(libraryProgressKey, () => refresh(true)).catch(() => refresh(true));
    else refresh(true);
    return () => {
      mounted = false;
      window.removeEventListener('storage', onStorage);
    };
  }, [inLibrary, history]);
  const [octave,setOctave]=useState(4);const [pressed,setPressed]=useState<number[]>([]);const [starting,setStarting]=useState(false);
  const run=useRef<Run|null>(null);const token=useRef(0);const held=useRef(new HeldKeys());const physical=useRef(new Map<string,number>());
  const [hintTick,setHintTick]=useState<number|null>(null);const [wrongFlash,setWrongFlash]=useState(false);
  const wrongTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const current=useRef({settings,exercise,expected});current.current={settings,exercise,expected};
  const locked=starting||['preview','countin','playing','slow','demo'].includes(phase);
  useEffect(() => { onLockChange?.(locked); }, [locked, onLockChange]);
  useEffect(() => {
    try {
      if (piece) localStorage.setItem(libraryKey, JSON.stringify({ pieceId: piece.id, settings }));
      else if (generated) localStorage.setItem(settingsKey, JSON.stringify(settings));
    } catch { /* Optional storage. */ }
  }, [piece, generated, settings]);
  useEffect(() => {
    if ('generatorVersion' in exercise) memory.generated = { settings, exercise, listened };
    else if ('study' in exercise) memory.library = { settings, exercise };
    else if (importedSource) recentImport = { settings, exercise: importedSource, listened, range, resume };
  }, [memory, settings, exercise, importedSource, listened, range, resume]);
  useEffect(()=>{if(!('generatorVersion' in exercise))return;try{const recent=parseGeneratedHistory(localStorage.getItem(generationHistoryKey));localStorage.setItem(generationHistoryKey,JSON.stringify(rememberGenerated(recent,exercise)));}catch{/* Optional storage. */}},[exercise]);
  function clearRun(){token.current++;const active=run.current;run.current=null;active?.cancel.forEach(cancel=>cancel());held.current.next();setStarting(false);setHintTick(null);setWrongFlash(false);clearTimeout(wrongTimer.current);}
  function abort(message='已停止，本次不記錄成績；可再練一次。'){if(!run.current&&!starting)return;clearRun();setPhase('aborted');setTick(-1);setNotice(message);}
  function complete(active: Run) {
    const { settings: s, exercise: ex } = current.current;
    const record = summarize(ex, s, active.assessment, listenedRef.current, s.mode === 'slow' ? active.hintedGroups.size : undefined);
    clearRun();
    setAssessment(active.assessment);
    setResult(record);
    setPhase('complete');
    setTick(-1);
    setNotice(ex.practiceRange ? '段落練習完成，可重練同一段或改選範圍。' : '練習完成。查看音高與起音節奏，再選擇重練或換一首。');
    if (libraryById.has(ex.id)) setProgress(prev => addLibraryResult(prev, record));
    setHistory(previous => {
      const next = [record, ...previous].slice(0, 20);
      try { localStorage.setItem(resultsKey, JSON.stringify(next)); } catch { /* Optional storage. */ }
      return next;
    });
  }
  function countIn(active:Run,at:number){const {exercise:ex,settings:s}=current.current;active.start=at+ex.barTicks*secondsPerTick(ex,s.bpm);active.nextClick=-ex.barTicks;active.phase='countin';setPhase('countin');setNotice('預備拍，跟著節拍準備開始。');}
  async function begin(kind:'timed'|'slow'|'demo',skipPreview=false){
    if(locked || (range && !expected.length))return;const ticket=++token.current;setStarting(true);setResult(null);setAssessment(emptyAssessment());setTick(-1);held.current.next();setHintTick(null);setWrongFlash(false);clearTimeout(wrongTimer.current);
    try{
      const ctx=await resumeAudio();if(ticket!==token.current)return;
      const active:Run={phase:'idle',kind,start:0,previewEnd:0,nextClick:0,nextEvent:0,tones:kind==='demo'?demonstrationNotes(exercise,settings.hands):[],assessment:emptyAssessment(),hintedGroups:new Set(),cancel:[]};run.current=active;setStarting(false);
      if (kind !== 'demo' && importedSource) {
        try { saveImportResume(localStorage, importedSource, settings, range); } catch { /* Optional storage. */ }
        setResume(undefined);
      }
      if(kind==='slow'){active.phase='slow';setPhase('slow');const group=nextGuidedGroup(exercise,settings.hands,active.assessment,expected);setTick(group?.tick??exercise.totalTicks);setNotice('慢練中：彈對目前全部音符才前進，不用追拍。');if(!group)complete(active);}
      else if(kind==='demo'){
        listenedRef.current=true;setListened(true);
        if (piece) {
          memory.heardPieces.add(piece.id);
          try { localStorage.setItem(libraryKey + '-heard-' + piece.id, '1'); } catch { /* Optional storage. */ }
        }
        countIn(active,ctx.currentTime+.1);
      }
      else if(!skipPreview&&settings.preview>0){active.phase='preview';active.previewEnd=ctx.currentTime+settings.preview;setCount(settings.preview);setPhase('preview');setNotice('預覽中，可以試彈；試彈不計分。');}
      else countIn(active,ctx.currentTime+.1);
    }catch{setStarting(false);setNotice('無法啟動音訊，請確認瀏覽器聲音權限後重試。');}
  }
  function openRound(next: Round) {
    const heard = 'study' in next.exercise && heardBefore(next.exercise, memory);
    clearRun(); setRound(next); listenedRef.current = heard; setListened(heard);
    setAssessment(emptyAssessment()); setResult(null); setPhase('idle'); setTick(-1);
    setNotice('樂譜已準備好，先看調號與拍子。');
  }
  function selectPiece(selected: LibraryPiece) {
    if (!locked && selected.id !== exercise.id) openRound({ exercise: selected, settings: { ...settings, grade: selected.grade } });
  }
  function newExercise(next = settings) {
    if (locked || imported) return;
    if (piece) {
      selectPiece(gradePieces[(gradePieces.indexOf(piece) + 1) % gradePieces.length]);
      return;
    }
    try { openRound({ settings: next, exercise: freshScore(next) }); }
    catch (error) { setNotice(error instanceof Error ? error.message : '無法產生新曲，請再試一次。'); }
  }
  function update(next: SightReadingSettings) {
    if (locked) return;
    const clean = sanitizeSight(next, imported?.initialBpm);
    if (generated && (clean.grade !== settings.grade || clean.short !== settings.short || clean.focus !== settings.focus || (clean.focus !== 'mixed' && clean.hands !== settings.hands))) {
      newExercise(clean);
      return;
    }
    clearRun(); setRound({ exercise: baseExercise, settings: clean }); setResult(null); setAssessment(emptyAssessment()); setPhase('idle'); setTick(-1);
  }
  function restoreImport() {
    if (!resume || locked) return;
    const { range: savedRange, ...savedSettings } = resume;
    update({ ...settings, ...savedSettings });
    setRange(savedRange);
    setResume(undefined);
    setNotice('已恢復上次嘅練習設定，按開始練習即可繼續。');
  }
  function changeRange(next?: PracticeRange) {
    if (locked || (range?.from === next?.from && range?.to === next?.to)) return;
    clearRun(); setRange(next); setResult(null); setAssessment(emptyAssessment()); setPhase('idle'); setTick(-1);
    setNotice(next ? `已選擇${rangeLabel(next)}，只練所選段落。` : '已回到全曲。');
  }
  function input(event: KeyEvent) {
    const { midi, timestamp, source } = event;
    const fresh = held.current.apply(event);
    if (event.kind === 'off') physical.current.delete(event.id);
    else if (fresh) physical.current.set(event.id, midi);
    setPressed([...new Set(physical.current.values())]);
    if (!fresh) return;
    if (source !== 'midi') void playNote(midi).catch(() => {});
    const active=run.current;const {settings:s,exercise:ex,expected}=current.current;if(!active||active.kind==='demo')return;
    if(active.phase==='preview')return;
    if(active.phase==='slow'){
      const before=nextGuidedGroup(ex,s.hands,active.assessment,expected);const previousWrong=active.assessment.wrong;
      if (!before) return;
      if (s.attack === 'together' && before.notes.length > 1) {
        const outcome = held.current.evaluate(before.notes.map(note => note.midi));
        if (outcome === 'correct') {
          for (const note of before.remaining) active.assessment = slowInput(expected, active.assessment, note.midi);
          setNotice('齊奏正確。看下一組音。');
        } else if (outcome === 'wrong' || outcome === 'late') {
          active.assessment = { ...active.assessment, wrong: active.assessment.wrong + 1, extras: active.assessment.extras + 1 };
          setNotice(outcome === 'late' ? '起音相隔太久，放開琴鍵再一起彈。' : '音組未對齊，放開琴鍵後再試。');
        } else return;
      } else {
        if (before.notes.some(note => note.midi === midi) && !before.remaining.some(note => note.midi === midi)) return;
        active.assessment = slowInput(expected, active.assessment, midi);
      }
      setAssessment(active.assessment);
      clearTimeout(wrongTimer.current);setWrongFlash(active.assessment.wrong>previousWrong);
      if(active.assessment.wrong>previousWrong)wrongTimer.current=setTimeout(()=>setWrongFlash(false),550);
      const after=nextGuidedGroup(ex,s.hands,active.assessment,expected);if(before?.tick!==after?.tick){held.current.next();setHintTick(null);}
      const matched=new Set(active.assessment.matches.map(m=>m.id));const next=expected.find(n=>!matched.has(n.id));setTick(next?.tick??ex.totalTicks);
      if(!next)complete(active);return;
    }
    if(active.kind!=='timed'||!['playing','countin'].includes(active.phase))return;
    const time=audioContext().currentTime+(timestamp-performance.now())/1000-active.start-s.latency/1000;
    if(time<-.3||time>ex.totalTicks*secondsPerTick(ex,s.bpm)+.3)return;
    active.assessment=assessInput(expected,active.assessment,midi,time,ex,s.bpm);setAssessment(active.assessment);
    if(source!=='midi')setNotice('畫面／電腦鍵盤適合單手慢練；雙手跟拍建議使用 MIDI。');
  }
  useMidiKeys(input, () => {
    held.current.clear();
    physical.current.clear();
    setPressed([]);
    abort('MIDI 裝置中斷，本次評分已中止，可重練原曲。');
  });
  usePracticeKeys(octave, step => setOctave(current => Math.max(1, Math.min(8, current + step))), input);
  const actions=useRef({abort,complete,countIn});actions.current={abort,complete,countIn};
  useEffect(()=>{
    const timer=setInterval(()=>{
      const active=run.current;if(!active)return;const {exercise:ex,settings:s}=current.current;const ctx=audioContext();const now=ctx.currentTime;const spt=secondsPerTick(ex,s.bpm);
      if(active.phase==='preview'){const left=Math.ceil(active.previewEnd-now);setCount(Math.max(0,left));if(left<=0)actions.current.countIn(active,now+.1);return;}
      if(active.phase==='slow')return;
      if(active.phase==='countin'){
        const firstBeat = ex.imported?.visits[0].beatTicks ?? ex.beatTicks;
        setCount(Math.max(1,Math.ceil((active.start-now)/(firstBeat*spt))));
        if(now>=active.start){active.phase=active.kind==='demo'?'demo':active.kind==='slow'?'slow':'playing';setPhase(active.phase);setNotice(active.phase==='slow'?'慢練中：彈對同一時點全部音符才前進。':active.phase==='demo'?'示範播放中；此曲已標記為已聆聽。':'演奏中，保持節奏，彈錯也繼續。');if(active.phase==='slow'){const next=expectedNotes(ex,s.hands)[0];setTick(next?.tick??0);active.cancel.forEach(cancel=>cancel());active.cancel=[];return;}}
      }
      const songSeconds=now-active.start;const ahead=now+.12;
      // Count-in always clicks; during performance the metronome toggle applies.
      while(active.start+active.nextClick*spt<ahead&&active.nextClick<ex.totalTicks){
        const at=active.start+active.nextClick*spt;const inCount=active.nextClick<0;
        const visit = inCount ? ex.imported?.visits[0] : measureAtTick(ex,active.nextClick);
        const beatTicks = visit?.beatTicks ?? ex.beatTicks;
        if(inCount||s.metronome){
          const barTick = inCount ? active.nextClick + ex.barTicks : visit ? active.nextClick - visit.start : active.nextClick % ex.barTicks;
          const unit=1920/Number(ex.meter.split('/')[1]);let offset=0;
          const accents = visit?.accents ?? ex.groups.map(g => { const at = offset; offset += g * unit; return at; });
          active.cancel.push(scheduleClick(Math.max(now,at),accents.includes(barTick)));
        }
        active.nextClick = Math.min(active.nextClick + beatTicks, inCount ? 0 : visit?.end ?? ex.totalTicks);
        if(active.kind==='slow'&&active.nextClick>=0)break;
      }
      if(active.kind==='demo'){
        while(active.nextEvent<active.tones.length&&active.start+active.tones[active.nextEvent].tick*spt<ahead){const tone=active.tones[active.nextEvent++];active.cancel.push(scheduleTone(tone.midi,Math.max(now,active.start+tone.tick*spt),tone.duration*spt*.95,.09));}
      }
      if(songSeconds>=0)setTick(Math.min(ex.totalTicks,songSeconds/spt));
      if(songSeconds>=ex.totalTicks*spt+(active.kind==='timed'?.3:0)){
        if(active.kind==='demo'){clearRun();setPhase('idle');setTick(-1);setNotice('示範結束。此曲已聆聽，可開始練習或換曲。');}
        else actions.current.complete(active);
      }
    },25);
    const visibility=()=>{if(document.hidden)actions.current.abort('分頁進入背景，本次評分已中止；回來後可重練原曲。');};document.addEventListener('visibilitychange',visibility);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visibility);token.current++;run.current?.cancel.forEach(cancel=>cancel());run.current=null;clearTimeout(wrongTimer.current);};
  },[]);
  const currentBar=tick>=0?(measureAtTick(exercise,tick)?.bar ?? Math.min(exercise.bars-1,Math.floor(tick/exercise.barTicks)))+1:null;
  const guidedGroup=useMemo(()=>phase==='slow'?nextGuidedGroup(exercise,settings.hands,assessment,expected):null,[phase,exercise,settings.hands,assessment,expected]);
  function toggleHint(){if(!guidedGroup||run.current?.phase!=='slow')return;if(hintTick===guidedGroup.tick)setHintTick(null);else{run.current.hintedGroups.add(guidedGroup.tick);setHintTick(guidedGroup.tick);}}
  const keyName = keyLabel(exercise.keyCount, exercise.key.endsWith('m')).toUpperCase();
  const phaseLabel = phase === 'preview' ? `預覽 ${count} 秒` : phase === 'countin' ? `預備 ${count}`
    : currentBar ? `第 ${currentBar} / ${exercise.bars} 小節` : phase === 'complete' ? '本輪完成' : '準備就緒';
  const fullscreenStatus = phase === 'slow' || phase === 'playing' ? `${phaseLabel} · ${assessment.matches.length} / ${expected.length} 音`
    : phase === 'demo' ? `示範 · ${phaseLabel}`
    : phase === 'preview' || phase === 'countin' || phase === 'complete' ? phaseLabel : notice;
  const replayLabel = range ? '重練段落' : '重練原曲';
  const startLabel = phase === 'aborted' || phase === 'complete' ? replayLabel : '開始練習';
  const ready = scoreReady && (!range || expected.length > 0);
  const start = () => void begin(settings.mode);
  const demo = () => void begin('demo', true);
  const stop = locked ? () => abort() : undefined;
  const skip = phase === 'preview' ? () => {
    const active = run.current;
    if (active) countIn(active, audioContext().currentTime + .1);
  } : undefined;
  return <>
    <div className="practice-workbench sight-workbench sight-practice-workbench"><aside>
    {piece && <SightOptions label="選擇曲目">{close => <section className="grade-panel library-picker" aria-label="預先生成的曲庫">
      <div className="grade-heading"><strong>選擇曲目</strong></div>
      <div className="grade-buttons" role="group" aria-label="曲庫級別">{[1, 2, 3, 4].map(grade =>
        <button type="button" key={grade} disabled={locked} className={piece.grade === grade ? 'active' : ''}
          aria-pressed={piece.grade === grade} onClick={() => { if (piece.grade !== grade) selectPiece(libraryPieces.find(p => p.grade === grade)!); }}>Grade {grade}</button>)}</div>
      <div className="library-titles" role="group" aria-label={`Grade ${piece.grade} 曲目`}>{gradePieces.map(item =>
        <button type="button" key={item.id} disabled={locked} aria-pressed={item.id === piece.id} onClick={() => { selectPiece(item); close(); }}>
          <span>{item.title}</span><small>{keyLabel(item.keyCount, item.key.endsWith('m')).toUpperCase()} · {item.meter} · {progressLabel(progress[item.id])}</small>
        </button>)}</div>
    </section>}</SightOptions>}
    <SightOptions label="練習設定">{() => <>
    <PracticeSettings key={piece?.id} value={settings} locked={locked} onApply={update}
      primary={(draft, patch) => <>{generated && <section className="grade-panel"><div className="grade-heading"><strong>鋼琴視奏分級</strong><span>獨立的鋼琴演奏難度設定</span></div><div className="grade-buttons">{sightProfiles.map(p=><button key={p.grade} disabled={locked} className={draft.grade===p.grade?'active':''} aria-pressed={draft.grade === p.grade} onClick={()=>patch(sanitizeSight({...draft,grade:p.grade}))}>Grade {p.grade}</button>)}</div><p>{sightProfiles[draft.grade-1].description} · {draft.grade===1?'雙手輪流演奏':'可雙手同奏，也可分手練習'}</p></section>}
<div className="sight-settings">      <label>練習方式<select value={draft.mode} onChange={e=>patch({mode:e.target.value as SightReadingSettings['mode']})}><option value="slow">引導慢練</option><option value="timed">跟拍挑戰</option></select></label>
      <label>聲部<select value={draft.hands} onChange={e=>patch(sanitizeSight({...draft,hands:e.target.value as SightReadingSettings['hands']}, imported?.initialBpm))}><option value="both">雙手</option><option value="right" disabled={!!imported && !availableHands.has('right')}>只練右手</option><option value="left" disabled={!!imported && !availableHands.has('left')}>只練左手</option></select></label>
      {generated && <label>短曲重點<select value={draft.focus} onChange={event => patch({ focus: event.target.value as SightReadingSettings['focus'] })}><option value="mixed">綜合</option><option value="double" disabled={!textureAvailable('double', draft.grade, draft.hands)}>雙音重點</option><option value="multi" disabled={!textureAvailable('multi', draft.grade, draft.hands)}>多音重點</option></select></label>}
      {draft.mode === 'slow' && <label>作答方式<select value={draft.attack} onChange={event => patch({ attack: event.target.value as SightReadingSettings['attack'] })}><option value="sequential">逐音慢練</option><option value="together">齊奏練習</option></select></label>}
</div>{generated && <p className="grade-hint">{textureHint(draft.grade, draft.hands)}</p>}</>}
      advanced={(draft, patch) => <div className="sight-settings">{generated && <label>樂曲長度<select value={draft.short?'short':'full'} onChange={e=>patch({short:e.target.value==='short'})}><option value="full">級別原長度</option><option value="short">4 小節 · 自訂短練</option></select></label>}
      <label>{draft.mode==='slow'?'示範速度':'速度'}<input aria-label="速度 BPM" type="number" {...sightTempoRange(imported?.initialBpm)} value={draft.bpm} onChange={e=>patch({bpm:+e.target.value})}/></label>
      {draft.mode==='timed'&&<><label>預覽時間<select value={draft.preview} onChange={e=>patch({preview:+e.target.value})}>{[0,15,30,60].map(n=><option key={n} value={n}>{n===0?'不預覽':`${n} 秒`}</option>)}</select></label>
      <label>延遲校正（ms）<input aria-label="延遲校正" type="number" min="-200" max="200" step="10" value={draft.latency} onChange={e=>patch({latency:+e.target.value})}/></label>
      <label className="sight-check"><input type="checkbox" checked={draft.metronome} onChange={e=>patch({metronome:e.target.checked})}/>節拍器</label></>}
</div>}
    />
    <label className="cursor-setting"><input type="checkbox" checked={settings.cursor} onChange={e=>setRound({exercise:baseExercise,settings:{...settings,cursor:e.target.checked}})}/>顯示游標</label>
    <details className="practice-help"><summary>{imported ? '操作說明' : '操作說明與分級依據'}</summary>{imported ? <small>依原譜的反覆記號前進。跟拍與示範使用設定的固定速度，延音線只需在起音時彈一次。</small> : <small>參照 <a target="_blank" rel="noreferrer" href={syllabusUrl}>ABRSM 鋼琴視奏分級</a> 設計核心練習；不含弱起、延長記號、變速、八度記號、踏板、琶音或裝飾音。本站分數不等同官方考試評分。</small>}    <p className="notation-help">{settings.mode==='slow'?'引導慢練不計時間，按開始即可彈；速度只影響示範播放。':'跟拍挑戰會按時間前進。'} 速度單位：{beatLabel(exercise)} = {settings.bpm} BPM · 拍組 {exercise.groups.join('+')} · {settings.mode==='slow'?'只判斷音高，不評節奏；延遲校正只用於跟拍挑戰。':'正校正值會扣除輸入延遲。只評音高與起音，不扣放鍵、力度或踏板分數。'}</p>
</details>
    </>}</SightOptions>
    </aside>
    <section className="sight-sheet">
      <div className="sight-toolbar"><div><strong>{exercise.title ?? keyName}</strong><span>{imported ? 'MusicXML' : `Grade ${exercise.grade}`} · {exercise.title && keyName + ' · '}{exercise.meter} · {exercise.bars} 小節{imported && ` · ♩ = ${settings.bpm}`}{settings.short?'（自訂長度）':''}</span></div>
        {listened && <span className="heard-badge">已聆聽 · 非首次視奏</span>}
      </div>
      {resume && <section className="import-resume" aria-label="上次練習設定">
        <p>上次：{resume.range ? rangeLabel(resume.range) : '全曲'} · {resume.hands === 'both' ? '雙手' : resume.hands === 'left' ? '左手' : '右手'} · {resume.mode === 'timed' ? '跟拍挑戰' : '引導慢練'} · {resume.mode === 'slow' ? '示範 ' : ''}{resume.bpm} BPM</p>
        <button type="button" disabled={locked} onClick={restoreImport}>恢復上次練習設定</button>
      </section>}
      {importedSource && <PracticeRangeControls score={importedSource} range={range} locked={locked} onChange={changeRange}/>}
      {piece && <LibraryProgress piece={piece} gradePieces={gradePieces} progress={progress} settings={settings} locked={locked}
        onSettings={update} onPiece={next => {
          if (locked) return;
          const step = nextPracticeStep(progress[next.id]);
          openRound({ exercise: next, settings: { ...settings, grade: next.grade, mode: step?.mode ?? 'slow', hands: step?.hands ?? 'both' } });
        }}/>}
      <SightTransport start={phase !== 'complete' ? { label: startLabel + ' →', onClick: start } : undefined}
        demo={{ label: '♫ 示範播放', onClick: demo }} stop={stop} skip={skip} ready={ready}
        next={imported ? undefined : { label: piece ? '下一首短曲' : '產生新曲 ↻', onClick: () => newExercise() }}/>
      <div className="sight-status" role="status"><span>{phaseLabel}</span><p>{range && !expected.length ? '所選段落在目前聲部沒有需要起音的音符，請改選聲部或範圍。' : notice}</p><strong>{assessment.matches.length} / {expected.length} 音</strong></div>
      {guidedGroup&&<Guidance attack={settings.attack} group={guidedGroup} showHint={hintTick===guidedGroup.tick} onToggle={toggleHint} wrong={wrongFlash}/>}
      <Score onReady={setScoreReady} guidedGroup={guidedGroup} wrong={wrongFlash} exercise={exercise} hands={settings.hands} tick={tick}
        cursor={settings.cursor} assessment={assessment} result={phase === 'complete'} fullscreenControls={
          <div className="score-fullscreen-controls">
            <SightTransport start={{ label: startLabel, onClick: start }} demo={{ label: '示範播放', onClick: demo }}
              stop={stop} skip={skip} ready={ready}/>
            <p role="status">{range && `${rangeLabel(range)} · `}{fullscreenStatus}</p>
          </div>
        }/>
      {piece && <details className="library-study"><summary>練習重點</summary><p>{piece.study}</p></details>}
    </section></div>
    {result&&<section className="sight-results"><h2>{result.mode==='slow'?'慢練完成，音符都找到了。':'保持音樂流動，每一拍都在進步。'}</h2>
      {result.mode==='slow'?<><p className="guided-result-label">{result.hintedGroups===undefined?'提示使用：未記錄':result.hintedGroups>0?'輔助練習 · 已使用提示，不列為無提示首次視奏':'無提示慢練'}{result.listened?' · 已聆聽示範':''}</p><div className="sight-result-grid guided-result-grid"><div><strong>{result.matched} / {result.expected}</strong><span>完成音數</span></div><div><strong>{result.wrong}</strong><span>答錯次數</span></div><div><strong>{result.hintedGroups??'未記錄'}</strong><span>使用提示組數</span></div></div><p>{settings.attack === 'together' ? '多音組需同時按住，起音相差須在 120 毫秒內。' : '逐音慢練可自由選擇作答順序。'} 每組提示只計一次。</p></>:<><div className="sight-result-grid"><div><strong>{result.pitchScore}%</strong><span>音高準確率</span></div><div><strong>{result.rhythmScore===null?'—':`${result.rhythmScore}%`}</strong><span>起音準拍率</span></div><div><strong>{result.wrong}</strong><span>錯音輸入</span></div><div><strong>{result.missed}</strong><span>漏音</span></div><div><strong>{result.extras}</strong><span>額外音（含錯音）</span></div></div><p>音高：匹配音數 ÷（應奏音數＋額外音數） · 節奏：準拍音數 ÷ 應奏音數。綠色為全部匹配，金色為和弦部分匹配，紅色為漏音；和弦以各音分別評估。</p></>}
      <div className="result-actions"><button onClick={()=>void begin(settings.mode)}>{replayLabel} →</button>{!imported && <button className="primary-button" onClick={()=>newExercise()}>{piece?'下一首短曲':'新曲 →'}</button>}</div>
    </section>}
    <ScreenPiano low={imported ? 21 : 36} high={108} octave={octave} setOctave={setOctave} pressed={pressed} onInput={input}/>
    <details className="sight-history"><summary>最近練習</summary>{history.length?<div className="history-scroll"><table><thead><tr><th>日期</th><th>曲目／級別</th><th>模式</th><th>音高</th><th>節奏</th><th>提示</th><th>示範</th></tr></thead><tbody>{history.map(record=><tr key={record.id}><td>{new Date(record.completedAt).toLocaleString('zh-HK',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</td><td>{record.importedTitle ?? `Grade ${record.grade}`}{record.practiceRange && ' · ' + rangeLabel(record.practiceRange)}{libraryById.has(record.exerciseId) && ' · ' + libraryById.get(record.exerciseId)!.title}</td><td>{record.mode==='slow'?(record.attack==='together'?'齊奏慢練':'引導慢練'):'跟拍挑戰'}{record.focus==='double'?' · 雙音':record.focus==='multi'?' · 多音':''} · {record.hands==='both'?'雙手':record.hands==='right'?'右手':'左手'}</td><td>{record.pitchScore}%</td><td>{record.rhythmScore===null?'—':`${record.rhythmScore}%`}</td><td>{record.mode==='slow'?(record.hintedGroups===undefined?'未記錄':record.hintedGroups>0?`輔助練習 · ${record.hintedGroups} 組`:'未使用'):'—'}</td><td>{record.listened?'已聆聽':'未聆聽'}</td></tr>)}</tbody></table></div>:<p>完成一輪後會儲存在此瀏覽器，最多保留 20 次。</p>}</details>
  </>;
}
