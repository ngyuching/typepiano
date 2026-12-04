import type { KeyEvent } from '../attacks';
import { assessInput, emptyAssessment, secondsPerTick, TPQ, type PracticeScore } from './engine';
import type { TwoVoiceNote } from './twoVoiceScore';

type Checkpoint = { tick: number; attacks: TwoVoiceNote[]; holds: TwoVoiceNote[] };
type Feedback = 'wrong' | 'early' | null;

export class GuidedVoicePractice {
  private readonly checkpoints: Checkpoint[];
  private index = 0;
  private readonly down = new Map<string, TwoVoiceNote>();
  private readonly active = new Set<string>();
  readonly earlyReleases = new Set<string>();
  readonly holdCount: number;
  assessment = emptyAssessment();
  feedback: Feedback = null;

  constructor(notes: TwoVoiceNote[]) {
    const attacksByTick = new Map<number, TwoVoiceNote[]>();
    for (const note of notes) {
      const attacks = attacksByTick.get(note.tick) ?? [];
      attacks.push(note);
      attacksByTick.set(note.tick, attacks);
    }
    this.checkpoints = [...attacksByTick].map(([tick, attacks]) => ({
      tick, attacks, holds: notes.filter(note => note.tick < tick && tick < note.end),
    }));
    this.holdCount = new Set(this.checkpoints.flatMap(step => step.holds.map(note => note.id))).size;
  }

  get step() { return this.checkpoints[this.index]; }

  get missingHolds() { return this.step?.holds.filter(note => !this.active.has(note.id)) ?? []; }

  get pendingAttacks() { return this.step?.attacks.filter(note => !this.active.has(note.id)) ?? []; }

  get visibleAssessment() {
    const provisional = this.step?.attacks.filter(note => this.active.has(note.id)) ?? [];
    return { ...this.assessment, matches: this.assessment.matches.concat(provisional.map(({ id }) => ({ id, deltaMs: 0, onTime: false }))) };
  }

  input(event: KeyEvent) {
    if (!this.step) return;
    if (event.kind === 'off') {
      const note = this.down.get(event.id);
      if (!note) return;
      this.down.delete(event.id);
      this.active.delete(note.id);
      if (this.step.holds.includes(note)) {
        this.earlyReleases.add(note.id);
        this.feedback = 'early';
      }
      return;
    }
    if (this.down.has(event.id)) return;
    const missing = this.missingHolds;
    const repair = missing.find(note => note.midi === event.midi);
    const attack = this.pendingAttacks.find(note => note.midi === event.midi);
    if (missing.length && !repair) {
      this.feedback = 'early';
      return;
    }
    const note = repair ?? attack;
    if (!note) {
      if (this.step.attacks.some(note => note.midi === event.midi) || this.step.holds.some(note => note.midi === event.midi)) return;
      this.assessment = { ...this.assessment, extras: this.assessment.extras + 1, wrong: this.assessment.wrong + 1 };
      this.feedback = 'wrong';
      return;
    }
    this.down.set(event.id, note);
    this.active.add(note.id);
    this.feedback = null;
    if (this.pendingAttacks.length || this.missingHolds.length) return;
    this.assessment = this.visibleAssessment;
    this.index++;
  }
}

export class TimedVoicePractice {
  readonly holds: TwoVoiceNote[];
  private readonly holdById: Map<string, TwoVoiceNote>;
  private readonly pressedHolds = new Map<string, TwoVoiceNote>();
  readonly earlyReleases = new Set<string>();
  assessment = emptyAssessment();

  constructor(private score: PracticeScore, private notes: TwoVoiceNote[], private bpm: number) {
    this.holds = notes.filter(note => note.end - note.tick >= TPQ * 2);
    this.holdById = new Map(this.holds.map(note => [note.id, note]));
  }

  get heldCount() {
    return this.assessment.matches.filter(note => this.holdById.has(note.id) && !this.earlyReleases.has(note.id)).length;
  }

  input(event: KeyEvent, elapsedSeconds: number) {
    if (event.kind === 'off') {
      const note = this.pressedHolds.get(event.id);
      if (!note) return;
      this.pressedHolds.delete(event.id);
      const tolerance = Math.min(.12, 15 / this.bpm);
      if (elapsedSeconds < note.end * secondsPerTick(this.score, this.bpm) - tolerance) this.earlyReleases.add(note.id);
      return;
    }
    const count = this.assessment.matches.length;
    this.assessment = assessInput(this.notes, this.assessment, event.midi, elapsedSeconds, this.score, this.bpm);
    const match = this.assessment.matches[count];
    const hold = match && this.holdById.get(match.id);
    if (hold) this.pressedHolds.set(event.id, hold);
  }
}
