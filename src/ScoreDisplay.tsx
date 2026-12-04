import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './score-display.css';

const zoomKey = 'note-garden-score-zoom';
const zoomSteps = [75, 85, 100, 115, 130, 150, 175, 200];

function savedZoom() {
  try {
    const saved = Number(localStorage.getItem(zoomKey));
    if (zoomSteps.includes(saved)) return saved;
  } catch { /* Storage is optional. */ }
  return 100;
}

export type ScoreLayout = { width: number; scale: number; expanded: boolean };

// Follow a new line only once it no longer fits in the visible score.
export function revealScoreLine(viewport: HTMLElement, top: number, bottom: number) {
  if (top < viewport.scrollTop || bottom > viewport.scrollTop + viewport.clientHeight) {
    viewport.scrollTop = Math.max(0, top - 12);
  }
}

export function useCurrentScoreLine(lineIndex: number, { width, scale, expanded }: ScoreLayout) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const line = host.current?.querySelector('svg[data-current-line="true"]');
    const viewport = host.current?.parentElement;
    if (!viewport || !line) return;
    const bounds = line.getBoundingClientRect();
    const top = bounds.top - viewport.getBoundingClientRect().top + viewport.scrollTop;
    revealScoreLine(viewport, top, top + bounds.height);
  }, [lineIndex, width, scale, expanded]);
  return host;
}

export function ScoreDisplay({ label, scrollClass = '', fullscreenControls, children }: {
  label: string; scrollClass?: string; fullscreenControls?: ReactNode; children: (layout: ScoreLayout) => ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const previousScroll = useRef<number | null>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(savedZoom);
  const [expanded, setExpanded] = useState(false);
  const [fullscreen, setFullscreen] = useState<'native' | 'fallback' | null>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const requestingFullscreen = useRef(false);
  const step = zoomSteps.indexOf(zoom);

  useLayoutEffect(() => {
    const element = viewport.current!;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (expanded) panel.current?.scrollIntoView({ block: 'start' });
    else if (previousScroll.current !== null) {
      window.scrollTo(0, previousScroll.current);
      previousScroll.current = null;
    }
  }, [expanded]);

  useEffect(() => {
    const sync = () => {
      if (document.fullscreenElement === panel.current) setFullscreen('native');
      else setFullscreen(active => active === 'native' ? null : active);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useLayoutEffect(() => {
    if (!fullscreen) return;
    // Keep the page's copy of the practice controls outside the fullscreen dialog.
    const background: HTMLElement[] = [];
    for (let el: HTMLElement | null = panel.current; el && el !== document.body; el = el.parentElement) {
      for (const sibling of el.parentElement!.children) {
        if (sibling instanceof HTMLElement && sibling !== el && !sibling.inert) {
          sibling.inert = true;
          background.push(sibling);
        }
      }
    }
    fullscreenButton.current?.focus({ preventScroll: true });
    return () => {
      background.forEach(el => { el.inert = false; });
      fullscreenButton.current?.focus({ preventScroll: true });
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!expanded && !fullscreen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (fullscreen === 'fallback') setFullscreen(null);
      else if (!fullscreen) setExpanded(false);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [expanded, fullscreen]);

  async function toggleFullscreen() {
    const element = panel.current;
    if (!element || requestingFullscreen.current) return;
    if (document.fullscreenElement === element) {
      await document.exitFullscreen().catch(() => {});
    } else if (fullscreen === 'fallback') {
      setFullscreen(null);
    } else {
      if (document.fullscreenEnabled && element.requestFullscreen) {
        requestingFullscreen.current = true;
        try {
          await element.requestFullscreen({ navigationUI: 'hide' });
          return;
        } catch { /* Embeds can deny native fullscreen. */ }
        finally { requestingFullscreen.current = false; }
      }
      if (element.isConnected) setFullscreen('fallback');
    }
  }

  function changeZoom(value: number) {
    setZoom(value);
    try { localStorage.setItem(zoomKey, String(value)); } catch { /* Storage is optional. */ }
  }

  return <div ref={panel} className={'score-display' + (expanded ? ' score-expanded' : '') + (fullscreen ? ' score-fullscreen' : '')}
    role={fullscreen ? 'dialog' : undefined} aria-modal={fullscreen ? true : undefined} aria-label={fullscreen ? label : undefined}>
    <div className="score-display-tools" role="group" aria-label="譜面顯示">
      <div className="score-zoom">
        <button type="button" aria-label="縮小譜面" disabled={step === 0} onClick={() => changeZoom(zoomSteps[step - 1])}>−</button>
        <output aria-label="譜面大小">{zoom}%</output>
        <button type="button" aria-label="放大譜面" disabled={step === zoomSteps.length - 1} onClick={() => changeZoom(zoomSteps[step + 1])}>＋</button>
      </div>
      {fullscreen && <strong className="score-view-title">{label}</strong>}
      <div className="score-view-modes">{!fullscreen && <button className="score-expand" type="button" aria-expanded={expanded} onClick={() => {
        if (!expanded) previousScroll.current = window.scrollY;
        setExpanded(!expanded);
      }}>{expanded ? '收合譜面' : '展開譜面'}</button>}
      <button type="button" ref={fullscreenButton} className="score-fullscreen-toggle" onClick={() => void toggleFullscreen()}>
        {fullscreen ? '退出全螢幕' : '全螢幕'}
      </button></div>
    </div>
    {fullscreen && fullscreenControls}
    <div ref={viewport} className={'score-viewport ' + scrollClass} role="region" aria-label={label} tabIndex={0}>
      {width > 0 && children({ width, scale: zoom / 100, expanded: expanded || !!fullscreen })}
    </div>
  </div>;
}
