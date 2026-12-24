import { useEffect, useRef } from 'react';
import type { Room } from 'livekit-client';

export function VoiceWave({room, speakers}: {room?: Room | null; speakers: readonly string[]}) {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = layer.current;
    if (!node || !room || !speakers.length) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    function sample() {
      if (!room || !node?.getClientRects().length) return;
      let peak = 0;
      for (const id of speakers) {
        const peer = id === room.localParticipant.identity
          ? room.localParticipant : room.remoteParticipants.get(id);
        if (peer?.isMicrophoneEnabled) peak = Math.max(peak, peer.audioLevel || 0);
      }
      // Quiet speech should still move the wave without amplifying background noise.
      const strength = Math.min(1, Math.sqrt(peak * 2));
      node.style.setProperty('--voice', strength.toFixed(3));
    }
    function stop() {
      window.clearInterval(timer);
      node?.style.removeProperty('--voice');
    }
    function sync() {
      stop();
      if (motion.matches || document.hidden) return;
      sample();
      timer = window.setInterval(sample, 90);
    }
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      stop();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [room, speakers]);

  return <div className="echo-wave-clip" aria-hidden="true">
    <div ref={layer} className="echo-wave-response"><div className="echo-settings-scene" /></div>
  </div>;
}
