import { useEffect, useState, useRef } from 'react';
import { liveKitService, LiveKitConfig, LiveKitEvents } from '../../services/livekit';
import { apiClient } from '../../services/api';
import { BottomControlBar } from '../calls/BottomControlBar';

interface RoomScreenProps {
  roomId: string;
  roomName: string;
  token: string;
  roomUrl: string;
  onLeave: () => void;
}

export function RoomScreen({ roomId, roomName, token, roomUrl, onLeave }: RoomScreenProps) {
  const [participants, setParticipants] = useState<Array<{ id: string; name: string; isMuted: boolean; isSpeaking: boolean }>>([]);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isModerator, setIsModerator] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'disconnected'>('connecting');

  useEffect(() => {
    let mounted = true;

    const config: LiveKitConfig = {
      url: roomUrl,
      token,
      roomName: roomId,
      userName: 'Пользователь',
    };

    const events: LiveKitEvents = {
      onParticipantJoined: (participant) => {
        if (mounted) {
          setParticipants(prev => [...prev, {
            id: participant.identity,
            name: participant.identity,
            isMuted: false,
            isSpeaking: false,
          }]);
        }
      },
      onParticipantLeft: (participant) => {
        if (mounted) {
          setParticipants(prev => prev.filter(p => p.id !== participant.identity));
        }
      },
      onTrackPublished: (track, publication, participant) => {
        if (mounted) {
          console.log('Track published:', track.kind, 'by', participant.identity);
        }
      },
      onTrackUnpublished: (publication, participant) => {
        // Обработка отключения трека
      },
      onActiveSpeakersChanged: (speakers) => {
        if (mounted) {
          setParticipants(prev => prev.map(p => ({
            ...p,
            isSpeaking: speakers.some(s => s.identity === p.id),
          })));
        }
      },
      onConnectionStateChanged: (state) => {
        if (mounted) {
          setConnectionStatus(state === 'connected' ? 'connected' : 'connecting');
        }
      },
    };

    liveKitService.connect(config, events).catch((error) => {
      console.error('Failed to connect to LiveKit:', error);
      if (mounted) {
        setConnectionStatus('disconnected');
      }
    });

    return () => {
      mounted = false;
      liveKitService.disconnect();
    };
  }, [roomId, token, roomUrl]);

  const handleToggleMic = async (isMuted: boolean) => {
    await liveKitService.toggleMicrophone(isMuted);
  };

  const handleToggleScreen = async () => {
    if (isScreenSharing) {
      await liveKitService.stopScreenShare();
      setIsScreenSharing(false);
    } else {
      try {
        await liveKitService.startScreenShare();
        setIsScreenSharing(true);
      } catch (error) {
        console.error('Failed to start screen share:', error);
      }
    }
  };

  const handleKick = async (userId: string) => {
    try {
      await apiClient.kickParticipant(roomId, userId);
      setParticipants(prev => prev.filter(p => p.id !== userId));
    } catch (error) {
      console.error('Failed to kick participant:', error);
    }
  };

  const handleLeave = async () => {
    await liveKitService.disconnect();
    await apiClient.leaveRoom(roomId);
    onLeave();
  };

  const remoteParticipants = liveKitService.getRemoteParticipants();

  return (
    <div className="flex h-full overflow-hidden">
      <div className="w-64 bg-[#1A1D23] border-r border-[#2E333B] flex flex-col">
        <div className="p-4 flex items-center justify-between">
          <button
            onClick={handleLeave}
            className="text-[#A0A4A8] hover:text-white transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <div className="flex-1 flex items-center justify-center">
            <h2 className="text-lg font-bold">{roomName}</h2>
          </div>
          <div className="w-8" />
        </div>
        <div className="flex-1 p-4 overflow-y-auto">
          <div className="flex items-center gap-2 mb-4">
            <span className={`w-2 h-2 rounded-full ${connectionStatus === 'connected' ? 'bg-[#00D084]' : 'bg-[#FFAB00']}`} />
            <span className="text-xs font-medium text-[#A0A4A8]">
              {connectionStatus === 'connected' ? 'Подключено' : 'Подключение...'}
            </span>
          </div>
          <h3 className="text-sm font-semibold text-[#6C7078] mb-3 uppercase tracking-wider">Участники</h3>
          <div className="space-y-2">
            {[...participants, ...remoteParticipants.map(p => ({
              id: p.identity,
              name: p.identity,
              isMuted: p.isMicrophoneEnabled(),
              isSpeaking: false,
            }))].map((p) => (
              <div key={p.id} className="flex items-center gap-3 p-3 rounded-lg bg-[#2E333B] border border-transparent hover:bg-[#3E4450] transition-colors">
                <div className="w-10 h-10 rounded-full bg-[#6C5CE7]/20 flex items-center justify-center text-[#6C5CE7] font-bold">
                  {p.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{p.name}</p>
                  <p className="text-xs text-[#6C7078]">
                    {p.isMuted ? 'Микрофон выкл' : p.isSpeaking ? 'Говорит' : 'Подключён'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${p.isMuted ? 'bg-[#6C7078]' : 'bg-[#00D084']}`} />
                  {isModerator && (
                    <button
                      onClick={() => handleKick(p.id)}
                      className="p-1.5 text-[#FF4757] hover:bg-[#FF4757]/20 rounded"
                      title="Кик"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                  {!isModerator && (
                    <button
                      className="p-1.5 text-[#A0A4A8] hover:text-white rounded hover:bg-[#2E333B]"
                      disabled
                      title="Только для модератора"
                    >
                      🔇
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="p-4 border-t border-[#2E333B]">
          <button
            onClick={handleLeave}
            className="w-full py-3 rounded-lg bg-[#FF4757] text-white font-medium hover:bg-[#FF6B81] transition-colors flex items-center justify-center gap-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            Выйти
          </button>
        </div>
      </div>
      <div className="flex-1 bg-[#0F1115] flex flex-col">
        <div className="flex-1 p-8 flex items-center justify-center">
          <div className="text-center w-full max-w-4xl">
            <h2 className="text-3xl font-bold text-white mb-4">{roomName}</h2>
            <p className="text-[#6C7078"] mb-10">
              {remoteParticipants.length} участник(ов) в комнате
            </p>
            {isScreenSharing ? (
              <div className="w-full h-[400px] rounded-2xl bg-[#1A1D23] border border-[#2E333B] flex items-center justify-center">
                <div className="text-center">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-16 h-16 text-[#6C7078] mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <h3 className="text-lg font-bold text-white">Демонстрация экрана активна</h3>
                  <p className="text-[#6C7078"]>Вы транслируете экран всем участникам</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full">
                <div className="w-24 h-24 rounded-full border-2 border-[#2E333B] flex items-center justify-center mb-6">
                  <div className="w-12 h-12 bg-[#6C5CE7] rounded-full flex items-center justify-center">
                    <span className="text-white font-bold text-xl">U</span>
                  </div>
                </div>
                <p className="text-[#6C7078"] text-lg">
                  Подключите микрофон, чтобы начать разговор
                </p>
              </div>
            )}
          </div>
        </div>
        <BottomControlBar
          isMuted={false}
          isSpeaking={false}
          isScreenSharing={isScreenSharing}
          onToggleMic={handleToggleMic}
          onToggleScreen={handleToggleScreen}
        />
      </div>
    </div>
  );
}