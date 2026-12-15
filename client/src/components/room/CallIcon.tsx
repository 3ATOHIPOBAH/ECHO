import type { ReactNode } from 'react';

const icons = {
  people: <><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a7 6 0 0 1 14 0v1M16 5a3.5 3.5 0 0 1 0 7m2 3q4 1 4 5"/></>,
  chat: <path d="M7 4h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H9l-5 3v-4a4 4 0 0 1-1-3V8a4 4 0 0 1 4-4ZM8 10h8m-8 4h5"/>,
  bell: <path d="M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20q2 3 4 0"/>,
  code: <path d="M10 3 6 21M18 3l-4 18M4 9h17M3 15h17"/>,
  restore: <path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>,
  microphone: <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3" /></>,
  headphones: <><path d="M3 14v-2a9 9 0 0 1 18 0v2" /><rect x="3" y="13" width="5" height="7" rx="2" /><rect x="16" y="13" width="5" height="7" rx="2" /></>,
  camera: <><rect x="3" y="6" width="13" height="12" rx="3" /><path d="m16 10 5-3v10l-5-3" /></>,
  screen: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4m-3-10 3-3 3 3m-3-3v6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m10 3-.8 2.5L7 6.8l-2.6-.5-2 3.4 1.8 2v2.6l-1.8 2 2 3.4 2.6-.5 2.2 1.3.8 2.5h4l.8-2.5 2.2-1.3 2.6.5 2-3.4-1.8-2v-2.6l1.8-2-2-3.4-2.6.5-2.2-1.3L14 3z" transform="translate(0 1) scale(1 .9)" /></>,
  leave: <path d="M3 15v-3c0-3 4-5 9-5s9 2 9 5v3h-5v-3a13 13 0 0 0-8 0v3H3z" />,
  pin: <><path d="m15 4 5 5-3 1-3 3v3l-2 2-6-6 2-2h3l3-3 1-3Z" /><path d="m9 15-5 5" /></>,
  fullscreen: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />,
} satisfies Record<string, ReactNode>;

export function CallIcon({ name, off = false }: { name: keyof typeof icons; off?: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {icons[name]}
    {off && <path d="m3 3 18 18" />}
  </svg>;
}
