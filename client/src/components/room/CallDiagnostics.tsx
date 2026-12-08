import { useEffect, useState } from 'react';
import { ConnectionQuality, Track, type Room } from 'livekit-client';

interface Sample {
  id: string;
  received: number;
  lost: number;
}

const qualityLabel = {
  [ConnectionQuality.Excellent]: 'Отличное',
  [ConnectionQuality.Good]: 'Хорошее',
  [ConnectionQuality.Poor]: 'Плохое',
  [ConnectionQuality.Lost]: 'Потеряно',
  [ConnectionQuality.Unknown]: 'Нет данных',
};

export function CallDiagnostics({room, status, reason}: {
  room: Room | null; status: string; reason: string;
}) {
  const [open, setOpen] = useState(false);
  const [metrics, setMetrics] = useState<{rtt?: number; loss?: number; quality?: string}>({});
  useEffect(() => {
    setMetrics({});
    if (!room || status !== 'connected' || !open) return;
    let active = true;
    let pending = false;
    let previous: Sample | undefined;
    async function update() {
      if (!room || pending) return;
      pending = true;
      const incoming = [...room.remoteParticipants.values()]
        .map(participant => participant.getTrackPublication(Track.Source.Microphone)?.track)
        .find(track => track !== undefined);
      const outgoing = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
      try {
        const [inbound, outbound] = await Promise.all([
          incoming?.getRTCStatsReport(), outgoing?.getRTCStatsReport(),
        ]);
        if (!active) return;
        const quality = qualityLabel[room.localParticipant.connectionQuality];
        let rtt: number | undefined;
        for (const report of [inbound, outbound]) {
          report?.forEach(stat => {
            if (stat.type === 'transport' && stat.selectedCandidatePairId) {
              const pair = report.get(stat.selectedCandidatePairId);
              if (Number.isFinite(pair?.currentRoundTripTime)) rtt = pair.currentRoundTripTime * 1000;
            }
          });
          if (rtt !== undefined) break;
        }
        let current: Sample | undefined;
        inbound?.forEach(stat => {
          if (stat.type === 'inbound-rtp' && (stat.kind ?? stat.mediaType) === 'audio' &&
              Number.isFinite(stat.packetsReceived) && Number.isFinite(stat.packetsLost)) {
            current = {id: stat.id, received: stat.packetsReceived, lost: stat.packetsLost};
          }
        });
        let loss: number | undefined;
        if (previous && current?.id === previous.id) {
          const received = current.received - previous.received;
          const lost = Math.max(0, current.lost - previous.lost);
          if (received >= 0 && received + lost > 0) loss = lost / (received + lost) * 100;
        }
        previous = current;
        setMetrics({quality, rtt, loss});
      } catch {
        if (active) setMetrics({quality: qualityLabel[room.localParticipant.connectionQuality]});
      } finally { pending = false; }
    }
    void update();
    const timer = window.setInterval(() => void update(), 2000);
    return () => {active = false; window.clearInterval(timer);};
  }, [room, status, open]);

  return <details onToggle={event => setOpen(event.currentTarget.open)}
    className="mx-auto my-3 max-w-lg rounded-lg bg-[#192334] px-3 py-2 text-left text-sm">
    <summary className="cursor-pointer">Диагностика звонка</summary>
    {open && <div className="mt-2 space-y-1">
      <p role="status">{reason || (status === 'connected' ? 'Подключено' : status === 'connecting' ? 'Подключение…' : 'Нет соединения')}</p>
      <dl className="grid grid-cols-2 gap-1">
        <dt>Качество связи</dt><dd>{metrics.quality ?? 'Нет данных'}</dd>
        <dt>Задержка (RTT)</dt><dd>{metrics.rtt === undefined ? 'Нет данных' : `${Math.round(metrics.rtt)} мс`}</dd>
        <dt>Потеря входящих аудиопакетов</dt><dd>{metrics.loss === undefined ? 'Нет данных' : `${metrics.loss.toFixed(1)}%`}</dd>
      </dl>
      {status === 'connected' && metrics.loss === undefined &&
        <p className="text-xs text-[#A6B0C4]">Потери измеряются при получении звука от другого участника.</p>}
    </div>}
  </details>;
}
