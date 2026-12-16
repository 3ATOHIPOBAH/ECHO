import {useSyncExternalStore} from 'react';
import {serverAddress} from '../services/api';
import {pttKeys} from './usePushToTalk';

const eventName = 'echo-preferences';
function subscribe(refresh:()=>void) {
  window.addEventListener(eventName, refresh);
  window.addEventListener('storage', refresh);
  return () => {
    window.removeEventListener(eventName, refresh);
    window.removeEventListener('storage', refresh);
  };
}
export function usePreferences(id:string) {
  const key = 'echo.preferences.' + serverAddress() + '.' + id;
  const read = () => localStorage.getItem(key) || '{}';
  const raw = useSyncExternalStore(subscribe, read);
  const legacy = localStorage.getItem('echo-ptt-key') || 'AltRight';
  const defaults = {ptt:legacy, mic:legacy==='KeyM'?'KeyN':'KeyM', settings:'Ctrl+Comma', audioinput:'default', audiooutput:'default',accent:'',surface:'',emoji:'normal'};
  const values:typeof defaults = {...defaults,...JSON.parse(raw)};
  function save(field:keyof typeof defaults, value:string) {
    localStorage.setItem(key, JSON.stringify({...JSON.parse(read()),[field]:value}));
    window.dispatchEvent(new Event(eventName));
  }
  return {values,save};
}
export function shortcutMatches(event:KeyboardEvent, binding:string) {
  if (event.repeat || event.defaultPrevented || event.altKey || event.metaKey || event.shiftKey ||
      document.querySelector('dialog[open]') ||
      (event.target instanceof HTMLElement && (event.target.matches('input,textarea,select') || event.target.isContentEditable))) return false;
  return (event.ctrlKey?'Ctrl+':'') + event.code === binding;
}
export function keyOptions(field:'ptt'|'mic'|'settings') {
  if(field==='ptt') return pttKeys;
  return [{code:'Ctrl+Comma',label:'Ctrl + ,'},...pttKeys.filter(k=>!k.code.endsWith('Right') && k.code!=='F11')];
}
