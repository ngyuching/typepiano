import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { KeyEvent } from './attacks';
type MidiInput = MIDIInput;
type MidiAccess = MIDIAccess;
export function midiNote(data: ArrayLike<number>): number | null {
  return data.length >= 3 && (data[0] & 0xf0) === 0x90 && data[2] > 0 && data[1] >= 0 && data[1] <= 127 ? data[1] : null;
}
export type MidiInputEvent={kind:'on'|'off';midi:number;channel:number;velocity:number;deviceId:string;timestamp:number};
export function decodeMidi(data:ArrayLike<number>,deviceId:string,timestamp:number):MidiInputEvent|null {
  if(data.length<3||data[1]<0||data[1]>127||data[2]<0||data[2]>127)return null;
  const command=data[0]&0xf0;if(command!==0x90&&command!==0x80)return null;
  return {kind:command===0x90&&data[2]>0?'on':'off',midi:data[1],channel:(data[0]&0x0f)+1,velocity:data[2],deviceId,timestamp};
}
type Listener = { onInput: (event: MidiInputEvent) => void; onLost?: () => void };
const MidiContext = createContext<((listener: Listener) => () => void) | null>(null);

export function useMidiKeys(onInput: (event: KeyEvent) => void, onLost?: () => void) {
  const subscribe = useContext(MidiContext);
  const callbacks = useRef({ onInput, onLost });
  callbacks.current = { onInput, onLost };
  useLayoutEffect(() => subscribe?.({
    onInput: event => callbacks.current.onInput({ ...event, id: midiId(event), source: 'midi' }),
    onLost: () => callbacks.current.onLost?.(),
  }), [subscribe]);
}

const midiId = (event: MidiInputEvent) => JSON.stringify([event.deviceId, event.channel, event.midi]);

export function MidiProvider({ children }: { children: ReactNode }) {
  const listeners = useRef(new Set<Listener>());
  const held = useRef(new Set<string>());
  const subscribe = useRef((listener: Listener) => {
    listeners.current.add(listener);
    return () => { listeners.current.delete(listener); };
  });
  function loss() {
    held.current.clear();
    for (const listener of listeners.current) listener.onLost?.();
  }
  const access = useRef<MidiAccess | null>(null);
  const [devices, setDevices] = useState<MidiInput[]>([]);
  const [selected, setSelected] = useState('all');
  const selectedRef=useRef(selected);selectedRef.current=selected;const knownDevices=useRef<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('連接 USB MIDI 鍵盤，直接用實體琴鍵作答。');
  const mounted = useRef(true);
  const supported = typeof navigator.requestMIDIAccess === 'function' && window.isSecureContext;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (access.current) { access.current.onstatechange = null; for (const input of access.current.inputs.values()) input.onmidimessage = null; } }; }, []);
  useEffect(() => {
    if (!connected || !access.current) return;
    const bound: MidiInput[] = [];
    for (const input of access.current.inputs.values()) {
      if (input.state !== 'connected' || (selected !== 'all' && selected !== input.id)) continue;
      input.onmidimessage = event => {
        const decoded = event.data ? decodeMidi(event.data, input.id, event.timeStamp ?? performance.now()) : null;
        if (!decoded) return;
        const id = midiId(decoded);
        if (decoded.kind === 'off') held.current.delete(id);
        else {
          if (held.current.has(id)) return;
          held.current.add(id);
        }
        for (const listener of listeners.current) listener.onInput(decoded);
      };
      bound.push(input);
    }
    return () => { bound.forEach(input => { input.onmidimessage = null; }); };
  }, [connected, devices, selected]);
  async function connect() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await navigator.requestMIDIAccess({ sysex: false });
      if (!mounted.current) return;
      access.current = result;
      const refresh = () => {
        const inputs = [...result.inputs.values()].filter(input => input.state === 'connected');
        if(knownDevices.current.some(id=>(selectedRef.current==='all'||selectedRef.current===id)&&!inputs.some(input=>input.id===id)))loss();
        knownDevices.current=inputs.map(input=>input.id);
        setDevices(inputs);
        setSelected(current => current === 'all' || inputs.some(input => input.id === current) ? current : 'all');
        setStatus(inputs.length ? `已連接 ${inputs.length} 個輸入裝置 · 使用實際音高與八度作答` : '未偵測到 MIDI 輸入；請接上鍵盤，連接後會自動偵測。');
      };
      result.onstatechange = refresh; refresh(); setConnected(true);
    } catch (error) {
      if (mounted.current) setStatus(error instanceof Error && error.name === 'NotAllowedError' ? 'MIDI 權限被拒絕；請在瀏覽器網站設定允許 MIDI 後重試。' : '無法存取 MIDI，請確認瀏覽器支援、裝置連線與網站權限。');
    } finally { if (mounted.current) setBusy(false); }
  }
  function disconnect() {
    loss();knownDevices.current=[];
    if (access.current) { access.current.onstatechange = null; for (const input of access.current.inputs.values()) input.onmidimessage = null; }
    access.current = null; setDevices([]); setConnected(false); setStatus('已中斷 MIDI 作答，可隨時重新連接。');
  }
  const description = supported ? status : 'Web MIDI 需要支援的瀏覽器與 HTTPS。';
  return <MidiContext.Provider value={subscribe.current}>
    <div className="midi-panel shared-midi" title={description}>
      <div className="midi-status" role="status" aria-label="MIDI 連線狀態"><i className={devices.length ? 'connected' : ''}/>{connected && devices.length ? 'MIDI 已連接' : connected ? '等待 MIDI 裝置' : 'MIDI 鍵盤'}<span className={supported && !connected && !/拒絕|無法|中斷/.test(status) ? 'sr-only' : 'midi-detail'}>{description}</span></div>
      <div className="midi-actions">{connected && devices.length > 1 && <select aria-label="MIDI 輸入裝置" value={selected} onChange={e => { loss(); setSelected(e.target.value); }}><option value="all">所有 MIDI 輸入</option>{devices.map(device => <option key={device.id} value={device.id}>{device.name || '未命名鍵盤'}</option>)}</select>}<button disabled={!supported || busy} onClick={connected ? disconnect : connect}>{busy ? '連接中…' : connected ? '中斷 MIDI' : '連接 MIDI'}</button></div>
    </div>
    {children}
  </MidiContext.Provider>;
}
