import type {
  AssignmentRecord,
  ConnectionRecord,
  PlayerRecord,
  RoomData,
  RoomRecord,
  RoundRecord,
  RoomRepository,
} from './types.js';

export class InMemoryRoomRepository implements RoomRepository {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly players = new Map<string, Map<string, PlayerRecord>>();
  private readonly rounds = new Map<string, Map<string, RoundRecord>>();
  private readonly assignments = new Map<
    string,
    Map<string, AssignmentRecord>
  >();
  private readonly connections = new Map<string, ConnectionRecord>();

  public async createRoom(
    room: RoomRecord,
    organiser: PlayerRecord,
  ): Promise<void> {
    this.rooms.set(room.roomId, structuredClone(room));
    this.players.set(
      room.roomId,
      new Map([[organiser.playerId, structuredClone(organiser)]]),
    );
  }

  public async getRoomData(roomId: string): Promise<RoomData | null> {
    const room = this.rooms.get(roomId);
    if (!room) {
      return null;
    }

    const players = [...(this.players.get(roomId)?.values() ?? [])].map(
      (entry) => structuredClone(entry),
    );
    const roundId = room.currentRoundId;
    const round = roundId
      ? structuredClone(this.rounds.get(roomId)?.get(roundId) ?? undefined)
      : undefined;
    const assignments = [...(this.assignments.get(roomId)?.values() ?? [])]
      .filter((assignment) => !roundId || assignment.roundId === roundId)
      .map((entry) => structuredClone(entry));

    return { room: structuredClone(room), players, round, assignments };
  }

  public async getPlayer(
    roomId: string,
    playerId: string,
  ): Promise<PlayerRecord | null> {
    return structuredClone(this.players.get(roomId)?.get(playerId) ?? null);
  }

  public async addPlayer(roomId: string, player: PlayerRecord): Promise<void> {
    const roomPlayers = this.players.get(roomId);
    if (!roomPlayers) {
      throw new Error(`Unknown room ${roomId}`);
    }
    roomPlayers.set(player.playerId, structuredClone(player));
  }

  public async updateRoom(room: RoomRecord): Promise<void> {
    this.rooms.set(room.roomId, structuredClone(room));
  }

  public async updatePlayer(player: PlayerRecord): Promise<void> {
    const roomPlayers = this.players.get(player.roomId);
    if (!roomPlayers) {
      throw new Error(`Unknown room ${player.roomId}`);
    }
    roomPlayers.set(player.playerId, structuredClone(player));
  }

  public async saveRound(
    room: RoomRecord,
    round: RoundRecord,
    assignments: AssignmentRecord[],
  ): Promise<void> {
    this.rooms.set(room.roomId, structuredClone(room));
    const roomRounds =
      this.rounds.get(room.roomId) ?? new Map<string, RoundRecord>();
    roomRounds.set(round.roundId, structuredClone(round));
    this.rounds.set(room.roomId, roomRounds);
    const roomAssignments =
      this.assignments.get(room.roomId) ?? new Map<string, AssignmentRecord>();
    for (const assignment of assignments) {
      roomAssignments.set(
        `${assignment.roundId}:${assignment.playerId}`,
        structuredClone(assignment),
      );
    }
    this.assignments.set(room.roomId, roomAssignments);
  }

  public async updateRound(
    room: RoomRecord,
    round: RoundRecord,
  ): Promise<void> {
    this.rooms.set(room.roomId, structuredClone(room));
    const roomRounds =
      this.rounds.get(room.roomId) ?? new Map<string, RoundRecord>();
    roomRounds.set(round.roundId, structuredClone(round));
    this.rounds.set(room.roomId, roomRounds);
  }

  public async saveConnection(connection: ConnectionRecord): Promise<void> {
    this.connections.set(connection.connectionId, structuredClone(connection));
  }

  public async findConnection(
    connectionId: string,
  ): Promise<ConnectionRecord | null> {
    return structuredClone(this.connections.get(connectionId) ?? null);
  }

  public async removeConnection(connectionId: string): Promise<void> {
    this.connections.delete(connectionId);
  }

  public async listConnections(roomId: string): Promise<ConnectionRecord[]> {
    return [...this.connections.values()]
      .filter((connection) => connection.roomId === roomId)
      .map((entry) => structuredClone(entry));
  }
}
