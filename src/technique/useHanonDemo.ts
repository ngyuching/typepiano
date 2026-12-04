import { useEffect, useRef, useState } from 'react';
import { resumeAudio, scheduleTone } from '../audio';
import type { Hands } from '../pianoGrades';
import { demonstrationNotes, secondsPerTick, type PracticeScore } from '../sight/engine';
import { hanonNoteTicks } from './score';

const demoBpm = 60;
const lookahead = .1;

export function useHanonDemo(score: PracticeScore, hands: Hands) {
  const [index, setIndex] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelRef.current?.(), []);

  function stop() {
    cancelRef.current?.();
    setIndex(null);
  }

  async function start() {
    if (cancelRef.current) return;

    let timer: ReturnType<typeof setInterval> | undefined;
    let scheduled: { until: number; cancel: () => void }[] = [];
    function cancel() {
      clearInterval(timer);
      for (const tone of scheduled) tone.cancel();
      scheduled = [];
      cancelRef.current = null;
    }
    cancelRef.current = cancel;
    setIndex(0);
    setError(false);

    try {
      const context = await resumeAudio();
      if (cancelRef.current !== cancel) return;

      const notes = demonstrationNotes(score, hands);
      const tickSeconds = secondsPerTick(score, demoBpm);
      const startTime = context.currentTime + lookahead;
      const lastIndex = notes[notes.length - 1].tick / hanonNoteTicks;
      let nextNote = 0;

      function update() {
        const now = context.currentTime;
        const elapsed = now - startTime;
        scheduled = scheduled.filter(tone => tone.until > now);
        if (elapsed >= score.totalTicks * tickSeconds) {
          stop();
          return;
        }
        while (nextNote < notes.length) {
          const note = notes[nextNote];
          const at = startTime + note.tick * tickSeconds;
          if (at > now + lookahead) break;
          nextNote += 1;
          const duration = note.duration * tickSeconds * .95;
          if (at + duration <= now) continue;
          scheduled.push({
            until: Math.max(at, now) + duration + .02,
            cancel: scheduleTone(note.midi, at, duration, hands === 'both' ? .085 : .13),
          });
        }
        const currentIndex = Math.floor(elapsed / (hanonNoteTicks * tickSeconds));
        setIndex(Math.max(0, Math.min(lastIndex, currentIndex)));
      }

      timer = setInterval(update, 25);
      update();
    } catch {
      if (cancelRef.current !== cancel) return;
      stop();
      setError(true);
    }
  }

  return { index, error, start, stop, isPlaying: () => cancelRef.current !== null };
}
