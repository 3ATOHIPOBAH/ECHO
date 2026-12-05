import { useState } from 'react';

interface BottomControlBarProps {
  isMuted: boolean;
  isSpeaking: boolean;
  isScreenSharing: boolean;
  onToggleMic: (muted: boolean) => void;
  onToggleScreen: () => void;
}

export function BottomControlBar({ isMuted, isSpeaking, isScreenSharing, onToggleMic, onToggleScreen }: BottomControlBarProps) {
  return (
    <div className="bg-[#1A1D23] border-t border-[#2E333B] p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-6">
        <button
          onClick={() => onToggleMic(isMuted)}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-200 border-2 ${
            isMuted ? 'bg-[#FF4757]/20 border-[#FF4757] text-[#FF4757]' : 'bg-[#6C5CE7] border-[#5B4BCC] text-white shadow-lg shadow-[#6C5CE7]/40'
          }`}
          aria-label={isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
          aria-pressed={!isMuted}
        >
          {isMuted ? (
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
            </svg>
          )}
          {isSpeaking && (
            <span className="absolute -top-2 -right-2 w-4 h-4 bg-[#FF4757] rounded-full flex items-center justify-center text-[10px] font-bold">
              ГОВОРИТ
            </span>
          )}
        </button>
        <button
          className="w-10 h-10 rounded-full bg-[#2E333B] text-[#A0A4A8] flex items-center justify-center hover:bg-[#3E4450] hover:text-white transition-colors"
          aria-label="Звук"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
          </svg>
        </button>
        <button
          onClick={onToggleScreen}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
            isScreenSharing ? 'bg-[#FF4757]/20 text-[#FF4757]' : 'bg-[#2E333B] text-[#A0A4A8] hover:bg-[#3E4450] hover:text-white'
          }`}
          aria-label={isScreenSharing ? 'Остановить демонстрацию экрана' : 'Демонстрация экрана'}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </button>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm text-[#6C7078]">
          <span className="w-2 h-2 rounded-full bg-[#00D084]" />
          <span>Подключено</span>
        </div>
        <button
          className="px-4 py-2 rounded-lg bg-[#2E333B] text-[#A0A4A8] text-sm font-medium hover:bg-[#3E4450] hover:text-white transition-colors"
        >
          Настройки
        </button>
      </div>
    </div>
  );
}