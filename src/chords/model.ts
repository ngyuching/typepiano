export const roots = [
  ['C', 0, 0], ['D♭', 1, 1], ['D', 1, 2], ['E♭', 2, 3], ['E', 2, 4], ['F', 3, 5],
  ['G♭', 4, 6], ['G', 4, 7], ['A♭', 5, 8], ['A', 5, 9], ['B♭', 6, 10], ['B', 6, 11],
] as const;
export const qualities = [
  { id: 'major', name: '大三和弦', suffix: '', intervals: [0, 4, 7], formula: ['1', '3', '5'], description: '根音、大三度、完全五度。明亮而穩定。' },
  { id: 'minor', name: '小三和弦', suffix: 'm', intervals: [0, 3, 7], formula: ['1', '♭3', '5'], description: '把大三和弦的三音降低半音，聽聽色彩的變化。' },
  { id: 'diminished', name: '減三和弦', suffix: 'dim', intervals: [0, 3, 6], formula: ['1', '♭3', '♭5'], description: '兩個小三度堆疊，帶有緊張、等待解決的感覺。' },
  { id: 'augmented', name: '增三和弦', suffix: 'aug', intervals: [0, 4, 8], formula: ['1', '3', '♯5'], description: '兩個大三度堆疊，把大三和弦的五音升高半音。' },
  { id: 'dominant7', name: '屬七和弦', suffix: '7', intervals: [0, 4, 7, 10], formula: ['1', '3', '5', '♭7'], description: '大三和弦加上小七度，常帶著回到主和弦的傾向。' },
  { id: 'major7', name: '大七和弦', suffix: 'maj7', intervals: [0, 4, 7, 11], formula: ['1', '3', '5', '7'], description: '大三和弦加上大七度，柔和中帶著細緻的張力。' },
  { id: 'minor7', name: '小七和弦', suffix: 'm7', intervals: [0, 3, 7, 10], formula: ['1', '♭3', '5', '♭7'], description: '小三和弦加上小七度，常用於流行與爵士音樂。' },
] as const;
export type Quality = typeof qualities[number]['id'];
export type Chord = ReturnType<typeof makeChord>;
export function makeChord(root: number, quality: Quality) {
  const [name, letterIndex, semitone] = roots[root];
  const definition = qualities.find(q => q.id === quality)!;
  const notes = definition.intervals.map((interval, index) => {
    const absoluteLetter = letterIndex + index * 2;
    const octave = 4 + Math.floor(absoluteLetter / 7);
    const letter = absoluteLetter % 7;
    const midi = 60 + semitone + interval;
    const alteration = midi - ((octave + 1) * 12 + [0, 2, 4, 5, 7, 9, 11][letter]);
    const accidental = alteration === -2 ? '𝄫' : alteration === -1 ? '♭' : alteration === 1 ? '♯' : alteration === 2 ? '𝄪' : '';
    return { midi, name: 'CDEFGAB'[letter] + accidental + octave, degree: definition.formula[index] };
  });
  return { root, quality, symbol: name + definition.suffix, name: name + ' ' + definition.name, definition, notes };
}
export type ChordSettings = { roots: number[]; qualities: Quality[]; muted: boolean };
export const defaultSettings: ChordSettings = { roots: [0, 2, 4, 5, 7, 9, 11], qualities: ['major', 'minor'], muted: false };
export function normalizeSettings(value: Partial<ChordSettings>): ChordSettings {
  const selectedRoots = Array.isArray(value.roots) ? [...new Set(value.roots.filter(r => Number.isInteger(r) && r >= 0 && r < 12))] : [];
  const selectedQualities = Array.isArray(value.qualities) ? [...new Set(value.qualities.filter(id => qualities.some(q => q.id === id)))] : [];
  return { roots: selectedRoots.length ? selectedRoots : [...defaultSettings.roots], qualities: selectedQualities.length ? selectedQualities : [...defaultSettings.qualities], muted: typeof value.muted === 'boolean' ? value.muted : false };
}
export type Attempt = { collected: number[]; errors: number; assisted: boolean };
export const emptyAttempt = (): Attempt => ({ collected: [], errors: 0, assisted: false });
export const isComplete = (chord: Chord, attempt: Attempt) => chord.notes.every(n => attempt.collected.includes(n.midi));
export function collect(chord: Chord, attempt: Attempt, midi: number): Attempt {
  if (isComplete(chord, attempt) || attempt.collected.includes(midi)) return attempt;
  return chord.notes.some(n => n.midi === midi) ? { ...attempt, collected: [...attempt.collected, midi] } : { ...attempt, errors: attempt.errors + 1 };
}
export function createRound(settings: ChordSettings, random = Math.random): Chord[] {
  const pool = settings.roots.flatMap(root => settings.qualities.map(quality => makeChord(root, quality)));
  if (!pool.length) throw new Error('請至少選擇一個根音與和弦種類。');
  let previous: Chord | undefined;
  return Array.from({ length: 10 }, () => {
    const candidates = pool.length > 1 ? pool.filter(c => c.symbol !== previous?.symbol) : pool;
    previous = candidates[Math.floor(random() * candidates.length)];
    return previous;
  });
}
export function summarize(attempts: Attempt[]) {
  return { firstRate: attempts.length ? Math.round(attempts.filter(a => !a.errors && !a.assisted).length / attempts.length * 100) : 0, errors: attempts.reduce((sum, a) => sum + a.errors, 0), assisted: attempts.filter(a => a.assisted).length };
}
