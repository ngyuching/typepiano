import { useEffect, useRef } from 'react';
import { pointerKey, shortcuts, type KeyEvent } from './attacks';
import { isBlack, pitchName } from './music';

const labels = Object.fromEntries(Object.entries(shortcuts).map(([key, offset]) => [offset, key.toUpperCase()]));

export function ScreenPiano({ low, high, octave, setOctave, pressed, onInput, hints = true }: {
  low: number; high: number; octave: number; setOctave: (octave: number) => void;
  pressed: readonly number[]; onInput: (event: KeyEvent) => void; hints?: boolean;
}) {
  const pitches = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  const whites = pitches.filter(midi => !isBlack(midi));
  const scroll = useRef<HTMLDivElement>(null);
  const start = whites.filter(midi => midi < octave * 12).length;
  function followOctave() {
    const scroller = scroll.current;
    if (scroller) scroller.scrollLeft = start * (scroller.querySelector('.white')?.getBoundingClientRect().width ?? 0);
  }
  useEffect(followOctave, [start]);
  return <details className="piano-drawer screen-piano" onToggle={followOctave}>
    <summary>畫面琴鍵與快捷鍵</summary>
    <div className="piano-shell">
      <div className="piano-controls"><div className="octave-control"><span>作答八度</span>
        <button aria-label="降低八度" disabled={octave <= 1} onClick={() => setOctave(octave - 1)}>−</button>
        <strong>C{octave}–B{octave}</strong><button aria-label="提高八度" disabled={octave >= 8} onClick={() => setOctave(octave + 1)}>+</button>
      </div></div>
      <div className="keyboard-scroll" ref={scroll}><div className="keyboard" style={{ width: 'calc(var(--key-size) * ' + whites.length + ')' }}>
        {pitches.map(midi => {
          const black = isBlack(midi);
          const position = whites.filter(n => n < midi).length;
          const shortcutOctave = Math.floor(midi / 12) - 1 === octave;
          const classes = ['piano-key', black ? 'black' : 'white', pressed.includes(midi) ? 'pressed' : '', shortcutOctave ? 'keyboard-octave' : ''].join(' ');
          return <button key={midi} data-midi={midi} aria-label={pitchName(midi)} className={classes}
            style={{ left: 'calc(var(--key-size) * ' + (position - (black ? .3 : 0)) + ')' }}
            onPointerDown={event => pointerKey(event, midi, 'on', onInput)}
            onLostPointerCapture={event => pointerKey(event, midi, 'off', onInput)}
            onClick={event => {
              if (event.detail !== 0) return;
              const key = { id: 'activate:' + midi, source: 'screen' as const, midi, timestamp: event.timeStamp };
              onInput({ ...key, kind: 'on' });
              onInput({ ...key, kind: 'off' });
            }}>
            {hints && <span className="key-name">{pitchName(midi)}</span>}{hints && shortcutOctave && <kbd>{labels[midi % 12]}</kbd>}
          </button>;
        })}
      </div></div>
    </div>
    <p>白鍵 1–7、黑鍵 Q/W/R/T/Y。上一個八度用 A–J 與 Z/X/C/V/B。左右方向鍵切換八度。滑鼠可逐音作答，齊奏可用多指觸控。</p>
  </details>;
}
