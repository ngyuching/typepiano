import type { Hand } from '../pianoGrades';

// Adapted from Mutopia's edition of Hanon, Part I (Schirmer, 1900).
// Score data and suggested fingerings: CC BY-SA 4.0. See the credit on the practice page.
// Each pattern lists notes, right-hand fingers, then left-hand fingers.
type Pattern = readonly [notes: string, right: string, left: string];
type Study = { up: Pattern; down: Pattern; lastUp?: Pattern; lastDown?: Pattern; downBars?: number };
export const studies: readonly Study[] = [
  { up: ['CEFGAGFE', '12345432', '54321234'], down: ['GEDCBCDE', '54321234', '12345432'], downBars: 15 },
  { up: ['CEAGFGFE', '12543432', '53123234'], down: ['GDBCDCDE', '52123234', '13543432'] },
  { up: ['CEAGFEFG', '12543234', '53123432'], down: ['GDBCDEDC', '52123432', '13543234'] },
  { up: ['CDCEAGFE', '12125432', '54531234'], down: ['GFGDBCDE', '54521234', '12135432'] },
  { up: ['CAGAFGEF', '15453423', '51213243'], down: ['CDCEDFEG', '12132435', '54534231'] },
  { up: ['CAGAFAEA', '15453525', '51213141'], down: ['GBCBDBEB', '51213141', '15453525'],
    lastUp: ['CAGAFAED', '15453521', '51213145'], lastDown: ['GBCBDBED', '51213143', '15453523'] },
  { up: ['CEDFEGFE', '13243543', '53423134'], down: ['GEFDECDE', '53423134', '13243543'],
    lastUp: ['CEDFEGFE', '13243532', '53423134'], lastDown: ['GEFDECDE', '53423134', '13243532'] },
  { up: ['CEGAFGEF', '12453423', '54213243'], down: ['GECBDCED', '54213243', '12453423'] },
  { up: ['CEFEGFAG', '12324354', '54342312'], down: ['GEDECDBC', '54342312', '12324354'],
    lastDown: ['GEDECDCD', '54342323', '12324343'] },
  { up: ['CAGFEFEF', '15432323', '51234343'], down: ['GBCDEDED', '51234343', '15432323'] },
];

export type Section = 'full' | 'up' | 'down';
export const sectionLabels = { full: '全曲', up: '上行', down: '下行' };
export type Stroke = { right: number; left: number; finger: Record<Hand, number>; bar: number; direction: 'up' | 'down' };
const naturals = [0, 2, 4, 5, 7, 9, 11];

export function hanonSteps(number: number, section: Section): Stroke[] {
  const study = studies[number - 1];
  const result: Stroke[] = [];
  function addBar(pattern: Pattern, bar: number, base: number, direction: Stroke['direction']) {
    const letters = direction === 'up' ? 'CDEFGAB' : 'BCDEFGA';
    for (const [i, letter] of [...pattern[0]].entries()) {
      const degree = base + letters.indexOf(letter);
      const right = 48 + 12 * Math.floor(degree / 7) + naturals[(degree % 7 + 7) % 7];
      result.push({ right, left: right - 12, finger: { right: Number(pattern[1][i]), left: Number(pattern[2][i]) }, bar, direction });
    }
  }
  if (section !== 'down') {
    for (let i = 0; i < 14; i++) addBar(i === 13 && study.lastUp ? study.lastUp : study.up, i + 1, i, 'up');
  }
  if (section !== 'up') {
    const bars = study.downBars ?? 14;
    for (let i = 0; i < bars; i++) addBar(i === bars - 1 && study.lastDown ? study.lastDown : study.down, i + 15, 13 - i, 'down');
    result.push({ right: 48, left: 36, finger: { right: 1, left: 5 }, bar: 15 + bars, direction: 'down' });
  }
  return result;
}
