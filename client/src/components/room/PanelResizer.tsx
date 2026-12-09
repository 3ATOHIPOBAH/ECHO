import { useEffect, useRef, useState } from 'react';

export function usePanelWidth(name: string, initial: number, min: number, max: number, viewportShare: number) {
  const key = `echo.panel.${name}`;
  const [preferred, setPreferred] = useState(() => Number(localStorage.getItem(key)) || initial);
  const [viewport, setViewport] = useState(() => window.innerWidth);
  useEffect(() => {
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => { localStorage.setItem(key, String(preferred)); }, [key, preferred]);
  const limit = Math.max(min, Math.min(max, Math.floor(viewport * viewportShare)));
  const clamp = (value: number) => Math.min(limit, Math.max(min, value));
  return { width: clamp(preferred), min, max: limit, setWidth: (value: number) => setPreferred(clamp(value)) };
}

export function PanelResizer({ label, panel, direction }: {
  label: string;
  panel: ReturnType<typeof usePanelWidth>;
  direction: 1 | -1;
}) {
  const drag = useRef<{ pointer: number; x: number; width: number } | null>(null);
  return <div role="separator" aria-label={label} aria-orientation="vertical" tabIndex={0}
    aria-valuemin={panel.min} aria-valuemax={panel.max} aria-valuenow={panel.width}
    className="echo-panel-resizer"
    onPointerDown={event => {
      if (event.button !== 0 || drag.current) return;
      event.currentTarget.focus();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {pointer: event.pointerId, x: event.clientX, width: panel.width};
    }}
    onPointerMove={event => {
      const start = drag.current;
      if (start?.pointer === event.pointerId) {
        panel.setWidth(start.width + direction * (event.clientX - start.x));
      }
    }}
    onLostPointerCapture={event => { if (drag.current?.pointer === event.pointerId) drag.current = null; }}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        panel.setWidth(panel.width + direction * (event.key === 'ArrowRight' ? 16 : -16));
      }
    }} />;
}
