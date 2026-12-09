import { Toggle } from './Toggle';

export function SettingsScreen({ light, onThemeChange }: { light: boolean; onThemeChange: (light: boolean) => void }) {
  return (
    <div className="w-full max-w-xl space-y-4">
      <div className="echo-glass-settings p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Звук</h3>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-[#A0A4A8]">Микрофон</span>
            <span className="text-sm text-[#6C7078]">Встроенный микрофон</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-[#A0A4A8]">Динамики</span>
            <span className="text-sm text-[#6C7078]">Встроенные динамики</span>
          </div>
        </div>
      </div>
      <div className="echo-glass-settings p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Горячие клавиши</h3>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-[#A0A4A8]">Push-to-Talk</span>
            <kbd className="px-2 py-1 bg-[#2E333B] border border-[#3E4450] rounded text-[#00D084] font-mono text-xs">X</kbd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-[#A0A4A8]">Микрофон вкл/выкл</span>
            <kbd className="px-2 py-1 bg-[#2E333B] border border-[#3E4450] rounded text-[#00D084] font-mono text-xs">M</kbd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-[#A0A4A8]">Настройки</span>
            <kbd className="px-2 py-1 bg-[#2E333B] border border-[#3E4450] rounded text-[#00D084] font-mono text-xs">Ctrl + ,</kbd>
          </div>
        </div>
      </div>
      <div className="echo-glass-settings p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Внешний вид</h3>
        <Toggle label="Светлая тема" checked={light} onChange={event => onThemeChange(event.target.checked)} />
      </div>
    </div>
  );
}