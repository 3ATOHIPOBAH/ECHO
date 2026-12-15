import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { LiveKitService } from '../services/livekit';

type AudioNavigator = Navigator & { audioSession?: { type: string } };

export function useCallAudio(
  service: RefObject<LiveKitService>,
  container: RefObject<HTMLDivElement>,
  connected: boolean,
  deafened: boolean,
) {
  const [blocked, setBlocked] = useState(false);
  const attempt = useRef(0);
  const resume = useCallback(async () => {
    const current = ++attempt.current;
    if (!connected || deafened || document.hidden || !container.current) return;
    // LiveKit startAudio() unmutes every attached element, including locally muted peers.
    const players = Array.from(container.current.querySelectorAll('audio'))
      .filter(audio => !audio.muted && audio.paused && audio.srcObject);
    const results = await Promise.allSettled(players.map(audio => audio.play()));
    if (attempt.current === current) {
      setBlocked(results.some((result, i) => result.status === 'rejected' && players[i].isConnected && players[i].paused));
    }
  }, [connected, deafened, container]);

  useEffect(() => {
    if (!connected) return;
    const session = (navigator as AudioNavigator).audioSession;
    const previous = session?.type;
    const media = navigator.mediaSession;
    const oldMetadata = media?.metadata;
    const oldState = media?.playbackState;
    try {
      if (session) session.type = 'play-and-record';
    } catch { /* Optional on mobile browsers. */ }
    try {
      if (media) {
        media.metadata = new MediaMetadata({title: 'Голосовой звонок', artist: 'ECHO'});
        media.playbackState = 'playing';
      }
    } catch { /* Some WebViews expose only part of Media Session. */ }
    return () => {
      try { if (session && previous && session.type === 'play-and-record') session.type = previous; } catch {}
      try {
        if (media) {
          media.metadata = oldMetadata ?? null;
          media.playbackState = oldState ?? 'none';
        }
      } catch {}
    };
  }, [connected]);

  useEffect(() => {
    setBlocked(false);
    const room = service.current?.getRoom();
    if (!connected || !room || deafened) return;
    const recover = () => { void resume(); };
    const status = () => {
      if (!room.canPlaybackAudio && !document.hidden) setBlocked(true);
    };
    document.addEventListener('visibilitychange', recover);
    window.addEventListener('pageshow', recover);
    window.addEventListener('online', recover);
    room.on('audioPlaybackChanged', status);
    room.on('reconnected', recover);
    recover();
    return () => {
      ++attempt.current;
      document.removeEventListener('visibilitychange', recover);
      window.removeEventListener('pageshow', recover);
      window.removeEventListener('online', recover);
      room.off('audioPlaybackChanged', status);
      room.off('reconnected', recover);
    };
  }, [connected, deafened, resume, service]);
  return {blocked, resume};
}
