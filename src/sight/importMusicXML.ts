import { scoreFingerprint } from './importResume';
import {
  ClefEnum, ClefInstruction, EngravingRules, IXmlElement, KeyEnum, KeyInstruction,
  MusicSheetReader, MXLHelper, NoteEnum, Pitch, type MusicSheet, type SourceMeasure,
} from 'opensheetmusicdisplay';
import { keyLabel, writtenPitch } from '../grades';
import { meterInfo, TPQ, type Hand, type ImportedScore, type MeasureVisit, type ScoreEvent } from './engine';

const ticks = (wholeNotes: number) => Math.round(wholeNotes * 4 * TPQ);

function startingTempo(doc: XMLDocument) {
  let metronome: number | undefined;
  const quarterLengths: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 };
  for (const measure of doc.querySelectorAll('part > measure:first-of-type')) {
    for (const item of measure.children) {
      if (item.localName === 'note' || item.localName === 'forward') break;
      if (Number(item.querySelector('offset')?.textContent ?? 0) !== 0) continue;
      const sound = item.localName === 'sound' ? item : item.querySelector('sound');
      const tempo = Number(sound?.getAttribute('tempo'));
      if (Number.isFinite(tempo) && tempo > 0) return tempo;
      const mark = item.querySelector('metronome');
      if (mark && !metronome) {
        const unit = quarterLengths[mark.querySelector('beat-unit')?.textContent?.trim() ?? ''];
        const bpm = parseFloat(mark.querySelector('per-minute')?.textContent ?? '');
        const value = unit * bpm * (2 - 2 ** -mark.querySelectorAll('beat-unit-dot').length);
        if (Number.isFinite(value) && value > 0) metronome = value;
      }
    }
  }
  return metronome;
}

// OSMD reads graphical ties. Some exporters supply only the MusicXML sound tie.
function includeSoundTies(doc: XMLDocument) {
  for (const tie of doc.querySelectorAll('note > tie')) {
    const note = tie.parentElement!, type = tie.getAttribute('type');
    if (type !== 'start' && type !== 'stop') continue;
    if (note.querySelector(`notations > tied[type="${type}"], notations > tied[type="continue"]`)) continue;
    const notations = note.querySelector('notations') ?? note.appendChild(doc.createElementNS(note.namespaceURI, 'notations'));
    const tied = notations.appendChild(doc.createElementNS(note.namespaceURI, 'tied'));
    tied.setAttribute('type', type);
  }
}

function readMeasure(measure: SourceMeasure, bar: number, hands: Hand[], keys: number[], clefs: ScoreEvent['clef'][]) {
  const events: ScoreEvent[] = [];
  function instructions(staff: number, entry: SourceMeasure['FirstInstructionsStaffEntries'][number]) {
    for (const item of entry?.Instructions ?? []) {
      if (item instanceof KeyInstruction) keys[staff] = item.Key;
      if (item instanceof ClefInstruction) clefs[staff] = item.ClefType === ClefEnum.F ? 'bass' : 'treble';
    }
  }
  measure.FirstInstructionsStaffEntries.forEach((entry, staff) => instructions(staff, entry));
  for (const column of measure.VerticalSourceStaffEntryContainers) {
    const tick = ticks(column.getAbsoluteTimestamp().RealValue);
    column.StaffEntries.forEach((entry, staff) => {
      if (!entry) return;
      instructions(staff, entry);
      const notes: ScoreEvent['notes'] = [];
      let duration = 0;
      for (const voice of entry.VoiceEntries) {
        if (voice.IsGrace) continue;
        for (const source of voice.Notes) {
          duration = Math.max(duration, ticks(source.Length.RealValue));
          const pitch = source.Pitch, tie = source.NoteTie;
          if (source.isRest() || !pitch || source.IsCueNote || (tie && source !== tie.StartNote)) continue;
          const letter = NoteEnum[pitch.FundamentalNote], octave = pitch.Octave + Pitch.OctaveXmlDifference;
          const alteration = pitch.AccidentalHalfTones, midi = writtenPitch(letter, octave, alteration);
          if (!Number.isInteger(midi) || midi < 21 || midi > 108) {
            throw Error('樂譜含有 88 鍵鋼琴無法演奏的音高。請選擇鋼琴編曲。');
          }
          const soundingTicks = ticks(tie ? tie.Duration.RealValue : source.Length.RealValue);
          const unison = notes.find(n => n.midi === midi);
          if (unison) unison.soundingTicks = Math.max(unison.soundingTicks!, soundingTicks);
          else notes.push({ midi, letter, octave, alteration, accidental: '', clef: clefs[staff], key: keys[staff], soundingTicks });
        }
      }
      if (duration > 0) events.push({ id: `staff${staff}-${tick}`, tick, bar, hand: hands[staff], duration, notes, clef: clefs[staff] });
    });
  }
  return events;
}

/** Use the engraver's repeat/ending order and timings, including consecutive visits to the same bar. */
function playbackOrder(sheet: MusicSheet) {
  if (!sheet.Repetitions.length) return sheet.SourceMeasures.map((_, i) => i);
  const iterator = sheet.MusicPartManager.getIterator(), order: number[] = [];
  let lastStart = -1;
  while (!iterator.EndReached) {
    const start = ticks(iterator.CurrentEnrolledTimestamp.RealValue - iterator.CurrentRelativeInMeasureTimestamp.RealValue);
    if (lastStart !== start) {
      order.push(iterator.CurrentMeasureIndex);
      lastStart = start;
    }
    iterator.moveToNext();
  }
  return order;
}

export function parseMusicXML(xml: string, fileName: string): ImportedScore {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw Error('XML 格式有誤，請重新匯出 MusicXML 樂譜。');
  if (doc.documentElement.localName !== 'score-partwise') throw Error('請選擇 score-partwise 格式的 MusicXML 樂譜。');
  if (!doc.querySelector('part > measure note > pitch')) throw Error('樂譜中找不到可練習的有音高音符。');
  // Only local notation is needed. Embedded links and external images are not practice data.
  doc.querySelectorAll('credit-image, image, link').forEach(element => element.remove());
  includeSoundTies(doc);
  let sheet: MusicSheet;
  try {
    sheet = new MusicSheetReader(undefined, new EngravingRules()).createMusicSheet(new IXmlElement(doc.documentElement), fileName);
  } catch {
    throw Error('無法讀取樂譜的聲部或小節，請檢查 MusicXML 檔案。');
  }
  const first = sheet?.SourceMeasures[0];
  if (!first) throw Error('樂譜中找不到小節。');
  const staves = sheet.getCompleteNumberOfStaves();
  if (staves < 1 || staves > 2) throw Error('請從製譜軟體單獨匯出鋼琴聲部，可使用單譜表或雙譜表。');
  const firstStaff = first.FirstInstructionsStaffEntries[0]?.Instructions ?? [];
  const bassOnly = staves === 1 && firstStaff.some(i => i instanceof ClefInstruction && i.ClefType === ClefEnum.F);
  const staffHands: Hand[] = staves === 2 ? ['right', 'left'] : [bassOnly ? 'left' : 'right'];
  const keys = staffHands.map(() => 0), clefs = staffHands.map(hand => hand === 'left' ? 'bass' as const : 'treble' as const);
  const measures = sheet.SourceMeasures.map((m, bar) => {
    const rhythm = m.ActiveTimeSignature, meter = `${rhythm.Numerator}/${rhythm.Denominator}`;
    const timing = meterInfo(meter);
    const unit = 4 * TPQ / rhythm.Denominator;
    let offset = 0;
    const accents = timing.groups.map(group => { const at = offset; offset += group * unit; return at; });
    return { writtenStart: ticks(m.AbsoluteTimestamp.RealValue), duration: ticks(m.Duration.RealValue), meter, ...timing,
      accents, events: readMeasure(m, bar, staffHands, keys, clefs) };
  });
  const writtenEvents = measures.flatMap(m => m.events);
  if (!writtenEvents.some(event => event.notes.length)) throw Error('樂譜中找不到可練習的鋼琴音符。');
  let totalTicks = 0;
  const visits: MeasureVisit[] = playbackOrder(sheet).map((bar, visit) => {
    const { writtenStart, duration, barTicks, beatTicks, accents, events: written } = measures[bar];
    const start = totalTicks;
    totalTicks += duration;
    const events = written.map(e => ({ ...e, id: `${visit}-${e.id}`, notationId: e.id, tick: start + e.tick - writtenStart }));
    return { bar, start, end: totalTicks, writtenStart, barTicks, beatTicks, accents, events };
  });
  const signature = firstStaff.find((i): i is KeyInstruction => i instanceof KeyInstruction);
  const keyCount = signature?.Key ?? 0, minor = signature?.Mode === KeyEnum.minor;
  const title = doc.querySelector('work > work-title')?.textContent?.trim() || doc.querySelector('movement-title')?.textContent?.trim()
    || fileName.replace(/\.(musicxml|xml|mxl)$/i, '');
  return {
    id: 'import-' + crypto.randomUUID(), title, bars: measures.length, meter: measures[0].meter,
    key: keyLabel(keyCount, minor).split(' ')[0].toUpperCase() + (minor ? 'm' : ''), keyCount,
    barTicks: measures[0].barTicks, groups: measures[0].groups, beatTicks: TPQ, totalTicks,
    events: visits.flatMap(v => v.events), phrases: [], dynamics: [], tempoText: '',
    imported: { xml: doc, staffHands, writtenEvents, visits, initialBpm: startingTempo(doc) },
  };
}

export async function readMusicXML(file: File) {
  let xml: string;
  if (/\.mxl$/i.test(file.name)) {
    try { xml = await MXLHelper.MXLtoXMLstring(file); }
    catch { throw Error('無法解開 MXL 檔案，請重新匯出或選擇未壓縮的 MusicXML。'); }
  } else {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const header = new TextDecoder('ascii').decode(bytes.subarray(0, 256));
    const declared = /^\s*<\?xml\s+[^?]*?encoding\s*=\s*["']([^"']+)["']/i.exec(header)?.[1];
    const [first, second] = bytes;
    const encoding = (first === 255 && second === 254) || (first === 60 && second === 0) ? 'utf-16le'
      : (first === 254 && second === 255) || (first === 0 && second === 60) ? 'utf-16be' : declared ?? 'utf-8';
    try { xml = new TextDecoder(encoding, { fatal: true }).decode(bytes); }
    catch { throw Error('無法讀取樂譜的文字編碼，請用 UTF-8 重新匯出。'); }
  }
  const score = parseMusicXML(xml, file.name);
  score.imported.fingerprint = await scoreFingerprint(xml);
  return score;
}
