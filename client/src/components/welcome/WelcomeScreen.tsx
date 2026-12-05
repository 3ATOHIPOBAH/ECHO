import { useState } from 'react';
import { useTauri } from '../../hooks/useTauri';

interface WelcomeScreenProps {
  onCreateRoom: () => void;
  onJoinByCode: () => void;
}

export function WelcomeScreen({ onCreateRoom, onJoinByCode }: WelcomeScreenProps) {
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { checkConnection } = useTauri();

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomCode.length !== 6) {
      setError('Код комнаты должен содержать 6 символов');
      return;
    }
    setError(null);
    onJoinByCode();
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#0F1115] text-white p-6">
      <div className="max-w-md w-full">
        <div className="text-center mb-12">
          <div className="w-20 h-20 rounded-2xl bg-[#6C5CE7]/20 flex items-center justify-center mx-auto mb-6">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-10 h-10 text-[#6C5CE7]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold mb-2">ECHO</h1>
          <p className="text-[#A0A4A8]">Голосовые комнаты для Windows</p>
        </div>

        <div className="space-y-4">
          <button
            onClick={onCreateRoom}
            className="w-full py-4 px-6 rounded-xl bg-[#6C5CE7] text-white font-semibold hover:bg-[#5B4BCC] transition-colors shadow-lg shadow-[#6C5CE7]/30"
          >
            + Создать комнату
          </button>

          <button
            onClick={() => {}}
            className="w-full py-4 px-6 rounded-xl border-2 border-[#2E333B] text-[#A0A4A8] font-semibold hover:border-[#6C5CE7] hover:text-[#6C5CE7] transition-colors"
          >
            Войти в комнату
          </button>

          <div className="pt-4">
            <form onSubmit={handleJoinByCode} className="flex gap-2">
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                maxLength={6}
                placeholder="Код комнаты"
                className="flex-1 py-3 px-4 rounded-xl bg-[#1A1D23] border border-[#2E333B] text-white focus:border-[#6C5CE7] focus:outline-none transition-colors text-center font-mono text-lg"
                autoFocus
              />
              <button
                type="submit"
                disabled={roomCode.length !== 6}
                className="px-6 py-3 rounded-xl bg-[#6C5CE7] text-white font-semibold disabled:bg-[#2E333B] disabled:text-[#6C7078] transition-colors"
              >
                Войти
              </button>
            </form>
            {error && (
              <p className="text-sm text-[#FF4757] mt-2 text-center">{error}</p>
            )}
          </div>
        </div>

        <div className="mt-8 flex items-center gap-2 text-xs text-[#6C7078]">
          <span className="w-2 h-2 rounded-full bg-[#00D084]" />
          <span>Серверы онлайн</span>
        </div>
        <p className="text-xs text-[#6C7078] mt-1">v1.0.0 • Windows</p>
      </div>
    </div>
  );
}