import { useEffect, useRef, type PointerEvent } from 'react';

export type KeyEvent = { kind: 'on' | 'off'; id: string; midi: number; timestamp: number; source: 'midi' | 'keyboard' | 'screen' };
export const CHORD_WINDOW_MS = 120;

export class HeldKeys {
  private held = new Map<string, { midi: number; timestamp: number; fresh: boolean }>();
  private invalid = false;

  apply(event: KeyEvent) {
    if (event.kind === 'off') {
      this.held.delete(event.id);
      if (!this.held.size) this.invalid = false;
      return false;
    }
    if (this.held.has(event.id)) return false;
    this.held.set(event.id, { midi: event.midi, timestamp: event.timestamp, fresh: true });
    return true;
  }

  evaluate(target: readonly number[]): 'waiting' | 'wrong' | 'late' | 'retry' | 'correct' {
    if (this.invalid) return 'retry';
    const presses = [...this.held.values()];
    const times = presses.filter(press => press.fresh).map(press => press.timestamp);
    if (presses.some(press => !target.includes(press.midi) || !press.fresh)) {
      this.invalid = true;
      return 'wrong';
    }
    if (Math.max(...times) - Math.min(...times) > CHORD_WINDOW_MS) {
      this.invalid = true;
      return 'late';
    }
    const distinct = new Set(presses.map(press => press.midi));
    return distinct.size === target.length ? 'correct' : 'waiting';
  }

  matchingCount(target: readonly number[]) {
    if (this.invalid) return 0;
    return new Set([...this.held.values()].filter(key => key.fresh && target.includes(key.midi)).map(key => key.midi)).size;
  }

  next() {
    for (const press of this.held.values()) press.fresh = false;
    this.invalid = false;
  }

  clear() {
    this.held.clear();
    this.invalid = false;
  }
}

export const shortcuts: Record<string, number> = { '1': 0, '2': 2, '3': 4, '4': 5, '5': 7, '6': 9, '7': 11, q: 1, w: 3, r: 6, t: 8, y: 10 };
const lowerShortcuts: Record<string, number> = { a: 0, s: 2, d: 4, f: 5, g: 7, h: 9, j: 11, z: 1, x: 3, c: 6, v: 8, b: 10 };
export function usePracticeKeys(octave: number, changeOctave: (step: number) => void, onInput: (event: KeyEvent) => void) {
  const callbacks = useRef({ octave, changeOctave, onInput });
  callbacks.current = { octave, changeOctave, onInput };
  useEffect(() => {
    const pressed = new Map<string, KeyEvent>();
    function release(code: string, timestamp: number) {
      const note = pressed.get(code);
      if (!note) return;
      pressed.delete(code);
      callbacks.current.onInput({ ...note, kind: 'off', timestamp });
    }
    function down(event: KeyboardEvent) {
      const target = event.target;
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || (target instanceof HTMLElement && (target.matches('input, select, textarea') || target.isContentEditable))) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        callbacks.current.changeOctave(event.key === 'ArrowRight' ? 1 : -1);
        return;
      }
      const key = event.key.toLowerCase();
      const upper = shortcuts[key];
      const offset = upper ?? lowerShortcuts[key];
      const midi = (callbacks.current.octave + (upper === undefined ? 0 : 1)) * 12 + offset;
      if (!Number.isInteger(midi) || midi < 21 || midi > 108 || pressed.has(event.code)) return;
      event.preventDefault();
      const note: KeyEvent = { id: 'key:' + event.code, midi, timestamp: event.timeStamp, kind: 'on', source: 'keyboard' };
      pressed.set(event.code, note);
      callbacks.current.onInput(note);
    }
    const up = (event: KeyboardEvent) => release(event.code, event.timeStamp);
    const blur = () => { for (const code of pressed.keys()) release(code, performance.now()); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
}

export function pointerKey(event: PointerEvent<HTMLButtonElement>, midi: number, kind: KeyEvent['kind'], input: (event: KeyEvent) => void) {
  if (kind === 'on') {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  input({ kind, id: 'pointer:' + event.pointerId, midi, timestamp: event.timeStamp, source: 'screen' });
}
