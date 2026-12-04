import type { DynamicMark, Hand } from './engine';

export type LibraryScore = {
  id: string;
  title: string;
  grade: 1 | 2 | 3 | 4;
  key: string;
  meter: string;
  tempoText: string;
  study: string;
  measures: [right: string, left: string][];
  phrases: [hand: Hand, firstMeasure: number, lastMeasure: number, dynamic?: DynamicMark['value']][];
};

// Each row is a written measure. Pitches use scientific pitch notation and absolute accidentals.
// E4/4. is a dotted quarter, C4+E4/2 a half-note dyad, ~ a tie to the next event.
// R fills a silent measure; r/8 is an eighth rest.
export const libraryScores: LibraryScore[] = [
  {
    id: 'window-echo', title: '窗邊的回聲', grade: 1, key: 'C', meter: '4/4', tempoText: 'Andante',
    study: '在五指位置內，讓左右手輪流唱出問句和答句。',
    measures: [
      ['C4/4 D4/4 E4/2', 'R'], ['R', 'E3/4 D3/4 C3/2'],
      ['E4/4 F4/8 E4/8 D4/2', 'R'], ['R', 'D3/4 E3/4 G3/2'],
      ['G4/4 E4/4 D4/2', 'R'], ['R', 'E3/4 D3/4 C3/2'],
    ],
    phrases: [['right', 1, 1, 'mp'], ['left', 2, 2, 'p'], ['right', 5, 5], ['left', 6, 6]],
  },
  {
    id: 'grass-steps', title: '草地上的腳印', grade: 1, key: 'G', meter: '2/4', tempoText: 'Allegretto',
    study: '數穩兩拍，聽清八分音符走完後的休止。',
    measures: [
      ['G4/4 A4/8 B4/8', 'R'], ['R', 'D4/4 r/4'],
      ['B4/8 C5/8 D5/4', 'R'], ['R', 'B3/4 A3/4'],
      ['G4/8 B4/8 A4/4', 'R'], ['R', 'G3/2'],
    ],
    phrases: [['right', 1, 1, 'mf'], ['right', 3, 3], ['left', 4, 4, 'mp']],
  },
  {
    id: 'wooden-pony', title: '三拍小木馬', grade: 1, key: 'F', meter: '3/4', tempoText: 'Moderato',
    study: '換手時接住下一小節的第一拍，留意調號裡的降 B。',
    measures: [
      ['F4/2 A4/4', 'R'], ['R', 'C4/4 Bb3/4 A3/4'],
      ['G4/2 Bb4/4', 'R'], ['R', 'C4/2 G3/4'],
      ['A4/4 G4/4 F4/4', 'R'], ['R', 'F3/2.'],
    ],
    phrases: [['right', 1, 1, 'mp'], ['left', 2, 2], ['right', 5, 5, 'p']],
  },
  {
    id: 'evening-lantern', title: '暮色的燈', grade: 1, key: 'Am', meter: '4/4', tempoText: 'Lento',
    study: '由低音譜表開始，數足長音，再把旋律交給右手。',
    measures: [
      ['R', 'A2/2 C3/4 B2/4'], ['A4/2 E5/2', 'R'],
      ['R', 'D3/2 C3/4 B2/4'], ['C5/2 B4/4 A4/4', 'R'],
      ['R', 'E3/2 B2/2'], ['C5/4 B4/4 A4/2', 'R'],
    ],
    phrases: [['left', 1, 1, 'p'], ['right', 2, 2], ['left', 3, 3], ['right', 6, 6]],
  },
  {
    id: 'stone-steps', title: '石階散步', grade: 2, key: 'C', meter: '2/4', tempoText: 'Andante',
    study: '第一小節用左手把 C 按滿兩拍，右手在上面走兩步。最後一小節雙手一起落在 C。',
    measures: [
      ['C4/4 D4/4', 'C3/2'], ['E4/2', 'C3/4 G3/4'],
      ['F4/4 E4/4', 'F3/2'], ['D4/2', 'G3/2'],
      ['G4/4 E4/4', 'E3/4 C3/4'], ['D4/4 C4/4', 'G3/4 C3/4'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 6, 'p']],
  },
  {
    id: 'paper-pinwheel', title: '慢轉的紙風車', grade: 2, key: 'F', meter: '3/4', tempoText: 'Andantino',
    study: '輕聲數「一、二、三」。前四小節的右手都把第一個音留滿兩拍，第三拍才換音。',
    measures: [
      ['A4/2 G4/4', 'F3/2.'], ['F4/2 A4/4', 'F3/2.'],
      ['Bb4/2 A4/4', 'Bb3/2.'], ['G4/2 C5/4', 'C4/2.'],
      ['A4/4 Bb4/4 G4/4', 'F3/2 C4/4'], ['F4/2.', 'F3/2.'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 6, 'p']],
  },
  {
    id: 'eaves-raindrops', title: '屋簷的雨滴', grade: 2, key: 'G', meter: '2/4', tempoText: 'Allegretto',
    study: '第 1、3 小節都讓左手先彈第一拍，右手等到第二拍才落下兩個均勻的八分音符。',
    measures: [
      ['r/4 G4/8 A4/8', 'G2/2'], ['G4/4 D4/4', 'B2/4 G2/4'],
      ['r/4 F#4/8 G4/8', 'D3/2'], ['A4/4 F#4/4', 'D3/4 A2/4'],
      ['E4/8 F#4/8 G4/4', 'C3/4 B2/4'], ['F#4/4 G4/4', 'D3/4 G2/4'],
    ],
    phrases: [['right', 1, 2, 'p'], ['right', 3, 4], ['right', 5, 6, 'mp']],
  },
  {
    id: 'moonlit-footsteps', title: '月下的腳步', grade: 2, key: 'Am', meter: '4/4', tempoText: 'Cantabile',
    study: '右手輕輕按住四拍的 C，讓左手的 A、B、C 唱出來。到第 3 小節，聽左手反方向走下來。',
    measures: [
      ['C5/1', 'A2/4 B2/4 C3/2'], ['B4/2 E5/2', 'E3/2 B2/2'],
      ['D5/1', 'D3/4 C3/4 B2/2'], ['C5/2 A4/2', 'A2/2 E3/2'],
      ['D5/2 B4/2', 'B2/4 C3/4 D3/4 E3/4'], ['C5/2 A4/2', 'A2/1'],
    ],
    phrases: [['right', 1, 2, 'p'], ['left', 1, 2, 'mp'], ['left', 3, 4], ['left', 5, 6]],
  },
  {
    id: 'river-flute', title: '對岸的短笛', grade: 2, key: 'D', meter: '3/4', tempoText: 'Andante con moto',
    study: '右手先彈 D、升 F、G、A，下一小節換左手低一個八度回答。讓兩句裡的八分音符走得一樣快。',
    measures: [
      ['D4/4 F#4/8 G4/8 A4/4', 'D3/2.'], ['A4/2.', 'D3/4 F#3/8 G3/8 A3/4'],
      ['G4/4 E4/4 F#4/4', 'G3/2 A3/4'], ['D4/2.', 'G3/4 E3/4 F#3/4'],
      ['E4/8 F#4/8 G4/4 E4/4', 'G3/2 A3/4'], ['D4/2.', 'D3/2.'],
    ],
    phrases: [['right', 1, 1, 'mf'], ['left', 2, 2, 'mp'], ['right', 3, 3], ['left', 4, 4], ['right', 5, 6]],
  },
  {
    id: 'post-bell', title: '郵差的鈴聲', grade: 2, key: 'Em', meter: '2/4', tempoText: 'Giocoso',
    study: '第 1、3 小節各數「一、和、二、和」。左手在「二」換音，右手等到最後的「和」才換音。',
    measures: [
      ['G4/4. A4/8', 'E3/4 B3/4'], ['B4/4 G4/4', 'G3/2'],
      ['A4/4. G4/8', 'A3/4 E3/4'], ['F#4/4 B4/4', 'B3/2'],
      ['G4/8 A4/8 B4/8 F#4/8', 'E3/4 B3/4'], ['E4/2', 'E3/2'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 6, 'mf']],
  },
  {
    id: 'lake-ripples', title: '湖心的圓圈', grade: 2, key: 'Dm', meter: '4/4', tempoText: 'Tranquillo',
    study: '左手第 1 小節的 F 和第 4 小節的 A 都要延到下一小節。手指留在鍵上，讓右手彈出小節線後的第一拍。',
    measures: [
      ['F4/2 A4/4 G4/4', 'D3/2 F3/2~'], ['A4/4 F4/4 E4/2', 'F3/2 A3/2'],
      ['D4/4 E4/4 F4/2', 'D3/1'], ['G4/2 F4/4 E4/4', 'G3/2 A3/2~'],
      ['E4/4 F4/4 G4/4 E4/4', 'A3/2 G3/4 A3/4'], ['D4/1', 'D3/1'],
    ],
    phrases: [['right', 1, 3, 'mp'], ['right', 4, 6, 'p']],
  },
  {
    id: 'misty-path', title: '霧裡的小徑', grade: 2, key: 'Gm', meter: '4/4', tempoText: 'Andante espressivo',
    study: '第 3 小節跟著左手的兩個八分音符起步，第二拍再加右手。第 5 小節保持同樣的脈動，讀出右手的附點。',
    measures: [
      ['G4/4 A4/8 Bb4/8 D5/2', 'G2/2 Bb2/4 D3/4'], ['C5/4 Bb4/4 A4/2', 'C3/2 D3/2'],
      ['r/4 Bb4/4 C5/4 D5/4', 'G2/8 A2/8 G2/4 A2/4 Bb2/4'], ['Bb4/2 G4/2', 'Bb2/4 A2/4 G2/2'],
      ['A4/4. Bb4/8 C5/4 A4/4', 'C3/2 D3/2'], ['G4/1', 'G2/1'],
    ],
    phrases: [['right', 1, 2, 'p'], ['left', 3, 4, 'mp'], ['right', 5, 6, 'p']],
  },
  {
    id: 'kite-string', title: '風箏的長線', grade: 2, key: 'C', meter: '4/4', tempoText: 'Andante cantabile',
    study: '左手保持長音，右手準確彈出附點四分音符後的八分音符。',
    measures: [
      ['E4/4. F4/8 G4/2', 'C3/1'], ['F4/4. E4/8 C4/2', 'F3/1'],
      ['D4/4 E4/4 D4/2', 'G3/1'], ['E4/4. F4/8 G4/4 E4/4', 'C3/2 E3/2'],
      ['D4/4. E4/8 D4/2', 'G3/1'], ['C4/1', 'C3/1'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 4, 6, 'mf']],
  },
  {
    id: 'ribbon-bridge', title: '橋上的連線', grade: 2, key: 'D', meter: '3/4', tempoText: 'Andantino',
    study: '右手把連結線上的音延過小節線，同時讓左手換音。',
    measures: [
      ['F#4/4 G4/4 A4/4~', 'D3/2.'], ['A4/4 G4/4 F#4/4', 'F#3/2.'],
      ['E4/2 D4/4', 'A3/2 F#3/4'], ['F#4/4 E4/4 D4/4~', 'D3/2.'],
      ['D4/4 E4/4 F#4/4', 'G3/2.'], ['E4/4 D4/2', 'A3/4 D3/2'],
    ],
    phrases: [['right', 1, 3, 'mp'], ['right', 4, 6, 'p']],
  },
  {
    id: 'alley-walk', title: '小巷的信步', grade: 2, key: 'Em', meter: '2/4', tempoText: 'Moderato',
    study: '把左手的行進旋律彈清楚，右手在長音與短句之間交替。',
    measures: [
      ['G4/2', 'E3/4 F#3/8 G3/8'], ['B4/2', 'G3/4 B3/4'],
      ['A4/4 F#4/4', 'A3/2'], ['G4/2', 'E3/8 F#3/8 G3/4'],
      ['F#4/4. A4/8', 'B3/4 A3/4'], ['G4/4 E4/4', 'G3/4 E3/4'],
    ],
    phrases: [['left', 1, 2, 'mf'], ['right', 3, 3, 'mp'], ['left', 4, 6]],
  },
  {
    id: 'two-boat-lights', title: '兩盞船燈', grade: 2, key: 'Gm', meter: '4/4', tempoText: 'Tranquillo',
    study: '聽兩手輪流活動，分清降 B 和自然 A 的位置。',
    measures: [
      ['D5/2 Bb4/4 A4/4', 'G2/1'], ['G4/1', 'Bb2/2 A2/4 G2/4'],
      ['A4/2 C5/4 Bb4/4', 'D3/1'], ['Bb4/2 D5/2', 'G2/4 A2/4 Bb2/2'],
      ['C5/4 Bb4/4 A4/2', 'C3/2 D3/2'], ['G4/1', 'G2/1'],
    ],
    phrases: [['right', 1, 2, 'p'], ['left', 2, 2, 'mp'], ['right', 4, 6]],
  },
  {
    id: 'sparrow-turn', title: '山雀的轉身', grade: 3, key: 'A', meter: '3/8', tempoText: 'Allegretto',
    study: '三個八分音符成一小節，兩個十六分音符只佔其中一格。',
    measures: [
      ['A4/8 C#5/16 B4/16 A4/8', 'A3/4.'], ['B4/8 C#5/8 E5/8', 'E3/4 B3/8'],
      ['F#5/8 E5/16 D5/16 C#5/8', 'D3/4.'], ['B4/4 E5/8', 'E3/4.'],
      ['C#5/8 E5/16 D5/16 C#5/8', 'A3/4.'], ['D5/8 B4/8 A4/8', 'D3/4 F#3/8'],
      ['B4/8 A4/8 G#4/8', 'E3/4.'], ['A4/4.', 'A3/4.'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 8, 'mf']],
  },
  {
    id: 'paired-shadows', title: '並肩的影子', grade: 3, key: 'Bb', meter: '3/4', tempoText: 'Andante',
    study: '把右手的三度雙音看成一組，辨認兩個音一起移動的方向。',
    measures: [
      ['Bb4+D5/2 C5+Eb5/4', 'Bb2/2 F3/4'], ['D5+F5/2 Bb4+D5/4', 'Bb2/2 D3/4'],
      ['C5+Eb5/4 Bb4+D5/4 A4+C5/4', 'F3/2.'], ['A4+C5/2.', 'F3/2 C3/4'],
      ['G4+Bb4/2 A4+C5/4', 'Eb3/2.'], ['Bb4+D5/4 C5+Eb5/4 D5+F5/4', 'Bb2/2 D3/4'],
      ['C5+Eb5/2 A4+C5/4', 'F3/2.'], ['Bb4+D5/2.', 'Bb2/2.'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 8, 'p']],
  },
  {
    id: 'garden-wall', title: '越過矮牆', grade: 3, key: 'F', meter: '4/4', tempoText: 'Moderato',
    study: '先讀出旋律向上的小跳，趁長音預看下一個手位。',
    measures: [
      ['F4/4 G4/4 A4/2', 'F3/2 C3/2'], ['C5/4 D5/4 C5/2', 'A3/2 F3/2'],
      ['Bb4/4 A4/4 G4/4 F4/4', 'Bb2/2 D3/2'], ['G4/2 C5/2', 'C3/1'],
      ['A4/4 Bb4/4 C5/2', 'F3/2 A3/2'], ['D5/4 F5/4 D5/2', 'Bb2/2 F3/2'],
      ['C5/4 G4/4 A4/4 G4/4', 'C3/2 E3/2'], ['F4/1', 'F3/1'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 6, 'mf'], ['right', 7, 8]],
  },
  {
    id: 'clockwork-cart', title: '發條小車', grade: 3, key: 'Bm', meter: '2/4', tempoText: 'Giocoso',
    study: '右手的短音群要平均，左手在休止後準時接入。',
    measures: [
      ['B4/8 D5/16 C#5/16 B4/4', 'r/4 B2/4'], ['F#4/8 A4/8 B4/4', 'F#3/4 D3/4'],
      ['D5/8 F#5/16 E5/16 D5/4', 'r/4 D3/4'], ['C#5/4 F#4/4', 'F#3/2'],
      ['B4/16 C#5/16 D5/8 F#5/4', 'B2/4 D3/4'], ['E5/8 D5/8 C#5/4', 'G3/4 E3/4'],
      ['D5/8 C#5/8 A#4/4', 'F#3/2'], ['B4/2', 'B2/2'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 7, 8, 'p']],
  },
  {
    id: 'reed-boat', title: '蘆葦船歌', grade: 4, key: 'G', meter: '6/8', tempoText: 'Andante, con moto',
    study: '每小節感受兩個大拍，左手維持搖曳的脈動。',
    measures: [
      ['B4/4 D5/8 G5/4.', 'G3/4. D3/4.'], ['F#5/8 E5/8 D5/8 B4/4.', 'D3/4. G3/4.'],
      ['C5/4 E5/8 G5/4 E5/8', 'C3/4. E3/4.'], ['D5/4. A4/4.', 'D3/4. F#3/4.'],
      ['B4/4 D5/8 E5/8 F#5/8 G5/8', 'G3/4. B3/4.'], ['E5/4 C5/8 A4/4 C5/8', 'C3/4. A3/4.'],
      ['B4/8 A4/8 G4/8 A4/4 F#4/8', 'D3/4. D3/4.'], ['G4/2.', 'G3/2.'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['right', 5, 6, 'mf'], ['right', 7, 8, 'p']],
  },
  {
    id: 'chromatic-path', title: '半音花徑', grade: 4, key: 'Dm', meter: '3/4', tempoText: 'Andante espressivo',
    study: '看準臨時升記號與還原記號，聽半音如何走向下一個音。',
    measures: [
      ['D4/4 F4/4 A4/4', 'D3/2.'], ['G4/4 F#4/8 G4/8 F4/4', 'Bb2/2 G3/4'],
      ['E4/4 G4/4 Bb4/4', 'G3/2.'], ['A4/2 C#5/4', 'A2/2 E3/4'],
      ['D5/4 A4/4 F4/4', 'D3/2.'], ['G4/8 A4/8 Bb4/4 B4/4', 'G3/2.'],
      ['C5/4 E4/4 C#4/4', 'A2/2 A3/4'], ['D4/2.', 'D3/2.'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 5], ['right', 6, 8, 'p']],
  },
  {
    id: 'across-the-court', title: '隔窗對唱', grade: 4, key: 'Eb', meter: '4/4', tempoText: 'Cantabile',
    study: '追蹤同一個旋律在兩個譜表間傳遞，另一手維持長音。',
    measures: [
      ['Eb4/4 G4/8 Ab4/8 Bb4/2', 'Eb3/1'], ['G4+Bb4/1', 'Eb3/4 G3/8 Ab3/8 Bb3/2'],
      ['Ab4/4 C5/8 Bb4/8 Ab4/2', 'Ab2/2 Eb3/2'], ['F4+Ab4/2 D4+F4/2', 'Bb2/4 D3/8 Eb3/8 F3/2'],
      ['G4/2 Bb4/4 Eb5/4', 'Eb3/4 G3/8 Ab3/8 Bb3/2'], ['C5/4 Bb4/4 Ab4/2', 'Ab2/2 C3/4 Eb3/4'],
      ['G4/4 F4/4 D4/2', 'Bb2/4 D3/4 F3/2'], ['Eb4+G4/1', 'Eb3/1'],
    ],
    phrases: [['right', 1, 1, 'mf'], ['left', 2, 2, 'mf'], ['right', 3, 3], ['left', 4, 5], ['right', 6, 8, 'mp']],
  },
  {
    id: 'swallows', title: '雨燕過河', grade: 4, key: 'Am', meter: '6/8', tempoText: 'Allegretto leggiero',
    study: '在六八拍中交換長短音型，讓分解的低音和右手雙音對齊大拍。',
    measures: [
      ['A4+C5/4. E5/4 C5/8', 'A2/8 E3/8 A3/8 C3/4.'], ['B4/4 G#4/8 A4/4.', 'E3/4. A2/8 C3/8 E3/8'],
      ['C5+E5/4. D5/4 B4/8', 'C3/8 E3/8 G3/8 G2/4.'], ['C5/4. G4/4.', 'C3/4 E3/8 G3/4.'],
      ['A4+C5/4. F5/4 E5/8', 'F2/8 C3/8 F3/8 A2/4.'], ['D5/4 B4/8 C5/4 A4/8', 'D3/4. A2/4.'],
      ['B4/8 C5/8 B4/8 G#4/4.', 'E3/4. B2/4 E3/8'], ['A4+C5/2.', 'A2/2.'],
    ],
    phrases: [['right', 1, 2, 'mp'], ['right', 3, 4], ['left', 5, 6, 'mf'], ['right', 7, 8, 'p']],
  },
];
