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
const qualityTone = {
  [ConnectionQuality.Excellent]: 'green',
  [ConnectionQuality.Good]: 'yellow',
  [ConnectionQuality.Poor]: 'red',
  [ConnectionQuality.Lost]: 'red',
  [ConnectionQuality.Unknown]: 'neutral',
};

export function CallDiagnostics({room, status, reason}: {
  room: Room | null; status: string; reason: string;
}) {
  const [open, setOpen] = useState(false);
  const [metrics, setMetrics] = useState<{rtt?: number; loss?: number; quality?: ConnectionQuality}>({});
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
        const quality = room.localParticipant.connectionQuality;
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
        if (active) setMetrics({quality: room.localParticipant.connectionQuality});
      } finally { pending = false; }
    }
    void update();
    const timer = window.setInterval(() => void update(), 2000);
    return () => {active = false; window.clearInterval(timer);};
  }, [room, status, open]);

  const ping = metrics.rtt === undefined ? undefined : Math.round(metrics.rtt);
  const pingTone = ping === undefined ? 'neutral' : ping <= 69 ? 'green' : ping <= 169 ? 'yellow' : 'red';
  const quality = metrics.quality ?? ConnectionQuality.Unknown;

  return <details onToggle={event => setOpen(event.currentTarget.open)}
    className="rounded-2xl border border-[#d5ccff29] bg-[#10172b88] px-3 py-2 text-left text-sm">
    <summary className="cursor-pointer">Диагностика звонка</summary>
    {open && <div className="mt-2 space-y-1">
      <p role="status">{reason || (status === 'connected' ? 'Подключено' : status === 'connecting' ? 'Подключение…' : 'Нет соединения')}</p>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2">
        <dt>Качество связи</dt><dd className="echo-metric font-semibold" data-tone={qualityTone[quality]}>{qualityLabel[quality]}</dd>
        <dt>Задержка (RTT)</dt><dd className="echo-metric font-semibold tabular-nums" data-tone={pingTone}>{ping === undefined ? 'Нет данных' : `${ping} мс`}</dd>
        <dt>Потеря входящих аудиопакетов</dt><dd>{metrics.loss === undefined ? 'Нет данных' : `${metrics.loss.toFixed(1)}%`}</dd>
      </dl>
      {status === 'connected' && metrics.loss === undefined &&
        <p className="text-xs text-[#A6B0C4]">Потери измеряются при получении звука от другого участника.</p>}
    </div>}
  </details>;
}
