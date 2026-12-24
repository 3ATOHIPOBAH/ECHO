import {Games} from '../../../activities/Games';
import {microphone,noiseMode,voiceAvailable,VoiceFilter,type NoiseMode} from '../../../activities/noise';
import {SoundDesk} from './SoundDesk';
import {ProfileButton} from '../Community';
import {SafetyActions} from '../Safety';
import { useCallAudio } from '../../hooks/useCallAudio';
import { DiscoveryBadge, ProfileTag } from '../ProfileTag';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LiveKitService, LiveKitConfig, LiveKitEvents } from '../../services/livekit';
import { apiClient, serverAddress, type PublicProfile, type RoomConnection } from '../../services/api';
import { Room, Track, TrackEvent, VideoQuality } from 'livekit-client';
import { VoiceWave } from './VoiceWave';
import {usePreferences,shortcutMatches} from '../../hooks/preferences';
import { pttKeys, usePushToTalk } from '../../hooks/usePushToTalk';
import { CallDiagnostics } from './CallDiagnostics';
import { DeviceTest } from '../settings/DeviceTest';
import { Toggle } from '../settings/Toggle';
import { CallIcon } from './CallIcon';
import {CallTime,soundVolume} from '../Personal';
import joinSound from '../../assets/echo-join.wav?url';
import leaveSound from '../../assets/echo-leave.wav?url';
import { claimMicrophoneHint } from '../../services/microphonePreferences';
import './call-stage.css';

interface RoomScreenProps {
  quiet: boolean;
  callAttempt: number;
  roomId: string;
  roomName: string;
  background?: string | null;
  participantsWidth: number;
  participantsSeparator: ReactNode;
  call?: RoomConnection['livekit'];
  accountId: string;
  startWithMicrophone?: boolean;
  compact: boolean;
  showPeople: boolean;
  joiningCall: boolean;
  tileMessages: Record<string, string>;
  profiles: Record<string, PublicProfile>;
  onProfiles: (profiles: Record<string, PublicProfile>) => void;
  onOpenProfile: () => void;
  onPauseCall: () => void;
  onJoinCall: () => void;
  onLeave: () => void;
}

export function RoomScreen({
  quiet, callAttempt, roomId, roomName, background, participantsWidth, participantsSeparator, call, accountId, startWithMicrophone, compact, showPeople, joiningCall,
  tileMessages, profiles, onProfiles, onOpenProfile, onPauseCall, onJoinCall, onLeave,
}: RoomScreenProps) {
  const [voice, setVoice] = useState<string[] | null>(null);
  const [self, setSelf] = useState<PublicProfile | null>(null);
  const [speakers, setSpeakers] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void apiClient.accountProfile().then(({user}) => { if (active) setSelf(user); }).catch(() => undefined);
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const {participants, voice} = await apiClient.roomProfiles(roomId);
        if (!active) return;
        onProfiles(Object.fromEntries(participants.map(profile => [profile.id, profile])));
        setVoice(voice ?? null);
      } catch {
        // Keep the most recent list during a temporary request failure.
      } finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [roomId, onProfiles]);

  function avatar(profile: PublicProfile | undefined, label: string, speaking: boolean) {
    return <span data-frame={profile?.frame} aria-label={speaking ? label + ' говорит' : label}
      className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7]/20 font-bold ' +
        (speaking ? 'ring-2 ring-green-400 ring-offset-2 ring-offset-[#2E333B]' : 'ring-1 ring-[#454953]')}>
      {profile?.avatar ? <img src={profile.avatar} alt="" className="h-full w-full rounded-full object-cover" /> :
        label.charAt(0).toUpperCase()}
    </span>;
  }

  const [participants, setParticipants] = useState<Array<{ id: string; name: string; isMuted: boolean }>>([]);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useState(false);
  const [noise, setNoise] = useState(noiseMode);
  const noiseSupported = !!navigator.mediaDevices?.getSupportedConstraints?.().noiseSuppression;
  const [noisePending, setNoisePending] = useState(false);
  const [micHint, setMicHint] = useState(false);
  const [ptt, setPtt] = useState(() => localStorage.getItem('echo-ptt-enabled') === 'true');
  const {values,save}=usePreferences(accountId);
  const pttKey=values.ptt;
  const micQueue = useRef(Promise.resolve());
  const pttRef = useRef(ptt);
  pttRef.current = ptt;
  const [deafened, setDeafened] = useState(false);
  const deafenRef = useRef(false);
  const [callSounds, setCallSounds] = useState(() => localStorage.getItem('echo.call-sounds') !== 'false');
  const callSoundsRef = useRef(callSounds);
  callSoundsRef.current = callSounds && !quiet;
  const notificationAudio = useRef<HTMLAudioElement | null>(null);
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
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedDevices, setSelectedDevices] = useState<Partial<Record<MediaDeviceKind, string>>>({});

  useEffect(() => {
    if (previewVideo.current) previewVideo.current.srcObject = sharePreview;
  }, [sharePreview]);
  const [mediaError, setMediaError] = useState('');
  type Level = {volume: number; muted: boolean; video: boolean};
  const [levels, setLevels] = useState<Record<string, Level>>({});
  const playback = useRef(new Map<string, Level>());
  const volumeKey = accountId ? 'echo.volume.' + serverAddress() + '.' + accountId : '';
  const remoteElements = useRef(new Map<string, {owner: string; element: HTMLMediaElement; track: Track}>());

  useEffect(() => {
    const saved = new Map<string, Level>();
    try {
      const values = JSON.parse(localStorage.getItem(volumeKey) || '{}');
      for (const [id, volume] of Object.entries(values)) {
        if (typeof volume === 'number' && volume >= 0 && volume <= 100) saved.set(id, {volume, muted:false, video:true});
      }
    } catch { /* Corrupt preferences fall back to full volume. */ }
    playback.current = saved;
    setLevels(Object.fromEntries(saved));
    for (const {owner, element} of remoteElements.current.values()) {
      if (element instanceof HTMLAudioElement) element.volume = (saved.get(owner)?.volume ?? 100) / 100;
    }
  }, [volumeKey]);

  function toggleDeafen() {
    const next = !deafenRef.current;
    deafenRef.current = next;
    setDeafened(next);
    if (next) notificationAudio.current?.pause();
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
    if (volumeKey && change.volume !== undefined) {
      try {
        localStorage.setItem(volumeKey, JSON.stringify(Object.fromEntries(
          Array.from(playback.current, ([peer, options]) => [peer, options.volume]))));
      } catch { /* The current call still uses the selected volume. */ }
    }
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
    if (!navigator.mediaDevices) return;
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

  const {blocked, resume} = useCallAudio(serviceRef, mediaContainer, !!call && connectionStatus === 'connected', deafened);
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
      await microphone(local,desiredMic.current);
      if (active) setMic(local.isMicrophoneEnabled);
    }).catch(() => { if (active) setMediaError('Не удалось переключить микрофон'); });
    return () => {active = false;};
  }, [ptt, speakingKey, token, connectionStatus]);
  const roomUrl = call?.url;

  useEffect(() => {
    setMic(false);
    setMicHint(false);
    if (!token || !roomUrl) return;
    let mounted = true;
    setConnectionStatus('connecting');
    setConnectionDetail('');
    setScreens([]);
    setPinned(null);
    setParticipants([]);
    setSpeakers([]);
    setCamera(false);
    clearShare();
    setMediaError('');
    const service = new LiveKitService();
    serviceRef.current = service;
    const elements = new Map<string, HTMLMediaElement>();
    const sound = new Audio();
    notificationAudio.current = sound;
    const present = new Set<string>();
    function playSound(url: string) {
      if (!callSoundsRef.current || deafenRef.current) return;
      sound.volume = soundVolume();
      sound.src = url;
      void sound.play().catch(() => undefined);
    }

    const config: LiveKitConfig = {
      microphoneId: values.audioinput==='default' ? undefined : values.audioinput,
      outputId: values.audiooutput==='default' || !('setSinkId' in HTMLMediaElement.prototype) ? undefined : values.audiooutput,
      url: roomUrl,
      token,
      roomName: roomId,
      userName: 'Пользователь',
    };

    const events: LiveKitEvents = {
      onParticipantJoined: (participant, announce) => {
        if (mounted) {
          if (announce && !present.has(participant.identity)) playSound(joinSound);
          present.add(participant.identity);
          setParticipants(prev => prev.some(p => p.id === participant.identity) ? prev : [...prev, {
            id: participant.identity,
            name: participant.name || participant.identity,
            isMuted: !participant.isMicrophoneEnabled,
          }]);
        }
      },
      onParticipantLeft: (participant) => {
        if (mounted) {
          if (present.delete(participant.identity) && service.getRoom()?.state === 'connected') playSound(leaveSound);
          setParticipants(prev => prev.filter(p => p.id !== participant.identity));
        }
      },
      onParticipantMicrophoneChanged: (participant) => {
        if (mounted) setParticipants(current => current.map(peer => peer.id === participant.identity
          ? {...peer, isMuted: !participant.isMicrophoneEnabled} : peer));
      },
      onTrackPublished: (track, publication, participant) => {
        if (!mounted || !mediaContainer.current || elements.has(publication.trackSid)) return;
        const element = track.attach();
        if (track.kind === 'video') {
          element.className = 'mx-auto max-h-80 w-auto max-w-full rounded-lg object-contain';
          if (publication.source === Track.Source.Camera) element.classList.add('echo-call-remote-camera');
          if (lowRef.current) publication.setVideoQuality(VideoQuality.LOW);
          if (publication.source === Track.Source.ScreenShare) {
            element.classList.add('echo-shared-screen');
            setScreens(current => [...current, {id: publication.trackSid, name: participant.name || participant.identity}]);
          }
        }
        if (element instanceof HTMLAudioElement) element.muted = deafenRef.current;
        const options = playback.current.get(participant.identity);
        if (options) {
          if (element instanceof HTMLVideoElement) {
            element.hidden = !options.video;
          } else {
            element.volume = options.volume / 100;
            element.muted = deafenRef.current || options.muted;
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
        if (!mounted) return;
        const identities = speakers.map(speaker => speaker.identity);
        setSpeakers(identities);
        for (const {owner, element} of remoteElements.current.values()) {
          if (element.classList.contains('echo-call-remote-camera')) {
            element.dataset.speaking = String(identities.includes(owner));
          }
        }
      },
      onConnectionDetail: detail => { if (mounted) setConnectionDetail(detail); },
      onConnectionStateChanged: (state) => {
        if (mounted) {
          setConnectionStatus(state === 'connected' || state === 'disconnected' ? state : 'connecting');
        }
      },
    };

    const connected = service.connect(config, events).catch((error) => {
      console.error('Failed to connect to LiveKit:', error);
      if (mounted) {
        setConnectionStatus('disconnected');
        setConnectionDetail('Подключение к голосовому серверу не удалось.');
      }
    });
    micQueue.current = connected.then(async () => {
      const local = service.getLocalParticipant();
      if (!mounted || !startWithMicrophone || pttRef.current || !local || service.getRoom()?.state !== 'connected') return;
      await microphone(local,true);
      if (mounted) setMic(local.isMicrophoneEnabled);
    }).catch(() => {
      if (mounted) setMediaError('Не удалось включить микрофон при входе в звонок.');
    });

    return () => {
      mounted = false;
      sound.pause();
      notificationAudio.current = null;
      serviceRef.current = null;
      for (const {track, element} of remoteElements.current.values()) { track.detach(element); element.remove(); }
      elements.clear();
      remoteElements.current.clear();
      void service.disconnect();
    };
  }, [roomId, token, roomUrl, startWithMicrophone, callAttempt]);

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

  async function changeNoise(mode:NoiseMode) {
    const room=getRoom();
    setNoisePending(true);
    const update=micQueue.current.catch(()=>undefined).then(async()=>{
      if(serviceRef.current?.getRoom()!==room)return;
      const track=room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
      async function apply(next:NoiseMode){
        if(!track)return;
        if(track.getProcessor())await track.stopProcessor();
        await track.restartTrack({...room.options.audioCaptureDefaults,noiseSuppression:next==='browser',echoCancellation:true});
        if(next==='voice')await track.setProcessor(new VoiceFilter());
      }
      try{await apply(mode)}catch(error){await apply(noise);throw error}
      room.options.audioCaptureDefaults={...room.options.audioCaptureDefaults,noiseSuppression:mode==='browser'};
      localStorage.setItem('echo.noiseSuppression',String(mode==='browser'));
      localStorage.setItem('echo.noiseMode',mode);
      setNoise(mode);
    });
    micQueue.current = update;
    try { await update; } finally { setNoisePending(false); }
  }

  useEffect(()=>{
    function key(event:KeyboardEvent){
      if(connectionStatus!=='connected' || ptt || !shortcutMatches(event,values.mic)) return;
      event.preventDefault();
      void mediaAction(()=>toggleDevice('microphone'));
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });

  useEffect(()=>{
    if(connectionStatus!=='connected') return;
    const service=serviceRef.current;
    const room=service?.getRoom();
    if(!room) return;
    let active=true;
    async function applySound(){
      for(const kind of ['audioinput','audiooutput'] as const){
        if(!active || !room) return;
        if(kind==='audiooutput' && !('setSinkId' in HTMLMediaElement.prototype)) continue;
        const deviceId=values[kind];
        if(deviceId===room.getActiveDevice(kind)) continue;
        try {
          if(!await room.switchActiveDevice(kind,deviceId)) throw new Error();
        } catch {
          if(active) setMediaError('Не удалось выбрать устройство. Проверьте настройки звука.');
        }
      }
    }
    void applySound();
    return ()=>{active=false;};
  },[connectionStatus,values.audioinput,values.audiooutput,token]);

  async function toggleDevice(source: 'microphone' | 'camera') {
    const local = getRoom().localParticipant;
    if (source === 'microphone') {
      if (claimMicrophoneHint(accountId)) setMicHint(true);
      const service = serviceRef.current;
      const toggle = micQueue.current.catch(() => undefined).then(async () => {
        if (pttRef.current || serviceRef.current !== service) return;
        await microphone(local,!local.isMicrophoneEnabled);
        if (serviceRef.current === service) setMic(local.isMicrophoneEnabled);
      });
      micQueue.current = toggle;
      await toggle;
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
    settingsDialog.current?.close();
    setTestDevices(false);
    setConnectionStatus('disconnected');
    setParticipants([]);
    setSpeakers([]);
    setMic(false);
    setCamera(false);
    clearShare();
    deafenRef.current = false;
    setDeafened(false);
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
    .filter(([kind]) => kind !== 'audiooutput' || audioOutputAvailable);
  const deviceSelects = <div className="grid gap-3">
    {deviceOptions.map(([kind, label]) => (
      <label key={kind} className="grid gap-1 text-sm">{label}
        <select className="w-full rounded-md bg-[#283247] px-2 py-2"
          value={kind==='videoinput' ? selectedDevices[kind] ?? 'default' : values[kind]} disabled={connectionStatus !== 'connected'}
          onChange={event => {
            const deviceId = event.target.value;
            if(kind!=='videoinput'){save(kind,deviceId);return;}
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
  const online = (p:PublicProfile) => !!p.presence && p.presence !== 'offline';
  members.sort((a, b) => Number(inVoice.has(b.id)) - Number(inVoice.has(a.id)) ||
    Number(online(b)) - Number(online(a)) || a.username.localeCompare(b.username, 'ru'));

  const localParticipant = serviceRef.current?.getLocalParticipant();
  const callParticipants = [
    {id: self?.id ?? localParticipant?.identity ?? '', name: 'Вы', local: true},
    ...participants.map(participant => ({...participant, local: false})),
  ];

  return (
    <div className={'flex h-full overflow-hidden' + (compact ? ' flex-col' : '')}>
      <div style={compact ? undefined : {width: participantsWidth}} className={!showPeople ? 'hidden' : compact
        ? 'flex min-h-0 flex-1 flex-col bg-[#151B26]'
        : 'flex min-w-0 shrink-0 flex-col bg-[#151B26]'}>
        <div className="flex-1 p-4 overflow-y-auto">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#A6B0C4]">Участники</h3>
          <ul className="space-y-2" aria-label="Участники канала">
            {members.map(profile => {
              const remote = call ? participants.find(participant => participant.id === profile.id) : undefined;
              const speaking = speakers.includes(profile.id);
              const active = inVoice.has(profile.id);
              const isSelf = self?.id === profile.id;
              const muted = isSelf && call && connectionStatus === 'connected' ? !mic : remote?.isMuted;
              const micStatus = speaking ? 'Говорит' : muted ? 'Микрофон выключен' : 'Микрофон включён';
              const profileAvatar = avatar(profile, profile.username, speaking);
              return <li key={profile.id} className="flex items-center gap-3 rounded-lg bg-[#2E333B] p-3">
                <div className="relative shrink-0">
                  {isSelf ? <button type="button" aria-label="Открыть свой профиль" title="Открыть свой профиль"
                    className="block rounded-full" onClick={onOpenProfile}>{profileAvatar}</button> : <ProfileButton id={profile.id} name={profile.username}>{profileAvatar}</ProfileButton>}
                  {(muted !== undefined || speaking) && <span role="img" aria-label={micStatus} title={micStatus}
                    className={'pointer-events-none absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border border-[#151b26] bg-[#192334] p-0.5 ' +
                      (muted && !speaking ? 'text-rose-300' : 'text-green-300')}>
                    <CallIcon name="microphone" off={muted && !speaking} />
                  </span>}
                  {!active && online(profile) && <span role="img"
                    aria-label={profile.presence === 'dnd' ? 'Не беспокоить' : profile.presence === 'away' ? 'Отошёл' : 'В сети'}
                    className={'absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#151b26] ' +
                    (profile.presence === 'dnd' ? 'bg-red-400' : profile.presence === 'away' ? 'bg-amber-400' : 'bg-green-400')} />}
                  {active && muted === undefined && !speaking && <span role="img" aria-label="В звонке" title="В звонке"
                    className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#151b26] bg-green-400" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" style={{color: profile.nickname_color ?? undefined}}>
                    {profile.username}{isSelf ? ' · Вы' : ''}
                  </p>
                  {profile.custom_status && <p className="truncate text-xs opacity-80" title={profile.custom_status}>{profile.custom_status}</p>}
                  <div className="flex flex-wrap gap-1">
                    <DiscoveryBadge text={profile.discovery_badge} />
                    <ProfileTag text={profile.annual_badge} color={profile.annual_badge_color} />
                    <ProfileTag text={profile.tag_text} color={profile.tag_color} />
                  </div>
                </div>
                {!isSelf && profile.id !== accountId && <SafetyActions id={profile.id} name={profile.username} compact>
                  {remote && <section className="space-y-3 border-b border-current/15 pb-4">
                    <label className="block">
                      <span className="flex items-center justify-between gap-2">
                        Громкость
                        <span className="rounded-lg bg-violet-400/15 px-2 py-1 font-medium tabular-nums">
                          {levels[profile.id]?.volume ?? 100}%
                        </span>
                      </span>
                      <input aria-label={`Громкость: ${profile.username}`} type="range" min="0" max="100"
                        className="mt-2 h-6 w-full cursor-pointer accent-[#9A83F2]"
                        value={levels[profile.id]?.volume ?? 100}
                        onChange={event => updatePlayback(profile.id, {volume: Number(event.target.value)})} />
                    </label>
                    <Toggle label="Слышать участника" checked={!levels[profile.id]?.muted}
                      onChange={event => updatePlayback(profile.id, {muted: !event.target.checked})} />
                    <Toggle label="Показывать видео" checked={levels[profile.id]?.video ?? true}
                      onChange={event => updatePlayback(profile.id, {video: event.target.checked})} />
                  </section>}
                </SafetyActions>}
              </li>;
            })}
          </ul>
        </div>
      </div>
      {!compact && showPeople && participantsSeparator}
      {!call ? <div data-channel-background={background} className={compact && showPeople ? 'hidden' : 'echo-settings-scene echo-voice-scene min-h-0 min-w-0 flex-1'}>
        <div className="echo-wave-clip" aria-hidden="true" />
        {idleCall}
      </div> :
      <div data-channel-background={background} className={'echo-settings-scene echo-voice-scene flex min-w-0 flex-col ' + (compact && showPeople ? 'shrink-0' : 'min-h-0 flex-1')}>
        {background !== 'aurora' && background !== 'dusk' &&
          <VoiceWave room={connectionStatus === 'connected' ? serviceRef.current?.getRoom() : null} speakers={speakers} />}
        <div className={compact && showPeople ? 'hidden' : 'min-h-0 flex-1 overflow-y-auto p-4'}>
          <div className="mx-auto w-full text-center break-words">
            <h2 className="mb-2 text-xl font-bold">{roomName}</h2>
            <p role="status" className="mb-4 text-sm text-[#C3BDD5]">
              {connectionStatus === 'connected' ? <>Подключено<CallTime key={roomId}/></> : connectionStatus === 'connecting' ? 'Подключение…' : 'Нет соединения'}
            </p>
            {screens.length > 0 && <div className="my-3 flex flex-wrap justify-center gap-2" aria-label="Демонстрации">
              {screens.map(screen => <div key={screen.id} className="echo-share-strip text-sm">
                <button type="button" aria-pressed={pinned === screen.id}
                  className="echo-call-control" aria-label={pinned === screen.id ? 'Открепить показ' : 'Закрепить показ'}
                  title={pinned === screen.id ? 'Открепить показ' : 'Закрепить показ'}
                  onClick={() => setPinned(current => current === screen.id ? null : screen.id)}>
                  <CallIcon name="pin" />
                </button>
                <button className="echo-call-control" type="button" aria-label="Показ на весь экран" title="Показ на весь экран" onClick={() => void mediaAction(async () => {
                  const media = remoteElements.current.get(screen.id)?.element;
                  if (!media?.requestFullscreen) throw new Error('Полноэкранный просмотр здесь недоступен');
                  setPinned(screen.id);
                  await media.requestFullscreen();
                })}><CallIcon name="fullscreen" /></button>
                <span className="min-w-0 truncate">{profiles[remoteElements.current.get(screen.id)?.owner ?? '']?.username ?? screen.name}</span>
              </div>)}
            </div>}
            <div ref={mediaContainer} className="echo-media-stage grid grid-cols-1 gap-2" />
            {sharePreview && <figure className="mx-auto my-3 max-w-xl">
              <video ref={previewVideo} autoPlay muted playsInline className="max-h-64 w-full rounded-lg bg-black object-contain" />
              <figcaption className="text-sm text-[#A0A4A8]">Предпросмотр вашей демонстрации</figcaption>
            </figure>}
            {connectionStatus === 'connected' && <ul className="echo-call-tiles" aria-label="Участники звонка">
              {callParticipants.map(participant => {
                const profile = participant.local ? (self && profiles[self.id]) ?? self : profiles[participant.id];
                const name = profile?.username ?? participant.name;
                const speaking = speakers.includes(participant.id);
                const avatarContent = profile?.avatar ? <img data-frame={profile.frame} src={profile.avatar} alt="" /> : Array.from(name)[0]?.toUpperCase();
                return <li key={participant.id} className="echo-call-tile" data-speaking={speaking}
                  data-camera={participant.local && camera}
                  aria-label={speaking ? `${name} говорит` : name}>
                  {participant.local && camera ? <video ref={cameraVideo} autoPlay muted playsInline
                    className="echo-call-tile-video" aria-label="Ваша камера" /> :
                    participant.local ? <button type="button" className="echo-call-avatar"
                      aria-label="Открыть свой профиль" title="Открыть свой профиль" onClick={onOpenProfile}>{avatarContent}</button> :
                      <ProfileButton id={participant.id} name={name} className="echo-call-avatar">{avatarContent}</ProfileButton>}
                  {tileMessages[participant.id] && <span className="echo-call-tile-message" aria-hidden="true">{tileMessages[participant.id]}</span>}
                  <span className="echo-call-tile-name truncate">{name}{participant.local && ' · Вы'}</span>
                </li>;
              })}
            </ul>}
          </div>
        </div>
        <div className="echo-call-dock shrink-0 border-t border-[#d5ccff33] p-3">
          {blocked && !deafened && <button type="button" className="echo-resume" onClick={() => void resume()}>
            Возобновить звук звонка
          </button>}
          {connectionStatus === 'disconnected' && <div className="text-center text-sm">
            <p role="status">{connectionDetail || 'Связь прервалась'}</p>
            <button type="button" className="echo-resume" disabled={joiningCall} onClick={onJoinCall}>
              {joiningCall ? 'Подключение…' : 'Вернуться в звонок без микрофона'}
            </button>
          </div>}
          <div className="echo-call-toolbar" aria-label="Управление звонком">
            <button type="button" className="echo-call-control" aria-pressed={mic} data-off={!mic}
              aria-label={mic ? 'Выключить микрофон' : 'Включить микрофон'}
              title={ptt ? 'Микрофоном управляет Push-to-Talk' : mic ? 'Выключить микрофон' : 'Включить микрофон'}
              disabled={connectionStatus !== 'connected' || ptt} onClick={() => void mediaAction(() => toggleDevice('microphone'))}>
              <CallIcon name="microphone" off={!mic} />
            </button>
            <button type="button" className="echo-call-control" aria-pressed={deafened} data-off={deafened}
              aria-label={deafened ? 'Включить звук звонка' : 'Выключить звук звонка'}
              title={deafened ? 'Включить звук звонка' : 'Выключить звук звонка'} onClick={toggleDeafen}>
              <CallIcon name="headphones" off={deafened} />
            </button>
            <button type="button" className="echo-call-control" aria-pressed={camera} data-off={!camera}
              aria-label={camera ? 'Выключить камеру' : 'Включить камеру'}
              title={camera ? 'Выключить камеру' : 'Включить камеру'}
              disabled={connectionStatus !== 'connected'} onClick={() => void mediaAction(() => toggleDevice('camera'))}>
              <CallIcon name="camera" off={!camera} />
            </button>
            {displayCaptureAvailable && <button type="button" className="echo-call-control" aria-pressed={isScreenSharing}
              aria-label={isScreenSharing ? 'Остановить показ' : 'Показать экран'}
              title={isScreenSharing ? 'Остановить показ' : 'Показать экран'}
              disabled={connectionStatus !== 'connected' || sharePending} onClick={() => void mediaAction(toggleShare)}>
              <CallIcon name="screen" />
            </button>}
            {connectionStatus==='connected' && serviceRef.current?.getRoom() && accountId &&
              <><Games room={getRoom()} names={profiles}/><SoundDesk key={accountId+callAttempt} room={getRoom()} id={accountId}/></>}
            <button type="button" className="echo-call-control" aria-label="Настройки звонка" title="Настройки звонка"
              onClick={() => {setSettingsOpen(true); settingsDialog.current?.showModal();}}><CallIcon name="settings" /></button>
            <button type="button" className="echo-call-control echo-call-end" aria-label="Выйти из звонка" title="Выйти из звонка"
              onClick={() => leaveDialog.current?.showModal()}><CallIcon name="leave" /></button>
          </div>
          {micHint && <aside aria-label="Подсказка о микрофоне"
            className="mx-auto mt-2 flex max-w-xl flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl bg-[#2F2A4D] px-3 py-2 text-sm text-[#E1D9FF]">
            <p>Выбери в профиле, включать ли микрофон при входе в звонок.</p>
            <button type="button" className="font-semibold underline underline-offset-2"
              onClick={() => {setMicHint(false); onOpenProfile();}}>Открыть настройки профиля</button>
            <button type="button" aria-label="Закрыть подсказку" onClick={() => setMicHint(false)}>×</button>
          </aside>}
          {mediaError && !settingsOpen && <p role="alert" className="mt-2 text-center text-sm text-red-300">{mediaError}</p>}
        </div>
      </div>}
      <dialog ref={settingsDialog} aria-labelledby="echo-call-settings-title" onClose={() => setSettingsOpen(false)}
        className="echo-glass-settings max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-auto p-5 text-white backdrop:bg-black/50">
        {settingsOpen && <div className="space-y-4">
          <header className="echo-settings-header">
            <h2 id="echo-call-settings-title" className="text-lg font-semibold">Настройки звонка</h2>
            <button type="button" onClick={() => settingsDialog.current?.close()}>Закрыть</button>
          </header>
          {deviceSelects}
          <button type="button" className="rounded-lg bg-[#312A51] px-3 py-2 text-sm" onClick={() => {
            settingsDialog.current?.close();
            setTestDevices(true);
          }}>Проверка устройств</button>
          <label className="block">Шумоподавление
            <select aria-label="Шумоподавление" className="block w-full rounded-lg bg-slate-800 p-2" value={noise}
              disabled={noisePending||connectionStatus!=='connected'}
              onChange={event=>{const mode=event.target.value as NoiseMode;void mediaAction(()=>changeNoise(mode))}}>
              <option value="off">Выключено</option>
              <option value="browser" disabled={!noiseSupported}>Стандартное</option>
              <option value="voice" disabled={!voiceAvailable()}>Голос · RNNoise</option>
            </select>
          </label>
          {displayCaptureAvailable && <Toggle label="Звук демонстрации" checked={isScreenSharing ? publishedAudio : shareAudio} disabled={sharePending}
              onChange={event => void mediaAction(() => toggleShareAudio(event.target.checked))} />}
          <Toggle label="Звуки входа и выхода участников" checked={callSounds} onChange={event => {
            const enabled = event.target.checked;
            setCallSounds(enabled);
            localStorage.setItem('echo.call-sounds', String(enabled));
            if (!enabled) notificationAudio.current?.pause();
          }} />
          <Toggle label="Push-to-Talk" checked={ptt} onChange={event => {
            setPtt(event.target.checked);
            localStorage.setItem('echo-ptt-enabled', String(event.target.checked));
          }} />
          {ptt && <label className="block text-sm">Клавиша <select className="rounded bg-[#283247] p-1" value={pttKey} onChange={event => {
            save('ptt',event.target.value);
          }}>{pttKeys.map(key => <option disabled={key.code===values.mic || key.code===values.settings} key={key.code} value={key.code}>{key.label}</option>)}</select></label>}
          {pttError && <p role="alert" className="text-sm text-red-300">{pttError}</p>}
          <Toggle label="Режим слабой сети" checked={lowBandwidth}
            onChange={event => changeBandwidth(event.target.checked)} />
          <CallDiagnostics room={serviceRef.current?.getRoom() ?? null} status={connectionStatus} reason={connectionDetail} />
          {mediaError && <p role="alert" className="text-sm text-red-300">{mediaError}</p>}
        </div>}
      </dialog>
      {testDevices && call && <DeviceTest cameraId={selectedDevices.videoinput} microphoneId={values.audioinput==='default'?undefined:values.audioinput}
        onClose={() => {
          setTestDevices(false);
          setSettingsOpen(true);
          settingsDialog.current?.showModal();
        }} />}
      <dialog ref={leaveDialog} aria-labelledby="echo-leave-title"
        className="echo-glass-settings w-[calc(100%-2rem)] max-w-sm p-5 text-white backdrop:bg-black/50">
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
