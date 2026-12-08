import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export const pttKeys = [
  {code: 'AltRight', label: 'Правый Alt', key: 0xa5},
  {code: 'ControlRight', label: 'Правый Ctrl', key: 0xa3},
  ...Array.from({length: 12}, (_, i) => ({code: `F${i + 1}`, label: `F${i + 1}`, key: 0x70 + i})),
  ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', character => ({
    code: `Key${character}`, label: character, key: character.charCodeAt(0),
  })),
];
let nextMonitor = 1;

export function usePushToTalk(enabled: boolean, keyCode: string) {
  const [held, setHeld] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setHeld(false);
    setError('');
    if (!enabled) return;
    if (isTauri() && /Windows/i.test(navigator.userAgent)) {
      let active = true;
      const monitorId = nextMonitor++;
      const key = pttKeys.find(item => item.code === keyCode)?.key;
      if (!key) return;
      let unlisten: (() => void) | undefined;
      void listen<{monitor_id: number; pressed: boolean}>('echo-ptt', event => {
        if (active && event.payload.monitor_id === monitorId) setHeld(event.payload.pressed);
      }).then(async unsub => {
        if (!active) { unsub(); return; }
        unlisten = unsub;
        await invoke('start_ptt', {monitorId, key});
        if (!active) await invoke('stop_ptt', {monitorId});
      }).catch(() => { if (active) setError('Глобальная клавиша недоступна'); });
      return () => {
        active = false;
        unlisten?.();
        void invoke('stop_ptt', {monitorId}).catch(() => undefined);
      };
    }
    function down(event: KeyboardEvent) {
      if (event.code !== keyCode || event.repeat ||
          (event.target instanceof HTMLElement && (event.target.matches('input, textarea, select, button') || event.target.isContentEditable))) return;
      event.preventDefault();
      setHeld(true);
    }
    const up = (event: KeyboardEvent) => { if (event.code === keyCode) setHeld(false); };
    const reset = () => setHeld(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [enabled, keyCode]);
  return {held: enabled && held, error};
}
