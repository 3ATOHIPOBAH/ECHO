import { useCallback, useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

export function FullscreenButton() {
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  const setMode = useCallback(async (force?: boolean) => {
    if (pending.current) return;
    pending.current = true;
    setError(false);
    try {
      if (isTauri()) {
        const window = getCurrentWindow();
        const next = force ?? !(await window.isFullscreen());
        await window.setFullscreen(next);
        setFullscreen(next);
      } else {
        const next = force ?? !document.fullscreenElement;
        if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen();
        if (!next && document.fullscreenElement) await document.exitFullscreen();
        setFullscreen(next);
      }
    } catch { setError(true); }
    finally { pending.current = false; }
  }, []);

  useEffect(() => {
    if (isTauri()) void getCurrentWindow().isFullscreen().then(setFullscreen).catch(() => undefined);
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || document.querySelector('dialog[open]')) return;
      if (event.key === 'F11') {
        event.preventDefault();
        void setMode();
      } else if (event.key === 'Escape' && fullscreen) {
        void setMode(false);
      }
    };
    document.addEventListener('keydown', key);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('fullscreenchange', sync);
    };
  }, [fullscreen, setMode]);

  return <span className="inline-flex items-center gap-2">
    {error && <small role="alert" className="text-red-300">Режим недоступен</small>}
    <button type="button" aria-pressed={fullscreen} title="F11" onClick={() => void setMode()}
      className="rounded-lg bg-[#283247] px-3 py-1.5 text-sm">
      {fullscreen ? 'Выйти из полноэкранного' : 'На весь экран'}
    </button>
  </span>;
}