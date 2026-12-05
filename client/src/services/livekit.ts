import {
  Room,
  LocalParticipant,
  RemoteParticipant,
  RemoteTrackPublication,
  LocalTrackPublication,
  Track,
  TrackSource,
  createLocalTracks,
  createScreenTrack,
} from 'livekit-client';

export interface LiveKitConfig {
  url: string;
  token: string;
  roomName: string;
  userName: string;
}

export interface LiveKitEvents {
  onParticipantJoined: (participant: RemoteParticipant) => void;
  onParticipantLeft: (participant: RemoteParticipant) => void;
  onTrackPublished: (track: Track, publication: RemoteTrackPublication, participant: RemoteParticipant) => void;
  onTrackUnpublished: (publication: RemoteTrackPublication, participant: RemoteParticipant) => void;
  onActiveSpeakersChanged: (speakers: RemoteParticipant[]) => void;
  onConnectionStateChanged: (state: string) => void;
}

export class LiveKitService {
  private room: Room | null = null;
  private config: LiveKitConfig | null = null;
  private events: LiveKitEvents | null = null;
  private isConnected = false;

  async connect(config: LiveKitConfig, events: LiveKitEvents): Promise<void> {
    this.config = config;
    this.events = events;

    this.room = new Room({
      adaptiveStream: true,
      dynacast: true,
      dynacastMaxSubscribers: 5,
    });

    // Подписываемся на события комнаты
    this.room.on('participantConnected', (participant) => {
      this.events?.onParticipantJoined(participant);
    });

    this.room.on('participantDisconnected', (participant) => {
      this.events?.onParticipantLeft(participant);
    });

    this.room.on('trackPublished', (track, publication, participant) => {
      this.events?.onTrackPublished(track, publication, participant);
    });

    this.room.on('trackUnpublished', (publication, participant) => {
      this.events?.onTrackUnpublished(publication, participant);
    });

    this.room.on('activeSpeakersChanged', (speakers) => {
      this.events?.onActiveSpeakersChanged(speakers);
    });

    this.room.on('connectionStateChanged', (state) => {
      this.isConnected = state === 'connected';
      this.events?.onConnectionStateChanged(state);
    });

    // Подключаемся к комнате
    await this.room.connect(config.url, config.token);

    // Публикуем локальный аудио и видео
    await this.publishLocalMedia();
  }

  private async publishLocalMedia(): Promise<void> {
    if (!this.room) return;

    try {
      // Создаём локальные треки аудио и видео
      const [audioTrack, videoTrack] = await createLocalTracks({
        audio: true,
        video: { resolution: { width: 1280, height: 720 } },
      });

      await this.room.localParticipant.publishTrack(audioTrack);
      await this.room.localParticipant.publishTrack(videoTrack);
    } catch (error) {
      console.error('Failed to publish local media:', error);
      // Если камера недоступна, публикуем только аудио
      try {
        const [audioTrack] = await createLocalTracks({ audio: true });
        await this.room!.localParticipant.publishTrack(audioTrack);
      } catch (audioError) {
        console.error('Failed to publish audio:', audioError);
      }
    }
  }

  async disconnect(): Promise<void> {
    if (this.room) {
      await this.room.disconnect();
      this.room = null;
    }
    this.isConnected = false;
    this.config = null;
    this.events = null;
  }

  async toggleMicrophone(muted: boolean): Promise<void> {
    if (!this.room) return;
    const track = this.room.localParticipant.getTrack(Track.Source.Microphone);
    if (track) {
      await track.setEnabled(!muted);
    }
  }

  async toggleCamera(muted: boolean): Promise<void> {
    if (!this.room) return;
    const track = this.room.localParticipant.getTrack(Track.Source.Camera);
    if (track) {
      await track.setEnabled(!muted);
    }
  }

  async startScreenShare(): Promise<void> {
    if (!this.room) return;

    try {
      const screenTrack = await createScreenTrack({
        video: true,
        audio: false,
        simulcast: true,
      });

      await this.room.localParticipant.publishTrack(screenTrack, {
        source: Track.Source.ScreenShare,
        name: 'screen-share',
      });
    } catch (error) {
      console.error('Failed to start screen share:', error);
      throw error;
    }
  }

  async stopScreenShare(): Promise<void> {
    if (!this.room) return;

    const screenTrack = this.room.localParticipant.getTracks().find(
      (t) => t.source === Track.Source.ScreenShare
    );

    if (screenTrack) {
      await this.room.localParticipant.unpublishTrack(screenTrack.track);
    }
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
    return this.room?.getParticipantByIdentity(identity);
  }

  isConnected(): boolean {
    return this.isConnected;
  }

  muteParticipant(identity: string, muted: boolean): void {
    const participant = this.getParticipantByIdentity(identity);
    if (participant) {
      participant.setMicrophoneEnabled(!muted);
    }
  }
}

// 싱글тон экземпляр
export const liveKitService = new LiveKitService();