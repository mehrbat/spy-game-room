import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import type {
  AssignmentRecord,
  ConnectionRecord,
  PlayerRecord,
  RoomData,
  RoomRecord,
  RoundRecord,
  RoomRepository,
} from './types.js';

type DynamoRoomRepositoryOptions = {
  region: string;
  tableName: string;
  endpoint?: string;
};

type Item = Record<string, unknown>;

const pkRoom = (roomId: string) => `ROOM#${roomId}`;
const skPlayer = (playerId: string) => `PLAYER#${playerId}`;
const skRound = (roundId: string) => `ROUND#${roundId}`;
const skAssignment = (roundId: string, playerId: string) =>
  `ROUND#${roundId}#ASSIGNMENT#${playerId}`;
const skConnection = (connectionId: string) => `CONNECTION#${connectionId}`;
const pkConnection = (connectionId: string) => `CONNECTION#${connectionId}`;

export class DynamoRoomRepository implements RoomRepository {
  private readonly client: DynamoDBDocumentClient;
  private readonly tableName: string;

  public constructor(options: DynamoRoomRepositoryOptions) {
    const client = new DynamoDBClient({
      region: options.region,
      endpoint: options.endpoint,
    });
    this.client = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
    this.tableName = options.tableName;
  }

  public async createRoom(
    room: RoomRecord,
    organiser: PlayerRecord,
  ): Promise<void> {
    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: 'META',
                entityType: 'ROOM',
                ...room,
                ttlEpoch: Math.floor(Date.parse(room.expiresAt) / 1000),
              },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: skPlayer(organiser.playerId),
                entityType: 'PLAYER',
                ...organiser,
                ttlEpoch: Math.floor(Date.parse(room.expiresAt) / 1000),
              },
              ConditionExpression:
                'attribute_not_exists(PK) AND attribute_not_exists(SK)',
            },
          },
        ],
      }),
    );
  }

  public async getRoomData(roomId: string): Promise<RoomData | null> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: { ':pk': pkRoom(roomId) },
      }),
    );

    const items = result.Items ?? [];
    const roomItem = items.find((item) => item.SK === 'META');
    if (!roomItem) {
      return null;
    }

    const room = fromRoomItem(roomItem);
    const players = items
      .filter((item) => String(item.SK).startsWith('PLAYER#'))
      .map(fromPlayerItem);
    const roundId = room.currentRoundId;
    const round = roundId
      ? fromRoundItem(items.find((item) => item.SK === skRound(roundId)))
      : undefined;
    const assignments = roundId
      ? items
          .filter((item) =>
            String(item.SK).startsWith(`ROUND#${roundId}#ASSIGNMENT#`),
          )
          .map(fromAssignmentItem)
      : [];

    return { room, players, round, assignments };
  }

  public async getPlayer(
    roomId: string,
    playerId: string,
  ): Promise<PlayerRecord | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: pkRoom(roomId), SK: skPlayer(playerId) },
      }),
    );

    return result.Item ? fromPlayerItem(result.Item) : null;
  }

  public async addPlayer(roomId: string, player: PlayerRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: pkRoom(roomId),
          SK: skPlayer(player.playerId),
          entityType: 'PLAYER',
          ...player,
        },
        ConditionExpression:
          'attribute_not_exists(PK) AND attribute_not_exists(SK)',
      }),
    );
  }

  public async updateRoom(room: RoomRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: pkRoom(room.roomId),
          SK: 'META',
          entityType: 'ROOM',
          ...room,
          ttlEpoch: Math.floor(Date.parse(room.expiresAt) / 1000),
        },
      }),
    );
  }

  public async updatePlayer(player: PlayerRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: pkRoom(player.roomId),
          SK: skPlayer(player.playerId),
          entityType: 'PLAYER',
          ...player,
        },
      }),
    );
  }

  public async saveRound(
    room: RoomRecord,
    round: RoundRecord,
    assignments: AssignmentRecord[],
  ): Promise<void> {
    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: 'META',
                entityType: 'ROOM',
                ...room,
                ttlEpoch: Math.floor(Date.parse(room.expiresAt) / 1000),
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: skRound(round.roundId),
                entityType: 'ROUND',
                ...round,
              },
            },
          },
          ...assignments.map((assignment) => ({
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: skAssignment(assignment.roundId, assignment.playerId),
                entityType: 'ASSIGNMENT',
                ...assignment,
              },
            },
          })),
        ],
      }),
    );
  }

  public async updateRound(
    room: RoomRecord,
    round: RoundRecord,
  ): Promise<void> {
    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: 'META',
                entityType: 'ROOM',
                ...room,
                ttlEpoch: Math.floor(Date.parse(room.expiresAt) / 1000),
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pkRoom(room.roomId),
                SK: skRound(round.roundId),
                entityType: 'ROUND',
                ...round,
              },
            },
          },
        ],
      }),
    );
  }

  public async saveConnection(connection: ConnectionRecord): Promise<void> {
    const ttlEpoch = Math.floor(Date.parse(connection.expiresAt) / 1000);
    await this.client.send(
      new BatchWriteCommand({
        RequestItems: {
          [this.tableName]: [
            {
              PutRequest: {
                Item: {
                  PK: pkRoom(connection.roomId),
                  SK: skConnection(connection.connectionId),
                  entityType: 'CONNECTION',
                  ...connection,
                  ttlEpoch,
                },
              },
            },
            {
              PutRequest: {
                Item: {
                  PK: pkConnection(connection.connectionId),
                  SK: 'META',
                  entityType: 'CONNECTION_LOOKUP',
                  ...connection,
                  ttlEpoch,
                },
              },
            },
          ],
        },
      }),
    );
  }

  public async findConnection(
    connectionId: string,
  ): Promise<ConnectionRecord | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: pkConnection(connectionId), SK: 'META' },
      }),
    );

    return result.Item ? fromConnectionItem(result.Item) : null;
  }

  public async removeConnection(connectionId: string): Promise<void> {
    const existing = await this.findConnection(connectionId);
    if (!existing) {
      return;
    }

    await this.client.send(
      new BatchWriteCommand({
        RequestItems: {
          [this.tableName]: [
            {
              DeleteRequest: {
                Key: { PK: pkConnection(connectionId), SK: 'META' },
              },
            },
            {
              DeleteRequest: {
                Key: {
                  PK: pkRoom(existing.roomId),
                  SK: skConnection(connectionId),
                },
              },
            },
          ],
        },
      }),
    );
  }

  public async listConnections(roomId: string): Promise<ConnectionRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': pkRoom(roomId),
          ':prefix': 'CONNECTION#',
        },
      }),
    );

    return (result.Items ?? []).map(fromConnectionItem);
  }
}

function fromRoomItem(item: Item): RoomRecord {
  return {
    roomId: String(item.roomId),
    roomName: item.roomName ? String(item.roomName) : undefined,
    organiserPlayerId: String(item.organiserPlayerId),
    organiserTokenHash: String(item.organiserTokenHash),
    status: item.status as RoomRecord['status'],
    currentRoundId: item.currentRoundId
      ? String(item.currentRoundId)
      : undefined,
    settings: item.settings as RoomRecord['settings'],
    roomVersion: Number(item.roomVersion),
    createdAt: String(item.createdAt),
    updatedAt: String(item.updatedAt),
    expiresAt: String(item.expiresAt),
  };
}

function fromPlayerItem(item: Item): PlayerRecord {
  return {
    roomId: String(item.roomId),
    playerId: String(item.playerId),
    displayName: String(item.displayName),
    normalisedDisplayName: String(item.normalisedDisplayName),
    playerTokenHash: String(item.playerTokenHash),
    isOrganiser: Boolean(item.isOrganiser),
    joinStatus: item.joinStatus as PlayerRecord['joinStatus'],
    joinedAt: String(item.joinedAt),
    updatedAt: String(item.updatedAt),
  };
}

function fromRoundItem(item: Item | undefined): RoundRecord | undefined {
  if (!item) {
    return undefined;
  }

  return {
    roomId: String(item.roomId),
    roundId: String(item.roundId),
    secretWord: String(item.secretWord),
    spyPlayerIds: (item.spyPlayerIds as string[]) ?? [],
    checkedResults:
      (item.checkedResults as RoundRecord['checkedResults']) ?? [],
    startedAt: String(item.startedAt),
    completedAt: item.completedAt ? String(item.completedAt) : undefined,
  };
}

function fromAssignmentItem(item: Item): AssignmentRecord {
  return {
    roomId: String(item.roomId),
    roundId: String(item.roundId),
    playerId: String(item.playerId),
    role: item.role as AssignmentRecord['role'],
    secretWord: item.secretWord ? String(item.secretWord) : undefined,
  };
}

function fromConnectionItem(item: Item): ConnectionRecord {
  return {
    connectionId: String(item.connectionId),
    roomId: String(item.roomId),
    playerId: String(item.playerId),
    connectedAt: String(item.connectedAt),
    expiresAt: String(item.expiresAt),
  };
}
