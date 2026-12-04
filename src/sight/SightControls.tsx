import { useId, useRef, useState, type ReactNode } from 'react';

export function SightOptions({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const toggle = useRef<HTMLButtonElement>(null);

  function close() {
    if (toggle.current?.getClientRects().length) {
      toggle.current.focus({ preventScroll: true });
      toggle.current.scrollIntoView({ block: 'nearest' });
    }
    setOpen(false);
  }

  return <div className="sight-options" data-open={open}>
    <button ref={toggle} className="sight-options-toggle" type="button" aria-expanded={open}
      aria-controls={contentId} onClick={() => setOpen(!open)}>{label}<span aria-hidden="true"/></button>
    <div className="sight-options-content" id={contentId}>{children(close)}</div>
  </div>;
}

type Action = { label: string; onClick: () => void };

export function SightTransport({ start, demo, next, stop, skip, ready = true }: {
  start?: Action; demo: Action; next?: Action; stop?: Action['onClick']; skip?: Action['onClick']; ready?: boolean;
}) {
  const primaryButton = useRef<HTMLButtonElement>(null);
  const primary = stop ? { label: '停止', onClick: stop } : start;
  return <div className="sight-transport" role="group" aria-label="練習控制">
    {primary && <button ref={primaryButton} className={stop ? 'stop-button' : 'primary-button'} type="button"
      disabled={!stop && !ready} onClick={primary.onClick}>{primary.label}</button>}
    {stop ? <>
      {skip && <button type="button" onClick={skip}>略過預覽 →</button>}
    </> : <>
      <button type="button" disabled={!ready} onClick={() => {
        primaryButton.current?.focus({ preventScroll: true });
        demo.onClick();
      }}>{demo.label}</button>
      {next && <button type="button" onClick={next.onClick}>{next.label}</button>}
    </>}
  </div>;
}
