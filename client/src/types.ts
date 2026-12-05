export interface User {
  id: string;
  email: string;
  username: string;
  is_active: boolean;
  created_at: string;
}

export interface Room {
  id: string;
  name: string;
  code: string;
  owner_id: string;
  max_participants: number;
  participant_count: number;
  is_active: boolean;
  created_at: string;
}

export interface Participant {
  id: string;
  user_id: string;
  username: string;
  role: 'owner' | 'moderator' | 'member';
  joined_at: string;
  is_muted: boolean;
  is_banned: boolean;
}

export interface CallState {
  room_id: string | null;
  is_connected: boolean;
  is_microphone_muted: boolean;
  is_camera_muted: boolean;
  is_screen_sharing: boolean;
  participant_count: number;
}

export interface ConnectionStatus {
  status: 'connected' | 'connecting' | 'disconnected' | 'poor';
}