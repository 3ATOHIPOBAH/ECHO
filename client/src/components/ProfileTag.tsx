export const defaultTagColor = '#B9A6FF';

export function ProfileTag({text, color}: {text?: string | null; color?: string | null}) {
  if (!text) return null;
  const accent = color && /^#[0-9a-f]{6}$/i.test(color) ? color : defaultTagColor;
  return <span title={`Тег профиля: ${text}`}
    className="inline-flex max-w-full items-center gap-1 rounded-full border border-white/15 bg-[#283247] px-1.5 py-0.5 align-middle text-[11px] leading-none text-[#F0EBFF]">
    <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{backgroundColor: accent}} />
    <span className="truncate">{text}</span>
  </span>;
}

export function DiscoveryBadge({text}: {text?: string | null}) {
  if (!text) return null;
  return <span title="Особый знак" className="inline-flex max-w-full items-center rounded-full border border-cyan-400/60 bg-cyan-950 px-1.5 py-0.5 align-middle text-[11px] leading-none text-cyan-300">
    <span className="truncate">{text}</span>
  </span>;
}
