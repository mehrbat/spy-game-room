import type { GameSettings, JoinStatus } from '@spy-game-room/shared';

export type RoomRecord = {
  roomId: string;
  roomName?: string;
  organiserPlayerId: string;
  organiserTokenHash: string;
  status: 'LOBBY' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';
  currentRoundId?: string;
  settings: GameSettings;
  roomVersion: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
};

export type PlayerRecord = {
  roomId: string;
  playerId: string;
  displayName: string;
  normalisedDisplayName: string;
  playerTokenHash: string;
  isOrganiser: boolean;
  joinStatus: JoinStatus;
  joinedAt: string;
  updatedAt: string;
};

export type CheckedResultRecord = {
  playerId: string;
  isSpy: boolean;
  checkedAt: string;
};

export type RoundRecord = {
  roomId: string;
  roundId: string;
  secretWord: string;
  spyPlayerIds: string[];
  checkedResults: CheckedResultRecord[];
  startedAt: string;
  completedAt?: string;
};

export type AssignmentRecord = {
  roomId: string;
  roundId: string;
  playerId: string;
  role: 'SPY' | 'CIVILIAN';
  secretWord?: string;
};

export type ConnectionRecord = {
  connectionId: string;
  roomId: string;
  playerId: string;
  connectedAt: string;
  expiresAt: string;
};

export type RoomData = {
  room: RoomRecord;
  players: PlayerRecord[];
  round?: RoundRecord;
  assignments: AssignmentRecord[];
};

export interface RoomRepository {
  createRoom(room: RoomRecord, organiser: PlayerRecord): Promise<void>;
  getRoomData(roomId: string): Promise<RoomData | null>;
  getPlayer(roomId: string, playerId: string): Promise<PlayerRecord | null>;
  addPlayer(roomId: string, player: PlayerRecord): Promise<void>;
  updateRoom(room: RoomRecord): Promise<void>;
  updatePlayer(player: PlayerRecord): Promise<void>;
  saveRound(
    room: RoomRecord,
    round: RoundRecord,
    assignments: AssignmentRecord[],
  ): Promise<void>;
  updateRound(room: RoomRecord, round: RoundRecord): Promise<void>;
  saveConnection(connection: ConnectionRecord): Promise<void>;
  findConnection(connectionId: string): Promise<ConnectionRecord | null>;
  removeConnection(connectionId: string): Promise<void>;
  listConnections(roomId: string): Promise<ConnectionRecord[]>;
}
