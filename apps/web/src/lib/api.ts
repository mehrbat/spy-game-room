import type {
  ActionRoomResponse,
  CreateRoomRequest,
  CreateRoomResponse,
  CheckPlayerResponse,
  JoinRoomRequest,
  JoinRoomResponse,
  PlayerMeResponse,
  RoomStateResponse,
  UpdateSettingsRequest,
  WebsocketTokenResponse,
} from '@spy-game-room/shared';

type Credentials = { playerId: string; playerToken: string };
type JsonRequestInit = Omit<RequestInit, 'body'> & { body?: unknown };

export class ApiClient {
  public constructor(
    private readonly baseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api',
  ) {}

  public createRoom(request: CreateRoomRequest): Promise<CreateRoomResponse> {
    return this.request('/rooms', { method: 'POST', body: request });
  }

  public getPublicRoom(roomId: string): Promise<RoomStateResponse> {
    return this.request(`/rooms/${roomId}/public`);
  }

  public joinRoom(
    roomId: string,
    request: JoinRoomRequest,
  ): Promise<JoinRoomResponse> {
    return this.request(`/rooms/${roomId}/players`, {
      method: 'POST',
      body: request,
    });
  }

  public getState(
    roomId: string,
    credentials: Credentials,
  ): Promise<RoomStateResponse> {
    return this.authorisedRequest(`/rooms/${roomId}/state`, credentials);
  }

  public getMe(
    roomId: string,
    credentials: Credentials,
  ): Promise<PlayerMeResponse> {
    return this.authorisedRequest(`/rooms/${roomId}/me`, credentials);
  }

  public updateSettings(
    roomId: string,
    organiserToken: string,
    request: UpdateSettingsRequest,
  ): Promise<ActionRoomResponse> {
    return this.request(`/rooms/${roomId}/settings`, {
      method: 'PATCH',
      body: request,
      headers: { Authorization: 'Bearer ' + organiserToken },
    });
  }

  public startGame(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    return this.request(`/rooms/${roomId}/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + organiserToken },
    });
  }

  public checkPlayer(
    roomId: string,
    organiserToken: string,
    playerId: string,
  ): Promise<CheckPlayerResponse> {
    return this.request(`/rooms/${roomId}/players/${playerId}/check`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + organiserToken },
    });
  }

  public endGame(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    return this.request(`/rooms/${roomId}/end`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + organiserToken },
    });
  }

  public restartGame(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    return this.request(`/rooms/${roomId}/restart`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + organiserToken },
    });
  }

  public closeRoom(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    return this.request(`/rooms/${roomId}/close`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + organiserToken },
    });
  }

  public leaveRoom(
    roomId: string,
    credentials: Credentials,
  ): Promise<ActionRoomResponse> {
    return this.authorisedRequest(`/rooms/${roomId}/leave`, credentials, {
      method: 'POST',
    });
  }

  public createWebSocketToken(
    roomId: string,
    credentials: Credentials,
  ): Promise<WebsocketTokenResponse> {
    return this.authorisedRequest(
      `/rooms/${roomId}/websocket-token`,
      credentials,
      { method: 'POST' },
    );
  }

  private authorisedRequest<T>(
    path: string,
    credentials: Credentials,
    init: JsonRequestInit = {},
  ): Promise<T> {
    return this.request(path, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: 'Bearer ' + credentials.playerToken,
        'X-Player-Id': credentials.playerId,
      },
    });
  }

  private async request<T>(
    path: string,
    init: JsonRequestInit = {},
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });

    const payload = (await response.json()) as T & {
      error?: { message: string };
    };
    if (!response.ok) {
      throw new Error(payload.error?.message ?? 'Request failed');
    }

    return payload;
  }
}

export type { Credentials };
