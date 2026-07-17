import type {
  ActionRoomResponse,
  CheckedPlayerResult,
  CheckPlayerResponse,
  CreateRoomRequest,
  CreateRoomResponse,
  JoinRoomRequest,
  JoinRoomResponse,
  PlayerMeResponse,
  PublicPlayer,
  RoomStateResponse,
  RoomSummary,
  ServerEvent,
  UpdateSettingsRequest,
  WebsocketTokenResponse,
} from '@spy-game-room/shared';
import {
  checkedStatusSchema,
  EVENT_VERSION,
  gameSettingsSchema,
} from '@spy-game-room/shared';
import { AppError, assert } from '../errors.js';
import type { AppConfig } from '../config.js';
import {
  createWebSocketToken,
  hashToken,
  verifyToken,
  verifyWebSocketToken,
} from '../auth/tokens.js';
import {
  buildAssignments,
  isGameComplete,
  normalizeDisplayName,
  pickSecretWord,
  selectSpyIds,
  validateGameCanStart,
} from '../domain/game.js';
import type {
  RoomRepository,
  AssignmentRecord,
  CheckedResultRecord,
  PlayerRecord,
  RoomData,
  RoomRecord,
  RoundRecord,
} from '../repositories/types.js';
import {
  createCapabilityToken,
  createEventId,
  createPlayerId,
  createRoomId,
  createRoundId,
} from '../utils/ids.js';
import { addHours, addSeconds, minIso, nowIso } from '../utils/time.js';
import type { RoomBroadcaster } from './broadcaster.js';

export class SpyGameService {
  public constructor(
    private readonly repository: RoomRepository,
    private readonly broadcaster: RoomBroadcaster,
    private readonly config: AppConfig,
  ) {}

  public async createRoom(
    request: CreateRoomRequest,
  ): Promise<CreateRoomResponse> {
    const settings = gameSettingsSchema.parse({
      ...request.settings,
      roomName: request.settings.roomName?.trim() || undefined,
    });
    const now = nowIso();
    const roomId = createRoomId();
    const playerId = createPlayerId();
    const organiserToken = createCapabilityToken();
    const playerToken = createCapabilityToken();
    const room: RoomRecord = {
      roomId,
      roomName: settings.roomName,
      organiserPlayerId: playerId,
      organiserTokenHash: hashToken(organiserToken),
      status: 'LOBBY',
      settings,
      roomVersion: 0,
      createdAt: now,
      updatedAt: now,
      expiresAt: this.nextExpiry(now, now),
    };
    const organiser: PlayerRecord = {
      roomId,
      playerId,
      displayName: request.displayName.trim(),
      normalisedDisplayName: normalizeDisplayName(request.displayName),
      playerTokenHash: hashToken(playerToken),
      isOrganiser: true,
      joinStatus: 'ACTIVE',
      joinedAt: now,
      updatedAt: now,
    };
    await this.repository.createRoom(room, organiser);
    return {
      room: this.toRoomSummary({ room, players: [organiser], assignments: [] }),
      organiserToken,
      playerId,
      playerToken,
    };
  }

  public async getPublicRoom(roomId: string): Promise<RoomStateResponse> {
    const data = await this.requireRoom(roomId);
    return { room: this.toRoomSummary(data) };
  }

  public async joinRoom(
    roomId: string,
    request: JoinRoomRequest,
  ): Promise<JoinRoomResponse> {
    const data = await this.requireRoom(roomId);
    this.assertActiveRoom(data.room);
    assert(
      data.room.status === 'LOBBY',
      new AppError(
        409,
        'ROOM_NOT_JOINABLE',
        'Players can only join while the room is in the lobby.',
      ),
    );

    const activePlayers = data.players.filter(
      (player) => player.joinStatus === 'ACTIVE',
    );
    if (activePlayers.length >= data.room.settings.maxPlayers) {
      throw new AppError(409, 'ROOM_FULL', 'The room is already full.');
    }

    const normalised = normalizeDisplayName(request.displayName);
    if (
      activePlayers.some(
        (player) => player.normalisedDisplayName === normalised,
      )
    ) {
      throw new AppError(
        409,
        'PLAYER_NAME_TAKEN',
        'That display name is already in use in this room.',
      );
    }

    const now = nowIso();
    const playerId = createPlayerId();
    const playerToken = createCapabilityToken();
    const player: PlayerRecord = {
      roomId,
      playerId,
      displayName: request.displayName.trim(),
      normalisedDisplayName: normalised,
      playerTokenHash: hashToken(playerToken),
      isOrganiser: false,
      joinStatus: 'ACTIVE',
      joinedAt: now,
      updatedAt: now,
    };

    await this.repository.addPlayer(roomId, player);
    const updatedRoom = {
      ...data.room,
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    await this.repository.updateRoom(updatedRoom);
    const summary = this.toRoomSummary({
      ...data,
      room: updatedRoom,
      players: [...data.players, player],
    });
    await this.broadcast(
      updatedRoom.roomId,
      updatedRoom.roomVersion,
      'PLAYER_JOINED',
      { playerId, displayName: player.displayName },
    );
    return { room: summary, playerId, playerToken };
  }

  public async getState(
    roomId: string,
    playerId: string,
    playerToken: string,
  ): Promise<RoomStateResponse> {
    const data = await this.requireRoom(roomId);
    this.assertPlayerAuthorised(data, playerId, playerToken);
    return { room: this.toRoomSummary(data) };
  }

  public async getMe(
    roomId: string,
    playerId: string,
    playerToken: string,
  ): Promise<PlayerMeResponse> {
    const data = await this.requireRoom(roomId);
    const player = this.assertPlayerAuthorised(data, playerId, playerToken);
    const assignment = data.room.currentRoundId
      ? data.assignments.find(
          (item) =>
            item.playerId === playerId &&
            item.roundId === data.room.currentRoundId,
        )
      : undefined;

    return {
      me: {
        roomId,
        playerId,
        displayName: player.displayName,
        isOrganiser: player.isOrganiser,
        assignment: assignment
          ? {
              roundId: assignment.roundId,
              role: assignment.role,
              secretWord: assignment.secretWord,
              assignmentReady: true,
            }
          : undefined,
        currentRoomVersion: data.room.roomVersion,
        roomStatus: data.room.status,
      },
    };
  }

  public async updateSettings(
    roomId: string,
    organiserToken: string,
    request: UpdateSettingsRequest,
  ): Promise<ActionRoomResponse> {
    const data = await this.requireRoom(roomId);
    this.assertOrganiserAuthorised(data.room, organiserToken);
    assert(
      data.room.status === 'LOBBY',
      new AppError(
        409,
        'ROOM_NOT_JOINABLE',
        'Settings can only be changed in the lobby.',
      ),
    );
    const merged = gameSettingsSchema.parse({
      ...data.room.settings,
      ...request,
      roomName: request.roomName?.trim() || data.room.settings.roomName,
    });
    const now = nowIso();
    const room: RoomRecord = {
      ...data.room,
      roomName: merged.roomName,
      settings: merged,
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    await this.repository.updateRoom(room);
    await this.broadcast(room.roomId, room.roomVersion, 'ROOM_UPDATED', {
      status: room.status,
    });
    return { room: this.toRoomSummary({ ...data, room }) };
  }

  public async startGame(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    const data = await this.requireRoom(roomId);
    this.assertOrganiserAuthorised(data.room, organiserToken);
    this.assertActiveRoom(data.room);
    assert(
      data.room.status === 'LOBBY',
      new AppError(
        409,
        'GAME_ALREADY_STARTED',
        'The game has already started.',
      ),
    );

    const activePlayers = data.players.filter(
      (player) => player.joinStatus === 'ACTIVE',
    );
    validateGameCanStart(activePlayers.length, data.room.settings);
    const playerIds = activePlayers.map((player) => player.playerId);
    const secretWord = pickSecretWord(data.room.settings);
    const spyIds = selectSpyIds(playerIds, data.room.settings.spyCount);
    const roundId = createRoundId();
    const now = nowIso();
    const room: RoomRecord = {
      ...data.room,
      status: 'IN_PROGRESS',
      currentRoundId: roundId,
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    const round: RoundRecord = {
      roomId,
      roundId,
      secretWord,
      spyPlayerIds: spyIds,
      checkedResults: [],
      startedAt: now,
    };
    const assignments: AssignmentRecord[] = buildAssignments(
      playerIds,
      spyIds,
      secretWord,
    ).map((assignment) => ({
      roomId,
      roundId,
      playerId: assignment.playerId,
      role: assignment.role,
      secretWord: assignment.secretWord,
    }));
    await this.repository.saveRound(room, round, assignments);
    await this.broadcast(room.roomId, room.roomVersion, 'GAME_STARTED', {
      roundId,
    });
    await this.broadcast(room.roomId, room.roomVersion, 'ASSIGNMENT_READY', {
      roundId,
    });
    return {
      room: this.toRoomSummary({
        room,
        players: data.players,
        round,
        assignments,
      }),
    };
  }

  public async checkPlayer(
    roomId: string,
    organiserToken: string,
    playerId: string,
  ): Promise<CheckPlayerResponse> {
    const data = await this.requireRoom(roomId);
    this.assertOrganiserAuthorised(data.room, organiserToken);
    this.assertActiveRoom(data.room);
    assert(
      data.round,
      new AppError(409, 'GAME_NOT_STARTED', 'The game is not in progress.'),
    );
    const player = data.players.find((entry) => entry.playerId === playerId);
    assert(
      player,
      new AppError(
        404,
        'PLAYER_NOT_FOUND',
        'The selected player was not found in this room.',
      ),
    );

    const existing = data.round.checkedResults.find(
      (entry) => entry.playerId === playerId,
    );
    if (existing) {
      const result = this.toCheckedPlayerResult(existing, player.displayName);
      return { room: this.toRoomSummary(data), result };
    }
    assert(
      data.room.status === 'IN_PROGRESS',
      new AppError(409, 'GAME_NOT_STARTED', 'The game is not in progress.'),
    );

    const isSpy = data.round.spyPlayerIds.includes(playerId);
    const checkedResult: CheckedResultRecord = {
      playerId,
      isSpy,
      checkedAt: nowIso(),
    };
    const checkedResults = [...data.round.checkedResults, checkedResult];
    const completed = isGameComplete(
      data.round.spyPlayerIds,
      checkedResults.map((entry) =>
        this.toCheckedPlayerResult(
          entry,
          data.players.find((item) => item.playerId === entry.playerId)
            ?.displayName ?? 'Unknown',
        ),
      ),
    );
    const room: RoomRecord = {
      ...data.room,
      status: completed ? 'COMPLETED' : data.room.status,
      roomVersion: data.room.roomVersion + 1,
      updatedAt: checkedResult.checkedAt,
      expiresAt: this.nextExpiry(data.room.createdAt, checkedResult.checkedAt),
    };
    const round: RoundRecord = {
      ...data.round,
      checkedResults,
      completedAt: completed ? checkedResult.checkedAt : data.round.completedAt,
    };
    await this.repository.updateRound(room, round);
    const result = this.toCheckedPlayerResult(
      checkedResult,
      player.displayName,
    );
    await this.broadcast(room.roomId, room.roomVersion, 'PLAYER_CHECKED', {
      playerId: result.playerId,
      displayName: result.displayName,
      isSpy: result.isSpy,
    });
    if (completed) {
      await this.broadcast(room.roomId, room.roomVersion, 'GAME_COMPLETED', {
        roundId: round.roundId,
      });
    }
    return {
      room: this.toRoomSummary({
        room,
        players: data.players,
        round,
        assignments: data.assignments,
      }),
      result,
    };
  }

  public async endGame(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    const data = await this.requireRoom(roomId);
    this.assertOrganiserAuthorised(data.room, organiserToken);
    const now = nowIso();
    const room: RoomRecord = {
      ...data.room,
      status: 'COMPLETED',
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    if (data.round) {
      await this.repository.updateRound(
        { ...room },
        { ...data.round, completedAt: data.round.completedAt ?? now },
      );
    } else {
      await this.repository.updateRoom(room);
    }
    await this.broadcast(room.roomId, room.roomVersion, 'GAME_ENDED', {
      roomId,
    });
    return {
      room: this.toRoomSummary({
        ...data,
        room,
        round: data.round
          ? { ...data.round, completedAt: data.round.completedAt ?? now }
          : undefined,
      }),
    };
  }

  public async restartGame(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    const data = await this.requireRoom(roomId);
    this.assertOrganiserAuthorised(data.room, organiserToken);
    const activePlayers = data.players.filter(
      (player) => player.joinStatus === 'ACTIVE',
    );
    validateGameCanStart(activePlayers.length, data.room.settings);
    const now = nowIso();
    const roundId = createRoundId();
    const secretWord = pickSecretWord(data.room.settings);
    const playerIds = activePlayers.map((player) => player.playerId);
    const spyIds = selectSpyIds(playerIds, data.room.settings.spyCount);
    const room: RoomRecord = {
      ...data.room,
      status: 'IN_PROGRESS',
      currentRoundId: roundId,
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    const round: RoundRecord = {
      roomId,
      roundId,
      secretWord,
      spyPlayerIds: spyIds,
      checkedResults: [],
      startedAt: now,
    };
    const assignments: AssignmentRecord[] = buildAssignments(
      playerIds,
      spyIds,
      secretWord,
    ).map((assignment) => ({
      roomId,
      roundId,
      playerId: assignment.playerId,
      role: assignment.role,
      secretWord: assignment.secretWord,
    }));
    await this.repository.saveRound(room, round, assignments);
    await this.broadcast(room.roomId, room.roomVersion, 'GAME_RESTARTED', {
      roundId,
    });
    await this.broadcast(room.roomId, room.roomVersion, 'ASSIGNMENT_READY', {
      roundId,
    });
    return {
      room: this.toRoomSummary({
        room,
        players: data.players,
        round,
        assignments,
      }),
    };
  }

  public async closeRoom(
    roomId: string,
    organiserToken: string,
  ): Promise<ActionRoomResponse> {
    const data = await this.requireRoom(roomId);
    this.assertOrganiserAuthorised(data.room, organiserToken);
    const now = nowIso();
    const room: RoomRecord = {
      ...data.room,
      status: 'CLOSED',
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    await this.repository.updateRoom(room);
    await this.broadcast(room.roomId, room.roomVersion, 'ROOM_CLOSED', {
      roomId,
    });
    return { room: this.toRoomSummary({ ...data, room }) };
  }

  public async leaveRoom(
    roomId: string,
    playerId: string,
    playerToken: string,
  ): Promise<ActionRoomResponse> {
    const data = await this.requireRoom(roomId);
    const player = this.assertPlayerAuthorised(data, playerId, playerToken);
    const now = nowIso();
    const updatedPlayer: PlayerRecord = {
      ...player,
      joinStatus: 'LEFT',
      updatedAt: now,
    };
    const updatedRoom: RoomRecord = {
      ...data.room,
      roomVersion: data.room.roomVersion + 1,
      updatedAt: now,
      expiresAt: this.nextExpiry(data.room.createdAt, now),
    };
    await this.repository.updatePlayer(updatedPlayer);
    await this.repository.updateRoom(updatedRoom);
    const players = data.players.map((entry) =>
      entry.playerId === playerId ? updatedPlayer : entry,
    );
    await this.broadcast(
      updatedRoom.roomId,
      updatedRoom.roomVersion,
      'PLAYER_LEFT',
      { playerId },
    );
    return {
      room: this.toRoomSummary({ ...data, room: updatedRoom, players }),
    };
  }

  public async issueWebSocketToken(
    roomId: string,
    playerId: string,
    playerToken: string,
  ): Promise<WebsocketTokenResponse> {
    const data = await this.requireRoom(roomId);
    this.assertPlayerAuthorised(data, playerId, playerToken);
    const issuedAt = nowIso();
    const expiresAt = addSeconds(
      issuedAt,
      this.config.websocketTokenTtlSeconds,
    );
    return {
      token: createWebSocketToken(
        { roomId, playerId, expiresAt },
        this.config.websocketTokenSecret,
      ),
      expiresAt,
    };
  }

  public async connectSocket(
    connectionId: string,
    token: string,
  ): Promise<{ roomId: string; playerId: string }> {
    const payload = verifyWebSocketToken(
      token,
      this.config.websocketTokenSecret,
    );
    const data = await this.requireRoom(payload.roomId);
    this.assertPlayerActive(data, payload.playerId);
    await this.repository.saveConnection({
      connectionId,
      roomId: payload.roomId,
      playerId: payload.playerId,
      connectedAt: nowIso(),
      expiresAt: data.room.expiresAt,
    });
    await this.broadcast(
      data.room.roomId,
      data.room.roomVersion,
      'PLAYER_CONNECTION_CHANGED',
      { playerId: payload.playerId, connected: true },
    );
    return { roomId: payload.roomId, playerId: payload.playerId };
  }

  public async disconnectSocket(connectionId: string): Promise<void> {
    const connection = await this.repository.findConnection(connectionId);
    await this.repository.removeConnection(connectionId);
    if (connection) {
      const data = await this.repository.getRoomData(connection.roomId);
      if (data) {
        await this.broadcast(
          connection.roomId,
          data.room.roomVersion,
          'PLAYER_CONNECTION_CHANGED',
          { playerId: connection.playerId, connected: false },
        );
      }
    }
  }

  private assertPlayerActive(data: RoomData, playerId: string): PlayerRecord {
    const player = data.players.find((entry) => entry.playerId === playerId);
    assert(
      player,
      new AppError(404, 'PLAYER_NOT_FOUND', 'The player could not be found.'),
    );
    assert(
      player.joinStatus === 'ACTIVE',
      new AppError(
        403,
        'FORBIDDEN',
        'The player is no longer active in this room.',
      ),
    );
    return player;
  }

  private assertPlayerAuthorised(
    data: RoomData,
    playerId: string,
    playerToken: string,
  ): PlayerRecord {
    this.assertActiveRoom(data.room);
    const player = this.assertPlayerActive(data, playerId);
    assert(
      verifyToken(playerToken, player.playerTokenHash),
      new AppError(401, 'UNAUTHENTICATED', 'The player token is invalid.'),
    );
    return player;
  }

  private assertOrganiserAuthorised(
    room: RoomRecord,
    organiserToken: string,
  ): void {
    this.assertActiveRoom(room);
    assert(
      verifyToken(organiserToken, room.organiserTokenHash),
      new AppError(403, 'FORBIDDEN', 'Organiser authorisation failed.'),
    );
  }

  private async requireRoom(roomId: string): Promise<RoomData> {
    const data = await this.repository.getRoomData(roomId);
    assert(
      data,
      new AppError(404, 'ROOM_NOT_FOUND', 'The room could not be found.'),
    );
    if (Date.parse(data.room.expiresAt) <= Date.now()) {
      throw new AppError(410, 'ROOM_EXPIRED', 'The room has expired.');
    }
    return data;
  }

  private assertActiveRoom(room: RoomRecord): void {
    if (room.status === 'CLOSED') {
      throw new AppError(410, 'ROOM_CLOSED', 'The room has been closed.');
    }
  }

  private toRoomSummary(data: RoomData): RoomSummary {
    const checkedResults = data.round?.checkedResults ?? [];
    const checkedLookup = new Map(
      checkedResults.map((entry) => [entry.playerId, entry]),
    );
    const players: PublicPlayer[] = data.players.map((player) => ({
      playerId: player.playerId,
      displayName: player.displayName,
      isOrganiser: player.isOrganiser,
      joinStatus: player.joinStatus,
      checkedStatus: checkedLookup.has(player.playerId)
        ? checkedLookup.get(player.playerId)?.isSpy
          ? 'CHECKED_SPY'
          : 'CHECKED_NON_SPY'
        : checkedStatusSchema.enum.UNCHECKED,
    }));
    const checkedHistory = checkedResults.map((entry) =>
      this.toCheckedPlayerResult(
        entry,
        data.players.find((player) => player.playerId === entry.playerId)
          ?.displayName ?? 'Unknown',
      ),
    );
    const completedResult =
      data.room.status === 'COMPLETED' && data.round
        ? {
            secretWord: data.round.secretWord,
            spies: data.round.spyPlayerIds.map((playerId) => ({
              playerId,
              displayName:
                data.players.find((player) => player.playerId === playerId)
                  ?.displayName ?? 'Unknown',
            })),
          }
        : undefined;

    return {
      roomId: data.room.roomId,
      roomName: data.room.roomName,
      sharePath: `/rooms/${data.room.roomId}`,
      status: data.room.status,
      roomVersion: data.room.roomVersion,
      settings: {
        roomName: data.room.settings.roomName,
        spyCount: data.room.settings.spyCount,
        minPlayers: data.room.settings.minPlayers,
        maxPlayers: data.room.settings.maxPlayers,
        secretWordMode: data.room.settings.secretWordMode,
        manualWordConfigured: Boolean(data.room.settings.secretWord),
      },
      players,
      checkedHistory,
      completedResult,
      roundId: data.room.currentRoundId,
      updatedAt: data.room.updatedAt,
      expiresAt: data.room.expiresAt,
    };
  }

  private toCheckedPlayerResult(
    entry: CheckedResultRecord,
    displayName: string,
  ): CheckedPlayerResult {
    return {
      playerId: entry.playerId,
      displayName,
      isSpy: entry.isSpy,
      checkedAt: entry.checkedAt,
    };
  }

  private nextExpiry(createdAt: string, now: string): string {
    return minIso(
      addHours(now, this.config.roomInactivityTtlHours),
      addHours(createdAt, this.config.roomMaxLifetimeHours),
    );
  }

  private async broadcast(
    roomId: string,
    roomVersion: number,
    type: ServerEvent['type'],
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.broadcaster.broadcast(roomId, {
      version: EVENT_VERSION,
      eventId: createEventId(),
      roomId,
      type,
      occurredAt: nowIso(),
      roomVersion,
      payload,
    });
  }
}
