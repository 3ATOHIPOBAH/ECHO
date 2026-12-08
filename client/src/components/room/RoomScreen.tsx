import { DiscoveryBadge, ProfileTag } from '../ProfileTag';
import { useEffect, useRef, useState } from 'react';
import { LiveKitService, LiveKitConfig, LiveKitEvents } from '../../services/livekit';
import { apiClient, type PublicProfile, type RoomConnection } from '../../services/api';
import { Room, Track, TrackEvent, VideoQuality } from 'livekit-client';
import { pttKeys, usePushToTalk } from '../../hooks/usePushToTalk';
import { CallDiagnostics } from './CallDiagnostics';
import { DeviceTest } from '../settings/DeviceTest';

interface RoomScreenProps {
  roomId: string;
  roomName: string;
  call?: RoomConnection['livekit'];
  compact: boolean;
  showPeople: boolean;
  joiningCall: boolean;
  onPauseCall: () => void;
  onJoinCall: () => void;
  onLeave: () => void;
}

export function RoomScreen({
  roomId, roomName, call, compact, showPeople, joiningCall, onPauseCall, onJoinCall, onLeave,
}: RoomScreenProps) {
  const [voice, setVoice] = useState<string[] | null>(null);
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({});
  const [self, setSelf] = useState<PublicProfile | null>(null);
  const [speakers, setSpeakers] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void apiClient.accountProfile().then(({user}) => { if (active) setSelf(user); }).catch(() => undefined);
    const refresh = () => apiClient.roomProfiles(roomId).then(({participants, voice}) => {
      if (!active) return;
      setProfiles(Object.fromEntries(participants.map(profile => [profile.id, profile])));
      setVoice(voice ?? null);
    }).catch(() => undefined);
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [roomId]);

  function avatar(profile: PublicProfile | undefined, label: string, speaking: boolean) {
    return <span aria-label={speaking ? label + ' говорит' : label}
      className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7]/20 font-bold ' +
        (speaking ? 'ring-2 ring-green-400 ring-offset-2 ring-offset-[#2E333B]' : 'ring-1 ring-[#454953]')}>
      {profile?.avatar ? <img src={profile.avatar} alt="" className="h-full w-full rounded-full object-cover" /> :
        label.charAt(0).toUpperCase()}
    </span>;
  }

  const [participants, setParticipants] = useState<Array<{ id: string; name: string; isMuted: boolean; isSpeaking: boolean }>>([]);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useState(false);
  const [ptt, setPtt] = useState(() => localStorage.getItem('echo-ptt-enabled') === 'true');
  const [pttKey, setPttKey] = useState(() => localStorage.getItem('echo-ptt-key') ?? 'AltRight');
  const micQueue = useRef(Promise.resolve());
  const [deafened, setDeafened] = useState(false);
  const deafenRef = useRef(false);
  const [lowBandwidth, setLowBandwidth] = useState(() => localStorage.getItem('echo-low-bandwidth') === 'true');
  const lowRef = useRef(lowBandwidth);
  const [screens, setScreens] = useState<Array<{id:string; name:string}>>([]);
  const [pinned, setPinned] = useState<string | null>(null);
  const pinRef = useRef<string | null>(null);
  pinRef.current = pinned;
  const [camera, setCamera] = useState(false);
  const [shareAudio, setShareAudio] = useState(false);
  const [publishedAudio, setPublishedAudio] = useState(false);
  const [sharePending, setSharePending] = useState(false);
  const shareBusy = useRef(false);
  const [sharePreview, setSharePreview] = useState<MediaStream | null>(null);
  const previewVideo = useRef<HTMLVideoElement>(null);
  const cameraVideo = useRef<HTMLVideoElement>(null);
  const [testDevices, setTestDevices] = useState(false);
  const [selectedDevices, setSelectedDevices] = useState<Partial<Record<MediaDeviceKind, string>>>({});

  useEffect(() => {
    if (previewVideo.current) previewVideo.current.srcObject = sharePreview;
  }, [sharePreview]);
  const [mediaError, setMediaError] = useState('');
  const [levels, setLevels] = useState<Record<string, {volume: number; muted: boolean; video: boolean}>>({});
  const playback = useRef(new Map<string, {volume: number; muted: boolean; video: boolean}>());
  const remoteElements = useRef(new Map<string, {owner: string; element: HTMLMediaElement; track: Track}>());

  function toggleDeafen() {
    const next = !deafenRef.current;
    deafenRef.current = next;
    setDeafened(next);
    for (const {owner, element} of remoteElements.current.values()) {
      if (element instanceof HTMLAudioElement) element.muted = next || !!playback.current.get(owner)?.muted;
    }
  }

  function changeBandwidth(enabled: boolean) {
    lowRef.current = enabled;
    setLowBandwidth(enabled);
    localStorage.setItem('echo-low-bandwidth', String(enabled));
    for (const peer of serviceRef.current?.getRoom()?.remoteParticipants.values() ?? []) {
      for (const publication of peer.videoTrackPublications.values()) {
        publication.setVideoQuality(enabled ? VideoQuality.LOW : VideoQuality.HIGH);
      }
    }
  }

  useEffect(() => {
    for (const [id, {owner, element}] of remoteElements.current) {
      if (element instanceof HTMLVideoElement) element.hidden = (!!pinned && id !== pinned) || playback.current.get(owner)?.video === false;
    }
  }, [pinned]);

  function updatePlayback(id: string, change: Partial<{volume: number; muted: boolean; video: boolean}>) {
    const next = {volume: 100, muted: false, video: true, ...playback.current.get(id), ...change};
    playback.current.set(id, next);
    setLevels(previous => ({...previous, [id]: next}));
    for (const [sid, {owner, element}] of remoteElements.current) {
      if (owner !== id) continue;
      if (element instanceof HTMLAudioElement) {
        element.volume = next.volume / 100;
        element.muted = deafenRef.current || next.muted;
      } else {
        element.hidden = !next.video || (!!pinned && sid !== pinned);
      }
    }
  }

  async function mediaAction(action: () => Promise<void>) {
    setMediaError('');
    try { await action(); }
    catch (error) { setMediaError(error instanceof Error ? error.message : 'Устройство недоступно'); }
  }

  useEffect(() => {
    let active = true;
    const update = () => navigator.mediaDevices.enumerateDevices().then(items => {
      if (active) setDevices(items);
    }).catch(() => undefined);
    void update();
    navigator.mediaDevices.addEventListener('devicechange', update);
    return () => {
      active = false;
      navigator.mediaDevices.removeEventListener('devicechange', update);
    };
  }, []);
  const mediaContainer = useRef<HTMLDivElement>(null);
  const serviceRef = useRef<LiveKitService | null>(null);
  const [connectionDetail, setConnectionDetail] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'disconnected'>('connecting');

  const token = call?.token;
  const {held: speakingKey, error: pttError} = usePushToTalk(Boolean(token) && ptt && connectionStatus === 'connected', pttKey);
  const desiredMic = useRef(false);
  desiredMic.current = ptt && speakingKey && connectionStatus === 'connected';
  const pttWasActive = useRef(false);

  useEffect(() => {
    const local = serviceRef.current?.getLocalParticipant();
    if (!local || !token) { pttWasActive.current = false; return; }
    if (!ptt && !pttWasActive.current) return;
    pttWasActive.current = ptt;
    let active = true;
    const service = serviceRef.current;
    micQueue.current = micQueue.current.catch(() => undefined).then(async () => {
      if (serviceRef.current !== service) return;
      await local.setMicrophoneEnabled(desiredMic.current);
      if (active) setMic(local.isMicrophoneEnabled);
    }).catch(() => { if (active) setMediaError('Не удалось переключить микрофон'); });
    return () => {active = false;};
  }, [ptt, speakingKey, token, connectionStatus]);
  const roomUrl = call?.url;

  useEffect(() => {
    if (!token || !roomUrl) return;
    let mounted = true;
    setConnectionStatus('connecting');
    setConnectionDetail('');
    setScreens([]);
    setPinned(null);
    deafenRef.current = false;
    setDeafened(false);
    const service = new LiveKitService();
    serviceRef.current = service;
    const elements = new Map<string, HTMLMediaElement>();

    const config: LiveKitConfig = {
      url: roomUrl,
      token,
      roomName: roomId,
      userName: 'Пользователь',
    };

    const events: LiveKitEvents = {
      onParticipantJoined: (participant) => {
        if (mounted) {
          setParticipants(prev => prev.some(p => p.id === participant.identity) ? prev : [...prev, {
            id: participant.identity,
            name: participant.name || participant.identity,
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
        if (!mounted || !mediaContainer.current || elements.has(publication.trackSid)) return;
        const element = track.attach();
        if (track.kind === 'video') {
          element.className = 'mx-auto max-h-80 w-auto max-w-full rounded-lg object-contain';
          if (lowRef.current) publication.setVideoQuality(VideoQuality.LOW);
          if (publication.source === Track.Source.ScreenShare) {
            setScreens(current => [...current, {id: publication.trackSid, name: participant.name || participant.identity}]);
          }
        }
        if (element instanceof HTMLAudioElement) element.muted = deafenRef.current;
        const options = playback.current.get(participant.identity);
        if (options) {
          if (element instanceof HTMLAudioElement) {
            element.volume = options.volume / 100;
            element.muted = deafenRef.current || options.muted;
          } else {
            element.hidden = !options.video;
          }
        }
        if (element instanceof HTMLVideoElement && pinRef.current && pinRef.current !== publication.trackSid) element.hidden = true;
        remoteElements.current.set(publication.trackSid, {owner: participant.identity, element, track});
        elements.set(publication.trackSid, element);
        mediaContainer.current.appendChild(element);
      },
      onTrackUnpublished: (publication) => {
        const removed = remoteElements.current.get(publication.trackSid);
        if (removed) removed.track.detach(removed.element);
        elements.get(publication.trackSid)?.remove();
        if (mounted && publication.source === Track.Source.ScreenShare) {
          setScreens(current => current.filter(screen => screen.id !== publication.trackSid));
          setPinned(current => current === publication.trackSid ? null : current);
        }
        elements.delete(publication.trackSid);
        remoteElements.current.delete(publication.trackSid);
      },
      onActiveSpeakersChanged: (speakers) => {
        if (mounted) setSpeakers(speakers.map(speaker => speaker.identity));
        if (mounted) {
          setParticipants(prev => prev.map(p => ({
            ...p,
            isSpeaking: speakers.some(s => s.identity === p.id),
          })));
        }
      },
      onConnectionDetail: detail => { if (mounted) setConnectionDetail(detail); },
      onConnectionStateChanged: (state) => {
        if (mounted) {
          setConnectionStatus(state === 'connected' || state === 'disconnected' ? state : 'connecting');
        }
      },
    };

    service.connect(config, events).catch((error) => {
      console.error('Failed to connect to LiveKit:', error);
      if (mounted) {
        setConnectionStatus('disconnected');
        setConnectionDetail('Подключение к голосовому серверу не удалось.');
      }
    });

    return () => {
      mounted = false;
      serviceRef.current = null;
      for (const {track, element} of remoteElements.current.values()) { track.detach(element); element.remove(); }
      elements.clear();
      remoteElements.current.clear();
      void service.disconnect();
    };
  }, [roomId, token, roomUrl]);

  useEffect(() => {
    const element = cameraVideo.current;
    const track = serviceRef.current?.getRoom()?.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if (!camera || connectionStatus !== 'connected' || !element || !track) return;
    track.attach(element);
    return () => { track.detach(element); };
  }, [camera, connectionStatus, selectedDevices.videoinput]);

  function getRoom(): Room {
    const room = serviceRef.current?.getRoom();
    if (!room || room.state !== 'connected') throw new Error('Сначала подключитесь к комнате');
    return room;
  }

  async function toggleDevice(source: 'microphone' | 'camera') {
    const local = getRoom().localParticipant;
    if (source === 'microphone') {
      await micQueue.current.catch(() => undefined);
      if (ptt) return;
      await local.setMicrophoneEnabled(!local.isMicrophoneEnabled);
      setMic(local.isMicrophoneEnabled);
    } else {
      await local.setCameraEnabled(!local.isCameraEnabled);
      setCamera(local.isCameraEnabled);
    }
    setDevices(await navigator.mediaDevices.enumerateDevices());
  }

  function clearShare() {
    setIsScreenSharing(false);
    setPublishedAudio(false);
    setSharePreview(null);
  }

  async function toggleShare() {
    if (shareBusy.current) return;
    shareBusy.current = true;
    setSharePending(true);
    try {
      const local = getRoom().localParticipant;
      if (local.isScreenShareEnabled) {
        await local.setScreenShareEnabled(false);
        clearShare();
        return;
      }
      const publication = await local.setScreenShareEnabled(true, { audio: shareAudio,
        resolution: lowRef.current ? {width: 960, height: 540, frameRate: 15} : undefined });
      const videoTrack = publication?.track;
      if (!videoTrack) throw new Error('Экран не был захвачен');
      const audioTrack = local.getTrackPublication(Track.Source.ScreenShareAudio);
      setIsScreenSharing(true);
      setSharePreview(new MediaStream([videoTrack.mediaStreamTrack]));
      setPublishedAudio(Boolean(audioTrack && !audioTrack.isMuted));
      videoTrack.once(TrackEvent.Ended, clearShare);
      if (shareAudio && !audioTrack) {
        setMediaError('Источник не передал звук. Выберите источник с поддержкой звука и разрешите его захват.');
      }
    } finally {
      shareBusy.current = false;
      setSharePending(false);
    }
  }

  async function toggleShareAudio(enabled: boolean) {
    if (!isScreenSharing) {
      setShareAudio(enabled);
      return;
    }
    if (shareBusy.current) return;
    shareBusy.current = true;
    setSharePending(true);
    try {
      const local = getRoom().localParticipant;
      const publication = local.getTrackPublication(Track.Source.ScreenShareAudio);
      if (!publication?.track) {
        setShareAudio(enabled);
        throw new Error('В текущем показе нет аудиодорожки. Остановите показ и запустите его снова, разрешив звук в выборе источника.');
      }
      if (enabled) await publication.unmute();
      else await publication.mute();
      setPublishedAudio(!publication.isMuted);
      setShareAudio(enabled);
    } finally {
      shareBusy.current = false;
      setSharePending(false);
    }
  }

  const leaveDialog = useRef<HTMLDialogElement>(null);

  function pauseCall() {
    leaveDialog.current?.close();
    setConnectionStatus('disconnected');
    setParticipants([]);
    setSpeakers([]);
    setMic(false);
    setCamera(false);
    clearShare();
    onPauseCall();
  }

  const handleLeave = async () => {
    try {
      await apiClient.leaveRoom(roomId);
    } catch (error) {
      console.error("Could not update room membership:", error);
    } finally {
      onLeave();
    }
  };



  const displayCaptureAvailable = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const audioOutputAvailable = 'setSinkId' in HTMLMediaElement.prototype;
  const deviceOptions = ([['audioinput', 'Микрофон'], ['videoinput', 'Камера'], ['audiooutput', 'Динамики']] as const)
    .filter(([kind]) => !compact || kind !== 'audiooutput' || audioOutputAvailable);
  const deviceSelects = <div className={compact ? 'grid gap-2' : 'flex flex-wrap gap-4'}>
    {deviceOptions.map(([kind, label]) => (
      <label key={kind} className={compact ? 'grid gap-1 text-sm' : 'text-sm'}>{label}
        <select className={compact ? 'w-full rounded-md bg-[#2E333B] px-2' : 'ml-2 bg-[#2E333B]'}
          value={selectedDevices[kind] ?? 'default'} disabled={connectionStatus !== 'connected'}
          onChange={event => {
            const deviceId = event.target.value;
            void mediaAction(async () => {
              await getRoom().switchActiveDevice(kind, deviceId);
              setSelectedDevices(current => ({ ...current, [kind]: deviceId }));
            });
          }}>
          <option value="default">По умолчанию</option>
          {devices.filter(device => device.kind === kind && device.deviceId && device.deviceId !== 'default')
            .map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `${label} ${index + 1}`}</option>)}
        </select>
      </label>
    ))}
  </div>;
  const testDeviceButton = <button type="button" onClick={() => setTestDevices(true)}>Проверка устройств</button>;

  const idleCall = <section className="flex h-full flex-col items-center justify-center gap-4 overflow-auto p-4 text-center">
      <h2 className="text-xl font-semibold">Голосовой звонок</h2>
      <button type="button" disabled={joiningCall} onClick={onJoinCall}
        className="rounded-lg bg-[#7056C8] px-4 py-2 disabled:opacity-50">
        {joiningCall ? 'Подключение…' : 'Присоединиться к звонку'}
      </button>
      <button type="button" disabled={joiningCall} onClick={() => void handleLeave()}
        className="px-3 py-2 text-sm text-[#C8BFED]">Выйти из комнаты</button>
    </section>;


  const inVoice = new Set(voice ?? []);
  if (call && connectionStatus === 'connected') {
    if (self) inVoice.add(self.id);
    participants.forEach(participant => inVoice.add(participant.id));
  }
  const members: PublicProfile[] = Object.values(profiles);
  if (self && !profiles[self.id]) members.push(self);
  members.sort((a, b) => Number(inVoice.has(b.id)) - Number(inVoice.has(a.id)) ||
    a.username.localeCompare(b.username, 'ru'));

  return (
    <div className={'flex h-full overflow-hidden' + (compact ? ' flex-col' : '')}>
      <div className={compact
        ? (showPeople ? 'flex min-h-0 flex-1 flex-col bg-[#151B26]' : 'hidden')
        : 'flex w-48 shrink-0 flex-col border-r border-[#2E333B] bg-[#151B26] xl:w-64'}>
        {!compact && call && <div className="p-4 flex items-center justify-between">
          <button
            onClick={() => leaveDialog.current?.showModal()}
            aria-label="Выйти из звонка"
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
        </div>}
        <div className="flex-1 p-4 overflow-y-auto">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#A6B0C4]">Участники</h3>
          <ul className="space-y-2" aria-label="Участники канала">
            {members.map(profile => {
              const remote = call ? participants.find(participant => participant.id === profile.id) : undefined;
              const speaking = speakers.includes(profile.id);
              const active = inVoice.has(profile.id);
              return <li key={profile.id} className="flex items-start gap-3 rounded-lg bg-[#2E333B] p-3">
                {avatar(profile, profile.username, speaking)}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" style={{color: profile.nickname_color ?? undefined}}>
                    <DiscoveryBadge text={profile.discovery_badge} /> <ProfileTag text={profile.annual_badge} color={profile.annual_badge_color} />{" "}{profile.username}{self?.id === profile.id ? ' · Вы' : ''}
                  </p>
                  <ProfileTag text={profile.tag_text} color={profile.tag_color} />
                  {active && <p className="text-xs text-green-300">Онлайн · В звонке</p>}
                  {remote && <>
                    <input aria-label={`Громкость: ${profile.username}`} type="range" min="0" max="100"
                      className="w-full" value={levels[profile.id]?.volume ?? 100}
                      onChange={event => updatePlayback(profile.id, {volume: Number(event.target.value)})} />
                    <label className="block text-xs">
                      <input type="checkbox" checked={levels[profile.id]?.video ?? true}
                        onChange={event => updatePlayback(profile.id, {video: event.target.checked})} /> Видео
                    </label>
                    <p className="text-xs text-[#A6B0C4]">{speaking ? 'Говорит' : remote.isMuted ? 'Микрофон выкл' : 'Микрофон включён'}</p>
                  </>}
                </div>
                {remote && <button type="button" aria-label={`Звук участника ${profile.username}`}
                  aria-pressed={levels[profile.id]?.muted ?? false}
                  onClick={() => updatePlayback(profile.id, {muted: !levels[profile.id]?.muted})}
                  title="Выключить звук у себя">🔇</button>}
              </li>;
            })}
          </ul>
        </div>
        {!compact && call && <div className="p-4 border-t border-[#2E333B]">
          <button
            onClick={() => leaveDialog.current?.showModal()}
            className="w-full py-3 rounded-lg bg-[#FF4757] text-white font-medium hover:bg-[#FF6B81] transition-colors flex items-center justify-center gap-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            Выйти из звонка
          </button>
        </div>}
      </div>
      {!call ? <div className={compact && showPeople ? 'hidden' : 'min-h-0 flex-1'}>{idleCall}</div> :
      <div className={'flex min-w-0 flex-col bg-[#101622] ' + (compact && showPeople ? 'shrink-0' : 'min-h-0 flex-1')}>
        <div className={compact && showPeople ? 'hidden' : 'min-h-0 flex-1 overflow-y-auto p-4'}>
          <div className="mx-auto w-full max-w-4xl text-center">
            {!compact && <h2 className="text-3xl font-bold text-white mb-4">{roomName}</h2>}
            {compact && <p role="status" className="mb-3 text-sm text-[#A6B0C4]">
              {connectionStatus === 'connected' ? 'Подключено' : connectionStatus === 'connecting' ? 'Подключение…' : 'Нет соединения'}
            </p>}
            <CallDiagnostics room={serviceRef.current?.getRoom() ?? null} status={connectionStatus} reason={connectionDetail} />
            {screens.length > 0 && <div className="my-3 flex flex-wrap justify-center gap-2" aria-label="Демонстрации">
              {screens.map(screen => <div key={screen.id} className="rounded bg-[#192334] px-3 py-2 text-sm">
                <button type="button" aria-pressed={pinned === screen.id}
                  onClick={() => setPinned(current => current === screen.id ? null : screen.id)}>
                  {pinned === screen.id ? 'Открепить' : 'Закрепить'} · {profiles[remoteElements.current.get(screen.id)?.owner ?? '']?.username ?? screen.name}
                </button>
                <button className="ml-2" type="button" onClick={() => void mediaAction(async () => {
                  const media = remoteElements.current.get(screen.id)?.element;
                  if (!media?.requestFullscreen) throw new Error('Полноэкранный просмотр здесь недоступен');
                  setPinned(screen.id);
                  await media.requestFullscreen();
                })}>На весь экран</button>
              </div>)}
            </div>}
            <div ref={mediaContainer} className={compact ? 'grid grid-cols-1 gap-2' : undefined} />
            {sharePreview && <figure className="mx-auto my-3 max-w-xl">
              <video ref={previewVideo} autoPlay muted playsInline className="max-h-64 w-full rounded-lg bg-black object-contain" />
              <figcaption className="text-sm text-[#A0A4A8]">Предпросмотр вашей демонстрации</figcaption>
            </figure>}
            <p className="text-[#A0A4A8] mb-3">
              {participants.length} участник(ов) в комнате
            </p>
            {camera && connectionStatus === 'connected' && (
              <figure className="mx-auto my-3 w-full max-w-52">
                <video ref={cameraVideo} autoPlay muted playsInline
                  className="aspect-video w-full rounded-lg bg-black object-cover" />
                <figcaption className="mt-1 text-xs text-[#A0A4A8]">Ваша камера</figcaption>
              </figure>
            )}
            <div className="flex flex-wrap justify-center gap-2 text-xs">
              {connectionStatus === 'connected' && (
                <span className="rounded-full bg-[#1A1D23] px-3 py-1 text-[#D2D5DB]">
                  {mic ? 'Микрофон включён' : 'Микрофон выключен'}
                </span>
              )}
              {isScreenSharing && (
                <span className="rounded-full bg-[#6C5CE7]/20 px-3 py-1 text-[#DDD6FE]">
                  Идёт демонстрация экрана
                </span>
              )}
            </div>
          </div>
        </div>
        <div className={'shrink-0 space-y-3 border-t border-[#2E333B] ' +
          (compact ? 'max-h-[52dvh] overflow-y-auto bg-[#151B26] px-3 py-2' : 'p-4')}>
          <div className={compact ? 'grid grid-cols-3 gap-1.5' : 'flex flex-wrap gap-3'}>
            <button type="button" aria-pressed={mic} className={compact ? 'echo-call-button' : undefined}
              disabled={connectionStatus !== 'connected' || ptt} onClick={() => void mediaAction(() => toggleDevice('microphone'))}>
              Микрофон <span>{mic ? 'вкл' : 'выкл'}</span>
            </button>
            <button type="button" aria-pressed={deafened} onClick={toggleDeafen}>
              {deafened ? 'Включить звук звонка' : 'Не слышать звонок'}
            </button>
            <button type="button" aria-pressed={camera} className={compact ? 'echo-call-button' : undefined}
              disabled={connectionStatus !== 'connected'} onClick={() => void mediaAction(() => toggleDevice('camera'))}>
              Камера <span>{camera ? 'вкл' : 'выкл'}</span>
            </button>
            {compact && <button type="button" className="echo-call-button echo-leave" aria-label="Выйти из звонка"
              onClick={() => leaveDialog.current?.showModal()}>Выйти</button>}
            {!compact && <>
              <button type="button" disabled={connectionStatus !== 'connected' || sharePending}
                onClick={() => void mediaAction(toggleShare)}>{isScreenSharing ? 'Остановить показ' : 'Показать экран'}</button>
              <label><input type="checkbox" checked={isScreenSharing ? publishedAudio : shareAudio} disabled={sharePending}
                onChange={event => void mediaAction(() => toggleShareAudio(event.target.checked))} /> Звук демонстрации</label>
              {testDeviceButton}
            </>}
          </div>
          <details className="rounded-lg bg-[#1D2535] px-3 py-1 text-sm">
            <summary>Управление звуком и сетью</summary>
            <label className="block"><input type="checkbox" checked={ptt} onChange={event => {
              setPtt(event.target.checked);
              localStorage.setItem('echo-ptt-enabled', String(event.target.checked));
            }} /> Push-to-Talk</label>
            {ptt && <label className="block">Клавиша <select value={pttKey} onChange={event => {
              setPttKey(event.target.value);
              localStorage.setItem('echo-ptt-key', event.target.value);
            }}>{pttKeys.map(key => <option key={key.code} value={key.code}>{key.label}</option>)}</select></label>}
            {pttError && <p role="alert">{pttError}</p>}
            <label className="block"><input type="checkbox" checked={lowBandwidth}
              onChange={event => changeBandwidth(event.target.checked)} /> Режим слабой сети</label>
          </details>
          {compact ? <details className="rounded-lg bg-[#1D2535] px-3">
            <summary className="cursor-pointer">Устройства{displayCaptureAvailable ? ' и показ экрана' : ''}</summary>
            <div className="space-y-2 pb-2">
              {deviceSelects}
              <div className="flex flex-wrap gap-x-3">
                {testDeviceButton}
                {displayCaptureAvailable && <>
                  <button type="button" disabled={connectionStatus !== 'connected' || sharePending}
                    onClick={() => void mediaAction(toggleShare)}>{isScreenSharing ? 'Остановить показ' : 'Показать экран'}</button>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={isScreenSharing ? publishedAudio : shareAudio} disabled={sharePending}
                      onChange={event => void mediaAction(() => toggleShareAudio(event.target.checked))} /> Звук демонстрации
                  </label>
                </>}
              </div>
            </div>
          </details> : deviceSelects}
          {testDevices && <DeviceTest cameraId={selectedDevices.videoinput} microphoneId={selectedDevices.audioinput} onClose={() => setTestDevices(false)} />}
          {mediaError && <p role="alert" className="text-red-300">{mediaError}</p>}
        </div>
      </div>}
      <dialog ref={leaveDialog} aria-labelledby="echo-leave-title"
        className="w-[calc(100%-2rem)] max-w-sm rounded-xl border border-[#354157] bg-[#192334] p-5 text-white backdrop:bg-black/70">
        <h2 id="echo-leave-title" className="font-semibold">Выйти из звонка?</h2>
        <p className="my-3 text-sm text-[#A6B0C4]">Голос, камера и показ экрана отключатся. Чат комнаты останется доступен.</p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus onClick={() => leaveDialog.current?.close()}>Остаться</button>
          <button type="button" className="rounded-lg bg-[#572837] px-3 py-2 text-[#FFD2D9]" onClick={pauseCall}>
            Выйти из звонка
          </button>
        </div>
      </dialog>
    </div>
  );
}