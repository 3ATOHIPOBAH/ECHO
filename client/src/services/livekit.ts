import {
  Room,
  DisconnectReason,
  LocalParticipant,
  RemoteParticipant,
  RemoteTrackPublication,
  Track,
} from 'livekit-client';

export interface LiveKitConfig {
  url: string;
  token: string;
  roomName: string;
  userName: string;
  microphoneId?: string;
  outputId?: string;
}

export interface LiveKitEvents {
  onParticipantJoined: (participant: RemoteParticipant, announce: boolean) => void;
  onParticipantLeft: (participant: RemoteParticipant) => void;
  onParticipantMicrophoneChanged: (participant: RemoteParticipant) => void;
  onTrackPublished: (track: Track, publication: RemoteTrackPublication, participant: RemoteParticipant) => void;
  onTrackUnpublished: (publication: RemoteTrackPublication, participant: RemoteParticipant) => void;
  onActiveSpeakersChanged: (speakers: readonly { identity: string }[]) => void;
  onConnectionStateChanged: (state: string) => void;
  onConnectionDetail: (detail: string) => void;
}

export function microphoneDefaults() {
  return {noiseSuppression: localStorage.getItem('echo.noiseSuppression') !== 'false'};
}

export class LiveKitService {
  private room: Room | null = null;
  private events: LiveKitEvents | null = null;
  private connected = false;

  async connect(config: LiveKitConfig, events: LiveKitEvents): Promise<void> {
    this.events = events;

    this.room = new Room({
      audioCaptureDefaults: {...microphoneDefaults(), deviceId: config.microphoneId},
      audioOutput: config.outputId ? {deviceId: config.outputId} : undefined,
      adaptiveStream: true,
      dynacast: true,
    });

    // Подписываемся на события комнаты
    this.room.on('participantConnected', (participant) => {
      this.events?.onParticipantJoined(participant, this.connected);
    });

    this.room.on('participantDisconnected', (participant) => {
      this.events?.onParticipantLeft(participant);
    });

    const reportMicrophone = (publication: { source: Track.Source }, participant: unknown) => {
      if (publication.source === Track.Source.Microphone && participant instanceof RemoteParticipant) {
        this.events?.onParticipantMicrophoneChanged(participant);
      }
    };
    this.room.on('trackMuted', reportMicrophone);
    this.room.on('trackUnmuted', reportMicrophone);
    this.room.on('trackPublished', reportMicrophone);
    this.room.on('trackUnpublished', reportMicrophone);

    this.room.on('trackSubscribed', (track, publication, participant) => {
      this.events?.onTrackPublished(track, publication, participant);
    });

    this.room.on('trackUnsubscribed', (_track, publication, participant) => {
      this.events?.onTrackUnpublished(publication, participant);
    });

    this.room.on('activeSpeakersChanged', (speakers) => {
      this.events?.onActiveSpeakersChanged(speakers);
    });

    this.room.on('connectionStateChanged', (state) => {
      this.connected = state === 'connected';
      this.events?.onConnectionStateChanged(state);
    });

    this.room.on('signalReconnecting', () => events.onConnectionDetail('Восстанавливаем связь с сервером…'));
    this.room.on('reconnecting', () => events.onConnectionDetail('Восстанавливаем передачу звука и видео…'));
    this.room.on('reconnected', () => events.onConnectionDetail('Связь восстановлена'));
    this.room.on('disconnected', (reason) => {
      if (reason === DisconnectReason.CLIENT_INITIATED) return;
      const details: Partial<Record<DisconnectReason, string>> = {
        [DisconnectReason.DUPLICATE_IDENTITY]: 'Этот аккаунт подключился к звонку в другом окне.',
        [DisconnectReason.SERVER_SHUTDOWN]: 'Сервер завершил работу.',
        [DisconnectReason.PARTICIPANT_REMOVED]: 'Вас отключили от звонка.',
      };
      events.onConnectionDetail(reason === undefined ? 'Соединение прервано' :
        details[reason] ?? `Соединение прервано (${DisconnectReason[reason] ?? reason})`);
    });

    // Подключаемся к комнате
    const room = this.room;
    await room.connect(config.url, config.token);
    if (this.room !== room) return;
    for (const participant of room.remoteParticipants.values()) events.onParticipantJoined(participant, false);


  }

  async disconnect(): Promise<void> {
    if (this.room) {
      await this.room.disconnect();
      this.room = null;
    }
    this.connected = false;
    this.events = null;
  }

  async toggleMicrophone(muted: boolean): Promise<void> {
    if (!this.room) return;
    await this.room.localParticipant.setMicrophoneEnabled(!muted);
  }

  async toggleCamera(muted: boolean): Promise<void> {
    if (!this.room) return;
    await this.room.localParticipant.setCameraEnabled(!muted);
  }

  async startScreenShare(): Promise<void> {
    if (!this.room) return;

    try {
      await this.room.localParticipant.setScreenShareEnabled(true);
    } catch (error) {
      console.error('Failed to start screen share:', error);
      throw error;
    }
  }

  async stopScreenShare(): Promise<void> {
    if (!this.room) return;

    await this.room.localParticipant.setScreenShareEnabled(false);
  }

  getRoom(): Room | null {
    return this.room;
  }

  getLocalParticipant(): LocalParticipant | null {
    return this.room?.localParticipant || null;
  }

  getRemoteParticipants(): RemoteParticipant[] {
    if (!this.room) return [];
    return Array.from(this.room.remoteParticipants.values());
  }

  getParticipantByIdentity(identity: string): RemoteParticipant | undefined {
    return this.room?.remoteParticipants.get(identity);
  }

  isConnected(): boolean {
    return this.connected;
  }

}

// 싱글тон экземпляр
export const liveKitService = new LiveKitService();
