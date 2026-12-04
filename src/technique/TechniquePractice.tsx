import { useMemo, useRef, useState } from 'react';
import { HeldKeys } from '../attacks';
import { useMidiKeys } from '../midi';
import { pitchName } from '../music';
import { handLabels, type Hands } from '../pianoGrades';
import { Score } from '../sight/Score';
import { emptyAssessment } from '../sight/engine';
import '../sight/sight.css';
import { hanonSteps, sectionLabels, studies, type Section } from './hanon';
import { hanonGuides } from './hanonGuides';
import { hanonNoteTicks, hanonScore } from './score';
import { useHanonDemo } from './useHanonDemo';
import './technique.css';

const fingerNames = ['', '拇指', '食指', '中指', '無名指', '小指'];
const assessment = emptyAssessment();
const waitingForPair = '請一起彈下左右手的音。';
type Choices = { study: number; hands: Hands; section: Section };

function Round({ study, hands, section }: Choices) {
  const steps = useMemo(() => hanonSteps(study, section), [study, section]);
  const score = useMemo(() => hanonScore('hanon-' + study + '-' + section, steps), [steps, study, section]);
  const keys = useRef(new HeldKeys());
  const position = useRef(0);
  const [index, setIndex] = useState(0);
  const [errors, setErrors] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [wrong, setWrong] = useState(false);
  const [ready, setReady] = useState(false);
  const demo = useHanonDemo(score, hands);
  const listening = demo.index !== null;
  const activeHands = hands === 'both' ? (['right', 'left'] as const) : [hands];
  const done = index === steps.length;
  const displayIndex = demo.index ?? Math.min(index, steps.length - 1);
  const step = steps[displayIndex];
  const showWrong = !listening && wrong;
  const message = listening ? '示範播放中' : demo.error ? '無法播放示範，仍可用 MIDI 練習。'
    : done ? '可以重練本段，或選擇下一首。' : feedback || (ready ? '彈出游標處的音。' : '正在準備樂譜…');

  function toggleDemo() {
    if (demo.isPlaying()) {
      demo.stop();
      return;
    }
    keys.current.clear();
    setFeedback(previous => previous === waitingForPair ? '' : previous);
    void demo.start();
  }

  function restart() {
    keys.current.clear();
    position.current = 0;
    setIndex(0);
    setErrors(0);
    setWrong(false);
    setFeedback('');
  }

  useMidiKeys(event => {
    const target = steps[position.current];
    if (!ready || !target || demo.isPlaying()) return;
    const fresh = keys.current.apply(event);
    if (!fresh) {
      if (event.kind === 'off' && !keys.current.matchingCount(activeHands.map(hand => target[hand]))) {
        setFeedback(previous => previous === waitingForPair ? '' : previous);
      }
      return;
    }
    const outcome = hands === 'both' ? keys.current.evaluate([target.right, target.left]) : event.midi === target[hands] ? 'correct' : 'wrong';
    if (outcome === 'retry') return;
    if (outcome === 'correct') {
      // The shared MIDI provider filters held-key repeats. Discard the completed
      // pair here so overlapping releases also work when playing legato.
      keys.current.clear();
      position.current += 1;
      setIndex(position.current);
      setFeedback('');
      setWrong(false);
    } else if (outcome === 'waiting') {
      setWrong(false);
      setFeedback(waitingForPair);
    } else {
      setWrong(true);
      setErrors(count => count + 1);
      setFeedback(outcome === 'late' ? '雙手起音相隔太久，請放開後再一起彈。' : '彈到了 ' + pitchName(event.midi) + '，請' + (hands === 'both' ? '放開後再試。' : '再看一次音高和八度。'));
    }
  }, () => {
    keys.current.clear();
    setWrong(false);
    setFeedback('已保留進度，接回 MIDI 後從目前的音繼續。');
  });

  return <section className="sheet-card hanon-sheet" aria-label="哈農練習樂譜">
    <div className="studio-score-toolbar"><div><h2>哈農第 {study} 首</h2>
      <span>C 大調 · 2/4 拍 · {handLabels[hands]} · {sectionLabels[section]}</span></div>
      <div className="hanon-actions">
        <button className="hanon-demo" onClick={toggleDemo} disabled={!ready && !listening}>{listening ? '停止播放' : '試聽示範'}</button>
        <button onClick={restart} disabled={listening}>重練本段</button>
      </div>
    </div>
    <div className="hanon-location"><strong>{done && !listening ? '本段完成' : sectionLabels[step.direction] + ' · 第 ' + step.bar + ' 小節'}</strong>
      <span>{index} / {steps.length} 組</span></div>
    <progress aria-label="練習進度" max={steps.length} value={index}/>
    <Score exercise={score} hands={hands} tick={displayIndex * hanonNoteTicks} cursor={listening || !done} result={false}
      assessment={assessment} onReady={setReady}/>
    <div className={'hanon-cue' + (showWrong ? ' wrong' : '')} aria-label="目前指法">
      {done && !listening ? <strong>已完成哈農第 {study} 首{sectionLabels[section]}練習</strong> : activeHands.map(hand => <div key={hand}>
        <span>{handLabels[hand]}</span><strong>{pitchName(step[hand])}</strong><b>{step.finger[hand]}</b><span>{fingerNames[step.finger[hand]]}</span>
      </div>)}
    </div>
    <div className={'reading-feedback' + (showWrong ? ' wrong' : '')} role="status">
      <span>{message}</span>
      <span>失誤 {errors} 次</span>
    </div>
  </section>;
}

export default function TechniquePractice() {
  const [study, setStudy] = useState(1);
  const [hands, setHands] = useState<Hands>('both');
  const [section, setSection] = useState<Section>('full');
  const guide = hanonGuides[study - 1];
  return <main className="hanon-page sight-main">
    <div className="intro"><div><h1>指法練習</h1><p>連接 MIDI 鍵盤，跟著譜上的指號慢練。</p></div></div>
    <div className="practice-workbench sight-workbench">
      <aside>
        <fieldset className="grade-panel hanon-picker"><legend>哈農練習曲</legend><div className="hanon-studies">
          {studies.map((_, i) => <button key={i} aria-label={'哈農第 ' + (i + 1) + ' 首'} aria-pressed={study === i + 1}
            onClick={() => setStudy(i + 1)}>{i + 1}</button>)}
        </div></fieldset>
        <div className="studio-fields">
          <label className="hanon-mobile-picker">哈農練習曲<select value={study} onChange={e => setStudy(Number(e.target.value))}>
            {studies.map((_, i) => <option key={i} value={i + 1}>第 {i + 1} 首</option>)}</select></label>
          <label>練習手別<select value={hands} onChange={e => setHands(e.target.value as Hands)}>
            {(['right','left','both'] as const).map(hand => <option value={hand} key={hand}>{handLabels[hand]}</option>)}</select></label>
          <label>練習段落<select value={section} onChange={e => setSection(e.target.value as Section)}>
            {(['full','up','down'] as const).map(value => <option value={value} key={value}>{sectionLabels[value]}</option>)}</select></label>
        </div>
        <details className="practice-help"><summary>指號與作答方式</summary>
          <p>1 拇指、2 食指、3 中指、4 無名指、5 小指。照譜選用手指，MIDI 核對音高與八度。雙手需在 120 毫秒內一起按住兩個音。</p>
          <p>全曲從上行彈到下行收尾，每輪彈一遍。切換曲目、手別或段落後會重新開始。</p>
        </details>
      </aside>
      <div className="hanon-practice">
        <details className="hanon-guide" open>
          <summary><span>練習要點</span><strong>{guide.title}</strong></summary>
          <dl>
            <div><dt>練什麼</dt><dd>{guide.focus}</dd></div>
            <div><dt>怎麼練</dt><dd>{guide.method}</dd></div>
            <div><dt>怎樣算彈穩</dt><dd>{guide.check}</dd></div>
          </dl>
        </details>
        <Round key={study + '/' + hands + '/' + section} study={study} hands={hands} section={section}/>
      </div>
    </div>
    <details className="practice-help hanon-credit"><summary>曲譜來源</summary>
      <p>Charles-Louis Hanon《鋼琴練指法》第一部，第 1–10 首。音型與指號依 Steve Taylor、Javier Ruiz-Alma 的 Mutopia 版改編，補齊重複音型指號並分段呈現。 <a href="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2037" target="_blank" rel="noreferrer">查看原譜</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">曲譜資料授權 CC BY-SA 4.0</a></p>
    </details>
  </main>;
}
