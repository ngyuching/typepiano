import { useEffect, useRef, useState } from 'react';
import { resumeAudio, scheduleTone } from '../audio';
import { useMidiKeys } from '../midi';
import { isBlack, pitchName } from '../music';
import { collect, createRound, defaultSettings, emptyAttempt, isComplete, makeChord, normalizeSettings, qualities, roots, summarize, type Attempt, type Chord, type ChordSettings, type Quality } from './model';
import './chords.css';

const storageKey = 'note-garden-chords-v1';
const pitches = Array.from({ length: 24 }, (_, i) => 60 + i);
const whites = pitches.filter(n => !isBlack(n));
const shortcuts: Record<string, number> = { '1': 0, '2': 2, '3': 4, '4': 5, '5': 7, '6': 9, '7': 11, q: 1, w: 3, r: 6, t: 8, y: 10 };
const labels: Record<number, string> = Object.fromEntries(Object.entries(shortcuts).map(([key, value]) => [value, key.toUpperCase()]));
function loadSettings() { try { return normalizeSettings(JSON.parse(localStorage.getItem(storageKey) || '{}')); } catch { return defaultSettings; } }

export function ChordLearning() {
  const [mode, setMode] = useState<'learn' | 'practice'>('learn');
  const [root, setRoot] = useState(0);
  const [quality, setQuality] = useState<Quality>('major');
  const [settings, setSettings] = useState(loadSettings);
  const [round, setRound] = useState<Chord[]>(() => createRound(settings));
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState<Attempt>(emptyAttempt);
  const attemptRef = useRef(attempt); attemptRef.current = attempt;
  const [results, setResults] = useState<Attempt[]>([]);
  const [finished, setFinished] = useState(false);
  const [hint, setHint] = useState(false);
  const [octave, setOctave] = useState(4);
  const [pressed, setPressed] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState('先選一個和弦，看看它由哪些音組成。');
  const stops = useRef<(() => void)[]>([]);
  const playbackId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chord = mode === 'learn' ? makeChord(root, quality) : round[index];
  const complete = isComplete(chord, attempt);
  const reveal = mode === 'learn' || hint || complete;
  function stop() {
    playbackId.current++; stops.current.forEach(cancel => cancel()); stops.current = [];
    clearTimeout(timer.current); clearTimeout(flashTimer.current); setPlaying(false); setPressed(null);
  }
  useEffect(() => () => { playbackId.current++; stops.current.forEach(cancel => cancel()); clearTimeout(timer.current); clearTimeout(flashTimer.current); }, []);
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Storage is optional. */ } }, [settings]);
  function resetAttempt() { const next = emptyAttempt(); attemptRef.current = next; setAttempt(next); setHint(false); setOctave(4); }
  function start() { stop(); setRound(createRound(settings)); setIndex(0); setResults([]); setFinished(false); resetAttempt(); setMode('practice'); setMessage('看和弦名稱，逐音彈出原位組成音；八度也要正確。'); }
  function assist() { const next = { ...attemptRef.current, assisted: true }; attemptRef.current = next; setAttempt(next); }
  async function listen(arpeggio: boolean) {
    stop();
    if (mode === 'practice' && !complete) assist();
    const id = playbackId.current;
    try {
      const ctx = await resumeAudio(); if (id !== playbackId.current) return;
      setPlaying(true);
      const at = ctx.currentTime + .03;
      stops.current = chord.notes.map((note, i) => scheduleTone(note.midi, at + (arpeggio ? i * .38 : 0), .85, .15 / chord.notes.length));
      timer.current = setTimeout(() => { setPlaying(false); stops.current = []; }, (arpeggio ? (chord.notes.length - 1) * 380 : 0) + 950);
    } catch { if (id === playbackId.current) { setPlaying(false); setMessage('無法播放聲音，仍可查看琴鍵並繼續練習。'); } }
  }
  function submit(midi: number) {
    if (finished || (mode === 'practice' && isComplete(chord, attemptRef.current))) return;
    stop(); setPressed(midi); flashTimer.current = setTimeout(() => setPressed(null), 350);
    if (!settings.muted) {
      const id = playbackId.current;
      void resumeAudio().then(ctx => { if (id === playbackId.current) stops.current.push(scheduleTone(midi, ctx.currentTime, .55, .09)); }).catch(() => { if (id === playbackId.current) setMessage('無法播放聲音，仍可繼續練習。'); });
    }
    if (mode === 'learn') { setMessage(`你彈了 ${chord.notes.find(n => n.midi === midi)?.name ?? pitchName(midi)}，也可以試聽整個和弦。`); return; }
    const previous = attemptRef.current;
    const next = collect(chord, previous, midi); attemptRef.current = next; setAttempt(next);
    setMessage(isComplete(chord, next) ? '集齊了！看看組成音，再前往下一題。' : next.errors > previous.errors ? `${pitchName(midi)} 不是本題指定音高，請再試一次；留意八度。` : `已集齊 ${next.collected.length} / ${chord.notes.length} 個音。`);
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && (e.target.matches('input,select,textarea') || e.target.isContentEditable))) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setOctave(o => Math.max(4, Math.min(5, o + (e.key === 'ArrowRight' ? 1 : -1)))); return; }
      const offset = shortcuts[e.key.toLowerCase()]; if (offset !== undefined) { e.preventDefault(); submit((octave + 1) * 12 + offset); }
    }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  function next() {
    if (!complete) return;
    const completedAttempt = attemptRef.current;
    stop(); setResults(previous => [...previous, completedAttempt]);
    if (index === round.length - 1) { setFinished(true); setMessage('本輪完成。'); }
    else { setIndex(index + 1); resetAttempt(); setMessage('新的一題，慢慢把組成音找齊。'); }
  }
  function toggle<T,>(list: T[], item: T) { return list.includes(item) ? list.length > 1 ? list.filter(v => v !== item) : list : [...list, item]; }
  useMidiKeys(event => { if (event.kind === 'on') submit(event.midi); }, () => { stop(); setMessage('MIDI 連線已變更，可用畫面琴鍵繼續。'); });
  const stats = summarize(results);
  return <main className="chord-page">
    <section className="intro"><div><div className="eyebrow">BUILD · LISTEN · PLAY</div><h1>把音符，組成和弦。</h1><p>從組成音開始，聽見和弦的色彩，再親手彈出來。</p></div><div className="chord-badge">CHORD LAB<span>原位 · 逐音學習</span></div></section>
    <div className="segmented chord-modes" aria-label="和弦學習方式"><button className={mode === 'learn' ? 'selected' : ''} aria-pressed={mode === 'learn'} onClick={() => { stop(); resetAttempt(); setMode('learn'); setFinished(false); setMessage('選擇根音與種類，探索和弦的組成。'); }}>認識和弦</button><button className={mode === 'practice' ? 'selected' : ''} aria-pressed={mode === 'practice'} onClick={start}>彈奏練習</button></div>
    {mode === 'learn' ? <section className="chord-selectors"><label>根音<select value={root} onChange={e => { stop(); setRoot(+e.target.value); }}>{roots.map(([name], i) => <option key={i} value={i}>{name}</option>)}</select></label><label>和弦種類<select value={quality} onChange={e => { stop(); setQuality(e.target.value as Quality); }}>{qualities.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label></section> : <details className="chord-options"><summary>練習題庫設定 · 下次開始新一輪生效</summary><fieldset><legend>根音（至少保留一項）</legend>{roots.map(([name], i) => <label key={i}><input type="checkbox" checked={settings.roots.includes(i)} onChange={() => setSettings(s => ({ ...s, roots: toggle(s.roots, i) }))}/>{name}</label>)}</fieldset><fieldset><legend>和弦種類（至少保留一項）</legend>{qualities.map(q => <label key={q.id}><input type="checkbox" checked={settings.qualities.includes(q.id)} onChange={() => setSettings(s => ({ ...s, qualities: toggle(s.qualities, q.id) }))}/>{q.name}</label>)}</fieldset><button className="primary-button" onClick={start}>套用並開始新一輪</button></details>}
    {finished ? <section className="chord-card chord-results"><div className="eyebrow">SESSION COMPLETE</div><h2>10 個和弦，完成了。</h2><div className="result-stats"><span><strong>{stats.firstRate}%</strong>首次答對率</span><span><strong>{stats.errors}</strong>錯音次數</span><span><strong>{stats.assisted}</strong>使用協助題數</span></div><p>首次答對需沒有錯音，也沒有使用提示或示範。</p><button className="primary-button" onClick={start}>再練一輪 →</button></section> : <>
    <section className="chord-card" aria-label="目前和弦"><div className="chord-card-top"><span className="eyebrow">{mode === 'learn' ? 'MEET THE CHORD' : `第 ${index + 1} / 10 題`}</span><span>原位 · 根音在最低音</span></div><h2 className="chord-symbol">{chord.symbol}</h2><p className="chord-full-name">{chord.name}</p>
      {reveal ? <><p className="chord-description">{chord.definition.description}</p><div className="chord-tones">{chord.notes.map(note => <div key={note.midi}><span>{note.degree}</span><strong>{note.name}</strong></div>)}</div><p className="chord-formula">以大音階級數表示：{chord.definition.formula.join(' · ')}<span>♭ 降半音，♯ 升半音；𝄫 降兩個半音。</span></p></> : <div className="chord-challenge"><p>從 {roots[chord.root][0]}4 開始，向上彈出 {chord.notes.length} 個組成音。</p><div aria-label="已集齊音數">{chord.notes.map((_, i) => <span key={i} className={i < attempt.collected.length ? 'collected' : ''}>{i < attempt.collected.length ? '✓' : '·'}</span>)}</div><p>不必同時按，順序不限；音名與八度都要正確。</p></div>}
      <div className="chord-actions">{mode === 'practice' && !complete && <button aria-pressed={hint} onClick={() => { if (!hint) assist(); setHint(!hint); }}>{hint ? '隱藏提示' : '顯示提示'}</button>}<button disabled={settings.muted} onClick={() => void listen(false)}>{mode === 'practice' ? '示範齊奏' : '試聽齊奏'}</button><button disabled={settings.muted} onClick={() => void listen(true)}>{mode === 'practice' ? '示範分解' : '試聽分解'}</button>{playing && <button onClick={stop}>停止播放</button>}{mode === 'practice' && complete && <button className="primary-button" onClick={next}>{index === 9 ? '查看結果 →' : '下一題 →'}</button>}</div>
      {mode === 'practice' && <p className="chord-round-info">本題錯音 {attempt.errors} 次 · {attempt.assisted ? '已使用協助' : '尚未使用協助'}</p>}
    </section>
    <details className="piano-drawer"><summary>畫面琴鍵與快捷鍵</summary><section className="piano-section" aria-label="和弦鋼琴"><div className="piano-heading"><h2>{mode === 'learn' ? '看看位置，也彈彈看。' : '把組成音，逐一找齊。'}</h2><p>C4–B5 · 中央 C = C4</p></div><div className="piano-shell"><div className="piano-controls"><div className="octave-control"><span>作答八度</span><button aria-label="降低八度" disabled={octave === 4} onClick={() => setOctave(4)}>←</button><strong>C{octave}–B{octave}</strong><button aria-label="提高八度" disabled={octave === 5} onClick={() => setOctave(5)}>→</button></div><div className="piano-actions"><button aria-pressed={!settings.muted} onClick={() => { stop(); setSettings(s => ({ ...s, muted: !s.muted })); }}>{settings.muted ? '♩ 聲音關閉' : '♫ 聲音開啟'}</button></div></div><div className="keyboard-scroll"><div className="keyboard" style={{ width: whites.length * 46 }}>{pitches.map(midi => {
      const black = isBlack(midi); const position = whites.filter(n => n < midi).length;
      const tone = chord.notes.find(n => n.midi === midi);
      const highlighted = (reveal && !!tone) || attempt.collected.includes(midi);
      return <button key={midi} data-midi={midi} aria-label={`琴鍵 ${pitchName(midi)}`} aria-pressed={highlighted || pressed === midi} className={`piano-key ${black ? 'black' : 'white'} ${highlighted || pressed === midi ? 'pressed' : ''} ${Math.floor(midi / 12) - 1 === octave ? 'keyboard-octave' : ''}`} style={{ left: black ? position * 46 - 14 : position * 46 }} onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); submit(midi); }} onClick={e => { if (e.detail === 0) submit(midi); }}><span className="key-name">{reveal && tone ? tone.name : pitchName(midi)}</span>{Math.floor(midi / 12) - 1 === octave && <kbd>{labels[midi % 12]}</kbd>}</button>;
    })}</div></div><div className="piano-footnote"><span><i/> 綠色底線標示目前快捷鍵八度</span><span>← → 切換八度</span></div></div><p className="keyboard-help">白鍵 1–7 ／ 黑鍵 Q W R T Y ／ 點擊琴鍵或連接 MIDI 也能作答</p></section></details>
    </>}
    <div className="feedback chord-feedback" role="status" aria-live="polite">{message}</div><details className="practice-help"><summary>和弦與操作小提醒</summary><p>和弦是數個音的組合。原位以根音為最低音，這裡先練習根音、三音、五音，再加入七音。音程公式以根音的大音階為參照。</p><p>同一琴鍵可能有不同音名，例如 D♭ 與 C♯；減和弦有時需要重降記號，例如 G♭dim 的五音 D𝄫。琴鍵相同，樂理拼寫各有意義。</p><p>每題集齊後按「下一題」。使用提示或示範會記錄為協助；錯音不會清空已找到的音。練習只接收琴鍵輸入，不分析麥克風。</p></details><footer>NOTE GARDEN <span>每個和弦，都是一種色彩。</span></footer>
  </main>;
}
