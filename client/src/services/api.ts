export interface PublicProfile {
  id: string;
  username: string;
  avatar: string | null;
  nickname_color?: string | null;
  tag_text?: string | null;
  tag_color?: string | null;
  discovery_badge?: string | null;
  annual_badge?: string | null;
  annual_badge_color?: string | null;
}

export interface RoomInfo {
  id: string;
  name: string;
  code: string;
  participant_count: number;
  max_participants: number;
  is_permanent: boolean;
  is_public: boolean;
  owner_id: string;
}

export interface RoomMessage {
  id: number;
  user_id?: string;
  username: string;
  nickname_color?: string | null;
  tag_text?: string | null;
  tag_color?: string | null;
  discovery_badge?: string | null;
  annual_badge?: string | null;
  annual_badge_color?: string | null;
  body: string;
  created_at: string;
  attachment_name: string | null;
  attachment_size: number | null;
  ai_reply?: string | null;
  reply_to?: number | null;
  reply_username?: string | null;
  reply_color?: string | null;
  reply_body?: string | null;
  reply_attachment_name?: string | null;
}

export interface ChannelInvitation {
  id: string;
  name: string;
  inviter: string;
  inviter_color?: string | null;
}

export interface Friend {
  id: string;
  username: string;
  nickname_color?: string | null;
  tag_text?: string | null;
  tag_color?: string | null;
  discovery_badge?: string | null;
  annual_badge?: string | null;
  annual_badge_color?: string | null;
  status: 'friend' | 'incoming' | 'outgoing';
}

export interface RoomEntry {
  room: RoomInfo;
}

export interface RoomConnection extends RoomEntry {
  livekit: { url: string; token: string };
}

export const usesHostedServer = import.meta.env.MODE === 'pages';
const defaultApi = import.meta.env.VITE_API_URL?.trim().replace(/\/$/, '') || 'http://localhost:3000';
const serverKey = import.meta.env.MODE === 'public' ? 'echo.publicServer' : 'echo.server';
const signInTimeoutMs = 10_000;

export function serverAddress() {
  return usesHostedServer ? defaultApi : localStorage.getItem(serverKey) || defaultApi;
}

export function saveServerAddress(input: string) {
  const url = new URL(input.trim() || defaultApi);
  const localOrVpn = /^(127|26)\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(url.hostname) || url.hostname === 'localhost';
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && localOrVpn)) ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Укажите HTTPS-адрес сервера или HTTP-адрес из Radmin VPN');
  }
  localStorage.setItem(serverKey, url.origin);
  apiClient.clearToken();
}

export type NotificationMode = 'all' | 'mentions' | 'off';
export interface ChannelUnread {
  id: string; name: string; unread: number; mentions: number;
  notifications: number; notification_message_id: number | null;
}
export interface ChannelAccess {
  code_enabled: boolean;
  link: {token: string; expires_at: number; approval_required: boolean} | null;
  requests: {user_id: string; username: string}[];
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

class ApiClient {
  private token: string | null = null;

  isSignedIn() {
    return this.token !== null;
  }

  clearToken() {
    this.token = null;
  }

  setToken(token: string) {
    this.token = token;
  }

  private async request(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${serverAddress()}${endpoint}`, {
      ...options,
      headers: { ...headers, ...options.headers },
    });

    if (response.status === 401) this.clearToken();
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const message = errorData.code === 'InvalidCredentials'
        ? 'Проверьте почту и пароль. Если аккаунта на этом сервере ещё нет, сначала создайте его.'
        : errorData.error || `HTTP ${response.status}`;
      throw new ApiError(response.status, message);
    }

    return response;
  }

  async checkServer() {
    await this.request('/health', {signal: AbortSignal.timeout(signInTimeoutMs)});
  }

  async register(email: string, username: string, password: string) {
    const response = await this.request('/api/v1/auth/register', {
      method: 'POST',
      signal: AbortSignal.timeout(signInTimeoutMs),
      body: JSON.stringify({ email, username, password }),
    });
    return response.json();
  }

  async login(email: string, password: string) {
    const response = await this.request('/api/v1/auth/login', {
      method: 'POST',
      signal: AbortSignal.timeout(signInTimeoutMs),
      body: JSON.stringify({ email, password }),
    });
    const data = await response.json();
    this.setToken(data.access_token);
    return data;
  }

  async listFriends(): Promise<Friend[]> {
    return (await this.request('/api/v1/friends')).json();
  }

  async requestFriend(username: string) {
    await this.request('/api/v1/friends', {method: 'POST', body: JSON.stringify({ username })});
  }

  async respondToFriend(id: string, accept: boolean) {
    await this.request(`/api/v1/friends/${encodeURIComponent(id)}`, {method: accept ? 'POST' : 'DELETE'});
  }

  async accountProfile(): Promise<{ user: PublicProfile; email: string }> {
    return (await this.request('/api/v1/profile')).json();
  }

  async updateProfile(username: string, avatar: string | null, nicknameColor: string | null,
    tagText: string, tagColor: string): Promise<{ user: PublicProfile; email: string }> {
    return (await this.request('/api/v1/profile', {
      method: 'POST', body: JSON.stringify({ username, avatar, nickname_color: nicknameColor ?? '', tag_text: tagText, tag_color: tagColor }),
    })).json();
  }

  async roomProfiles(roomId: string): Promise<{ participants: PublicProfile[]; voice?: string[] | null }> {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}/profiles`)).json();
  }

  async channelAccess(id: string): Promise<ChannelAccess> {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/access`)).json();
  }

  async setCodeAccess(id: string, value: boolean) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/access`, {
      method: 'POST', body: JSON.stringify({code_enabled: value}),
    });
  }

  async createChannelLink(id: string, hours: number, approval: boolean) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/link`, {
      method: 'POST', body: JSON.stringify({hours, approval_required: approval}),
    });
  }

  async revokeChannelLink(id: string) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/link`, {method: 'DELETE'});
  }

  async respondChannelRequest(room: string, user: string, approved: boolean) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(room)}/requests/${encodeURIComponent(user)}`, {
      method: 'POST', body: JSON.stringify({approved}),
    });
  }

  async joinChannelLink(token: string): Promise<RoomEntry | {pending: true}> {
    return (await this.request(`/api/v1/channel-links/${encodeURIComponent(token)}/join`, {method: 'POST'})).json();
  }

  async channelNotifications(id: string): Promise<{mode: NotificationMode}> {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/notifications`)).json();
  }

  async setChannelNotifications(id: string, mode: NotificationMode) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/notifications`, {
      method: 'POST', body: JSON.stringify({mode}),
    });
  }

  async channelUnread(): Promise<ChannelUnread[]> {
    const token = this.token;
    const channels = await (await this.request('/api/v1/channel-unread')).json();
    return token === this.token ? channels : [];
  }

  async markChannelRead(id: string, messageId: number) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/read`, {
      method: 'POST', body: JSON.stringify({message_id: messageId}),
    });
  }

  async roomMessages(id: string, before?: number): Promise<RoomMessage[]> {
    const query = before === undefined ? '' : `?before=${before}`;
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/messages${query}`)).json();
  }

  async sendRoomMessage(id: string, body: string, attachment?: {name: string; base64: string}, replyTo?: number) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/messages`, {
      method: 'POST', body: JSON.stringify({body, attachment, reply_to: replyTo}),
    });
  }

  async roomAttachment(roomId: string, messageId: number) {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}/messages/${messageId}/file`)).blob();
  }

  async updateChannel(id: string, name: string, is_public: boolean): Promise<{name: string; is_public: boolean}> {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/settings`, {
      method: 'POST', body: JSON.stringify({name, is_public}),
    })).json();
  }

  async inviteToChannel(id: string, username: string) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/invitations`, {
      method: 'POST', body: JSON.stringify({username}),
    });
  }

  async channelInvitations(): Promise<ChannelInvitation[]> {
    return (await this.request('/api/v1/channel-invitations')).json();
  }

  async dismissInvitation(id: string) {
    await this.request(`/api/v1/channel-invitations/${encodeURIComponent(id)}`, {method: 'DELETE'});
  }

  async getProfile() {
    const response = await this.request('/api/v1/auth/me');
    return response.json();
  }

  async createRoom(name: string, maxParticipants: number = 20, isPublic: boolean = true, isPermanent = false) {
    const response = await this.request('/api/v1/rooms', {
      method: 'POST',
      body: JSON.stringify({ name, max_participants: maxParticipants, is_public: isPublic, is_permanent: isPermanent }),
    });
    return response.json();
  }

  async listRooms(): Promise<{rooms: RoomInfo[]}> {
    const response = await this.request('/api/v1/rooms');
    return response.json();
  }

  async getRoom(roomId: string): Promise<{room: RoomInfo}> {
    const response = await this.request(`/api/v1/rooms/${roomId}`);
    return response.json();
  }

  async joinRoom(roomId: string): Promise<RoomConnection> {
    const response = await this.request(`/api/v1/rooms/${roomId}/join`, {
      method: 'POST',
    });
    return response.json();
  }

  async enterRoom(roomId: string): Promise<RoomEntry> {
    const response = await this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}/join?chat_only=true`, {
      method: 'POST',
    });
    return response.json();
  }

  async enterRoomByCode(code: string): Promise<RoomEntry> {
    const response = await this.request(`/api/v1/rooms/by-code/${encodeURIComponent(code)}/join?chat_only=true`, {
      method: 'POST',
    });
    return response.json();
  }

  async leaveRoom(roomId: string) {
    const response = await this.request(`/api/v1/rooms/${roomId}/leave`, {
      method: 'POST',
    });
    return response.json();
  }

  async deleteRoom(roomId: string) {
    const response = await this.request(`/api/v1/rooms/${roomId}`, {
      method: 'DELETE',
    });
    return response.json();
  }

  async getParticipants(roomId: string) {
    const response = await this.request(`/api/v1/rooms/${roomId}/participants`);
    return response.json();
  }

  async kickParticipant(roomId: string, targetUserId: string) {
    const response = await this.request(`/api/v1/rooms/${roomId}/moderation/kick`, {
      method: 'POST',
      body: JSON.stringify({ target_user_id: targetUserId }),
    });
    return response.json();
  }

  async muteParticipant(roomId: string, targetUserId: string) {
    const response = await this.request(`/api/v1/rooms/${roomId}/moderation/mute`, {
      method: 'POST',
      body: JSON.stringify({ target_user_id: targetUserId }),
    });
    return response.json();
  }

  async banParticipant(roomId: string, targetUserId: string) {
    const response = await this.request(`/api/v1/rooms/${roomId}/moderation/ban`, {
      method: 'POST',
      body: JSON.stringify({ target_user_id: targetUserId }),
    });
    return response.json();
  }
}

export const apiClient = new ApiClient();