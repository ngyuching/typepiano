import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Settings stay local until Apply; closing advanced settings discards the draft. */
export function PracticeSettings<T extends object>({ value, onApply, locked = false, primary, advanced }: {
  value: T;
  onApply: (draft: T) => void;
  locked?: boolean;
  primary: (draft: T, patch: (value: Partial<T>) => void) => ReactNode;
  advanced: (draft: T, patch: (value: Partial<T>) => void) => ReactNode;
}) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const previous = useRef(value);
  const applying = useRef(false);
  useEffect(() => {
    const changes: Partial<T> = {};
    for (const key of Object.keys(value) as (keyof T)[]) {
      if (value[key] !== previous.current[key]) changes[key] = value[key];
    }
    if (applying.current) setDraft(value);
    else setDraft(draft => ({ ...draft, ...changes }));
    applying.current = false;
    previous.current = value;
  }, [value]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  const patch = (next: Partial<T>) => setDraft(previous => ({ ...previous, ...next }));
  function cancel() { setDraft(value); setOpen(false); }
  return <section className="practice-settings" aria-label="練習設定">
    <fieldset disabled={locked}>
      <legend className="sr-only">練習設定</legend>
      {primary(draft, patch)}
      <button className="advanced-toggle" aria-expanded={open} aria-controls="advanced-settings" onClick={() => open ? cancel() : setOpen(true)}>{open ? '關閉進階設定' : '進階設定'}</button>
      {open && <div id="advanced-settings" className="advanced-settings">{advanced(draft, patch)}</div>}
      {(dirty || open) && <div className="settings-apply" role="group" aria-label="套用設定">
        <span>{dirty ? '設定尚未套用，目前練習保持不變。' : '調整後套用，開始新一輪。'}</span>
        <button className="primary-button" disabled={!dirty} onClick={() => { applying.current = true; onApply(draft); setOpen(false); }}>套用並開始新一輪</button>
        <button onClick={cancel}>取消</button>
      </div>}
    </fieldset>
  </section>;
}
