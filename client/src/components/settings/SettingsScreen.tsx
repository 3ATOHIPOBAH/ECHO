export function SettingsScreen() {
  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-[#1A1D23] border border-[#2E333B]">
        <h3 className="text-sm font-semibold text-white mb-4">Звук</h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-[#A0A4A8]">Микрофон</span>
            <span className="text-sm text-[#6C7078"]">Встроенный микрофон</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-[#A0A4A8]">Динамики</span>
            <span className="text-sm text-[#6C7078"]">Встроенные динамики</span>
          </div>
        </div>
      </div>
      <div className="p-4 rounded-xl bg-[#1A1D23] border border-[#2E333B]">
        <h3 className="text-sm font-semibold text-white mb-4">Горячие клавиши</h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#A0A4A8]">Push-to-Talk</span>
            <kbd className="px-2 py-1 bg-[#2E333B] border border-[#3E4450] rounded text-[#00D084] font-mono text-xs">X</kbd>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#A0A4A8]">Микрофон вкл/выкл</span>
            <kbd className="px-2 py-1 bg-[#2E333B] border border-[#3E4450] rounded text-[#00D084] font-mono text-xs">M</kbd>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#A0A4A8]">Настройки</span>
            <kbd className="px-2 py-1 bg-[#2E333B] border border-[#3E4450] rounded text-[#00D084] font-mono text-xs">Ctrl + ,</kbd>
          </div>
        </div>
      </div>
      <div className="p-4 rounded-xl bg-[#1A1D23] border border-[#2E333B]">
        <h3 className="text-sm font-semibold text-white mb-4">Внешний вид</h3>
        <div className="flex items-center gap-4">
          <button className="px-4 py-2 rounded-lg bg-[#2E333B] text-white flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
            </svg>
            Тёмная тема
          </button>
        </div>
      </div>
    </div>
  );
}