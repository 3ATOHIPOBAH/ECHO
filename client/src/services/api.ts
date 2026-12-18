export type Card = {
  custom_status?: string;
  name:string; avatar:string|null; color:string|null; frame:string; banner:string|null; bio:string;
  badges:string[]; achievements:string[]; collection:string[];
};
export interface PublicProfile {
  custom_status?: string;
  frame?:string;
  presence?: Presence | 'offline' | null;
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
  description?: string | null;
  avatar?: string | null;
  background?: string | null;
  code: string;
  participant_count: number;
  max_participants: number;
  is_permanent: boolean;
  is_public: boolean;
  owner_id: string;
}
export interface BirthdayStatus {
  has_birth_date: boolean;
  is_birthday: boolean;
  username: string;
}

export type Presence = 'online' | 'away' | 'invisible' | 'dnd';
export type Social = {online_count:number; custom_status:string; id:string; admin:boolean; presence:Presence; unread:[string,string,number][]};
export type Device = [string,string|null,string,number,boolean];
export type AdminData = {
  reports:[number,string,string,string,string|null,string,string][];
  events:[string,string,string,string,string|null][];users:[string,string,boolean][]; rooms:[string,string,boolean,boolean,boolean][]};
export interface RoomMessage {
  pinned:boolean; can_pin:boolean;
  poll?:string|null;
  votes:string;
  choice:number|null;
  edited?: boolean;
  deleted?: boolean;
  reactions?: string;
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
  custom_status?: string;
  presence?: Presence | 'offline';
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

export type SavedAccount = Pick<PublicProfile, 'id' | 'username' | 'avatar'>;
type SavedSession = SavedAccount & { refreshToken: string };

function savedSessionsKey(origin: string) {
  return `echo.savedAccounts:${origin}`;
}

function resumeKey(origin: string) {
  return `echo.resumeAccount:${origin}`;
}

function resumeAccount(origin: string) {
  try { return localStorage.getItem(resumeKey(origin)); }
  catch { return null; }
}

function setResumeAccount(origin: string, id: string | null) {
  try {
    if (id) localStorage.setItem(resumeKey(origin), id);
    else localStorage.removeItem(resumeKey(origin));
  } catch { /* The active session remains usable when storage is disabled. */ }
}

function readSavedSessions(origin: string): SavedSession[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedSessionsKey(origin)) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored.filter((entry): entry is SavedSession => entry && typeof entry.id === 'string' &&
      typeof entry.username === 'string' && typeof entry.refreshToken === 'string' &&
      (entry.avatar === null || typeof entry.avatar === 'string'));
  } catch {
    return [];
  }
}

function writeSavedSessions(origin: string, sessions: SavedSession[]) {
  const key = savedSessionsKey(origin);
  if (sessions.length) localStorage.setItem(key, JSON.stringify(sessions));
  else localStorage.removeItem(key);
}

function rememberSession(origin: string, user: PublicProfile, refreshToken: string) {
  const sessions = readSavedSessions(origin);
  const entry = { id: user.id, username: user.username, avatar: user.avatar, refreshToken };
  writeSavedSessions(origin, [entry, ...sessions.filter(session => session.id !== user.id)]);
}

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
  apiClient.clearToken();
  localStorage.setItem(serverKey, url.origin);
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
  private activeProfile: PublicProfile | null = null;
  private restoring: Promise<void> | null = null;

  isSignedIn() {
    return this.token !== null;
  }

  clearToken() {
    setResumeAccount(serverAddress(), null);
    this.token = null;
    this.activeProfile = null;
  }

  getActiveAccount() {
    return this.activeProfile?.id ?? null;
  }

  getActiveProfile() {
    return this.activeProfile;
  }

  savedAccounts(): SavedAccount[] {
    return readSavedSessions(serverAddress()).map(({id, username, avatar}) => ({id, username, avatar}));
  }

  async logoutSaved(id:string) {
    const origin=serverAddress();
    const session=readSavedSessions(origin).find(item=>item.id===id);
    if (!session) return;
    let token:string;
    try {
      const result=await this.request('/api/v1/auth/refresh',{
        method:'POST',body:JSON.stringify({refresh_token:session.refreshToken}),signal:AbortSignal.timeout(signInTimeoutMs)
      },null,origin);
      token=(await result.json()).access_token;
    } catch(error) {
      if(!(error instanceof ApiError && [400,401,403].includes(error.status))) throw error;
      this.forgetAccount(id);
      return;
    }
    await this.request('/api/v1/auth/logout',{method:'POST',signal:AbortSignal.timeout(signInTimeoutMs)},token,origin);
    this.forgetAccount(id);
  }

  forgetAccount(id: string) {
    const origin = serverAddress();
    writeSavedSessions(origin, readSavedSessions(origin).filter(session => session.id !== id));
    if (resumeAccount(origin) === id) setResumeAccount(origin, null);
  }

  hasSavedSignIn() {
    const origin = serverAddress();
    const id = resumeAccount(origin);
    return !this.isSignedIn() && !!id && readSavedSessions(origin).some(session => session.id === id);
  }

  restoreSignIn() {
    if (this.restoring) return this.restoring;
    const id = resumeAccount(serverAddress());
    if (!id || !this.hasSavedSignIn()) return Promise.resolve();
    this.restoring = this.switchAccount(id).finally(() => { this.restoring = null; });
    return this.restoring;
  }

  private async request(
    endpoint: string,
    options: RequestInit = {},
    token = this.token,
    origin = serverAddress()
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${origin}${endpoint}`, {
      ...options,
      headers: { ...headers, ...options.headers },
    });

    if (response.status === 401 && token && token === this.token && origin === serverAddress()) {
      this.token = null;
      this.activeProfile = null;
      window.dispatchEvent(new Event('echo-session-ended'));
    }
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

  async emailStatus(): Promise<{email:string; verified:boolean; enabled:boolean}> {
    return (await this.request('/api/v1/auth/email')).json();
  }

  async emailAction(action: 'email' | 'reset-code' | 'reset-password', data: Record<string,string>) {
    const options = {method:'POST', body:JSON.stringify(data), signal:AbortSignal.timeout(12000)};
    await this.request('/api/v1/auth/' + action, options, action === 'email' ? this.token : null);
  }

  async register(email: string, username: string, password: string, birth_date: string) {
    const response = await this.request('/api/v1/auth/register', {
      method: 'POST',
      signal: AbortSignal.timeout(signInTimeoutMs),
      body: JSON.stringify({ email, username, password, birth_date }),
    });
    return response.json();
  }

  async birthdayStatus(): Promise<BirthdayStatus> {
    return (await this.request('/api/v1/profile/birth-date', {signal: AbortSignal.timeout(signInTimeoutMs)})).json();
  }

  async setBirthDate(birth_date: string): Promise<BirthdayStatus> {
    return (await this.request('/api/v1/profile/birth-date', {
      method: 'POST', signal: AbortSignal.timeout(signInTimeoutMs), body: JSON.stringify({birth_date}),
    })).json();
  }

  async login(email: string, password: string, remember = false) {
    const origin = serverAddress();
    let device_id: string | undefined;
    try {
      device_id = localStorage.getItem('echo.device') || crypto.randomUUID();
      localStorage.setItem('echo.device', device_id);
    } catch { /* Older clients fall back to the browser signature. */ }
    const response = await this.request('/api/v1/auth/login', {
      method: 'POST',
      signal: AbortSignal.timeout(signInTimeoutMs),
      body: JSON.stringify({ email, password, device_id }),
    }, null, origin);
    const {access_token, refresh_token} = await response.json();
    const {user} = await this.accountProfile(access_token, origin);
    if (origin !== serverAddress()) throw new Error('Адрес сервера изменился. Войдите ещё раз.');
    if (remember) rememberSession(origin, user, refresh_token);
    this.token = access_token;
    this.activeProfile = user;
    setResumeAccount(origin, remember ? user.id : null);
  }

  async switchAccount(id: string) {
    const origin = serverAddress();
    const session = readSavedSessions(origin).find(account => account.id === id);
    if (!session) throw new Error('Аккаунт больше не сохранён на этом устройстве.');

    let token: string;
    try {
      const response = await this.request('/api/v1/auth/refresh', {
        method: 'POST',
        signal: AbortSignal.timeout(signInTimeoutMs),
        body: JSON.stringify({refresh_token: session.refreshToken}),
      }, null, origin);
      ({access_token: token} = await response.json());
    } catch (reason) {
      if (reason instanceof ApiError && [400, 401, 403].includes(reason.status)) {
        if (resumeAccount(origin) === id) setResumeAccount(origin, null);
        throw new Error(`Сеанс «${session.username}» истёк. Войдите с паролем и снова сохраните аккаунт.`);
      }
      throw reason;
    }
    const {user} = await this.accountProfile(token, origin);
    if (user.id !== id) throw new Error('Не удалось подтвердить сохранённый аккаунт.');
    if (origin !== serverAddress()) throw new Error('Адрес сервера изменился. Выберите аккаунт ещё раз.');
    rememberSession(origin, user, session.refreshToken);
    this.token = token;
    this.activeProfile = user;
    setResumeAccount(origin, id);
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

  async accountProfile(token = this.token, origin = serverAddress()): Promise<{ user: PublicProfile; email: string; discoveries?: number }> {
    return (await this.request('/api/v1/profile', {signal: AbortSignal.timeout(signInTimeoutMs)}, token, origin)).json();
  }

  async updateProfile(username: string, avatar: string | null, nicknameColor: string | null,
    tagText: string, tagColor: string): Promise<{ user: PublicProfile; email: string; discoveries?: number }> {
    const origin = serverAddress();
    const result = await (await this.request('/api/v1/profile', {
      method: 'POST', body: JSON.stringify({ username, avatar, nickname_color: nicknameColor ?? '', tag_text: tagText, tag_color: tagColor }),
    }, this.token, origin)).json();
    const sessions = readSavedSessions(origin);
    if (this.activeProfile?.id === result.user.id && origin === serverAddress()) this.activeProfile = result.user;
    const saved = sessions.find(session => session.id === result.user.id);
    if (saved) {
      try { rememberSession(origin, result.user, saved.refreshToken); }
      catch { /* The server profile is saved even if local storage is full. */ }
    }
    return result;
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

  async social(presence?: Presence, custom_status?:string): Promise<Social> {
    return (await this.request('/api/v1/social',{method:'POST',body:JSON.stringify({presence,custom_status})})).json();
  }

  async administration(): Promise<AdminData> {
    return (await this.request('/api/v1/admin')).json();
  }

  async security() {
    const [devices,blocks] = await Promise.all([this.request('/api/v1/sessions'),this.request('/api/v1/blocks')]);
    return {devices:(await devices.json()).sessions as Device[], blocks:await blocks.json() as [string,string][]};
  }

  async revoke(id:string) {
    await this.request('/api/v1/sessions/'+encodeURIComponent(id),{method:'DELETE'});
  }

  async block(id:string, enabled:boolean) {
    await this.request('/api/v1/blocks/'+encodeURIComponent(id),{method:enabled?'POST':'DELETE'});
    window.dispatchEvent(new Event('echo-blocks'));
  }

  async report(target:string,reason:string,room?:string,message?:number) {
    await this.request('/api/v1/reports',{method:'POST',body:JSON.stringify({target,reason,room,message})});
  }

  async erase(password:string) {
    await this.request('/api/v1/account/delete',{method:'POST',body:JSON.stringify({password})});
  }

  async manage(action:string, value:string,note?:string) {
    await this.request('/api/v1/admin',{method:'POST',body:JSON.stringify({action,value,note})});
  }

  async pulse(id:string, typing:boolean, seen?:number): Promise<string[]> {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/pulse`,
      {method:'POST',body:JSON.stringify({typing,seen})})).json();
  }

  async changeMessage(id:string, message:number, action:string, value='') {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/messages/${message}/change`,
      {method:'POST',body:JSON.stringify({action,value})});
  }

  async card(id:string):Promise<Card>{
    return (await this.request('/api/v1/cards/'+encodeURIComponent(id))).json();
  }
  async customize({bio,banner,frame}:Card){
    await this.request('/api/v1/card',{method:'POST',body:JSON.stringify({bio,banner,frame})});
  }
  async poll(id:string,body:string,poll:string[]){
    await this.request('/api/v1/rooms/'+encodeURIComponent(id)+'/messages',{
      method:'POST',body:JSON.stringify({body,poll})
    });
  }
  async roomMessages(id: string, before?: number, pinned=false): Promise<RoomMessage[]> {
    const query = pinned ? '?pinned=true' : before === undefined ? '' : `?before=${before}`;
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/messages${query}`)).json();
  }

  async sendRoomMessage(id: string, body: string, attachment?: {name: string; base64: string}, replyTo?: number) {
    await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/messages`, {
      method: 'POST', body: JSON.stringify({body, attachment, reply_to: replyTo}),
    });
  }

  async roomAttachment(roomId: string, messageId: number, signal?: AbortSignal) {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(roomId)}/messages/${messageId}/file`, {signal})).blob();
  }

  async channelWallpaper(id: string, signal: AbortSignal) {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/background`, {signal})).blob();
  }

  async updateChannel(id: string, settings: { name: string; is_public: boolean; description: string; avatar: string; background: string }):
    Promise<Pick<RoomInfo, 'name' | 'is_public' | 'description' | 'avatar' | 'background'>> {
    return (await this.request(`/api/v1/rooms/${encodeURIComponent(id)}/settings`, {
      method: 'POST', body: JSON.stringify(settings),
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
