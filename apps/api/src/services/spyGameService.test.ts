import type { ServerEvent } from '@spy-game-room/shared';
import { InMemoryRoomRepository } from '../repositories/inMemoryRoomRepository.js';
import { SpyGameService } from './spyGameService.js';

class RecordingBroadcaster {
  public readonly events: ServerEvent[] = [];

  public async broadcast(_roomId: string, event: ServerEvent): Promise<void> {
    this.events.push(event);
  }
}

function createTestService() {
  const broadcaster = new RecordingBroadcaster();
  const service = new SpyGameService(
    new InMemoryRoomRepository(),
    broadcaster,
    {
      appBaseUrl: 'http://localhost:5173',
      awsRegion: 'eu-west-2',
      repositoryDriver: 'memory',
      roomInactivityTtlHours: 24,
      roomMaxLifetimeHours: 24 * 7,
      tableName: 'spy-game-room',
      websocketTokenSecret: 'test-secret',
      websocketTokenTtlSeconds: 60,
    },
  );
  return { service, broadcaster };
}

describe('SpyGameService', () => {
  it('supports the core room lifecycle without leaking assignments', async () => {
    const { service, broadcaster } = createTestService();
    const created = await service.createRoom({
      displayName: 'Host',
      settings: {
        spyCount: 1,
        minPlayers: 3,
        maxPlayers: 20,
        secretWordMode: 'MANUAL',
        secretWord: 'Aurora',
      },
    });
    const roomId = created.room.roomId;

    const playerTwo = await service.joinRoom(roomId, { displayName: 'Alice' });
    const playerThree = await service.joinRoom(roomId, { displayName: 'Bob' });
    const lobby = await service.getPublicRoom(roomId);
    expect(JSON.stringify(lobby.room)).not.toContain('Aurora');
    expect(lobby.room.roomVersion).toBe(2);

    await expect(
      service.startGame(roomId, playerTwo.playerToken),
    ).rejects.toThrow(/Organiser/);
    const started = await service.startGame(roomId, created.organiserToken);
    expect(started.room.status).toBe('IN_PROGRESS');
    expect(
      broadcaster.events.some((event) => event.type === 'GAME_STARTED'),
    ).toBe(true);

    const hostPrivate = await service.getMe(
      roomId,
      created.playerId,
      created.playerToken,
    );
    const alicePrivate = await service.getMe(
      roomId,
      playerTwo.playerId,
      playerTwo.playerToken,
    );
    const bobPrivate = await service.getMe(
      roomId,
      playerThree.playerId,
      playerThree.playerToken,
    );
    const assignments = [
      hostPrivate.me.assignment!,
      alicePrivate.me.assignment!,
      bobPrivate.me.assignment!,
    ];
    expect(
      assignments.filter((assignment) => assignment.role === 'SPY'),
    ).toHaveLength(1);
    expect(
      assignments
        .filter((assignment) => assignment.role === 'CIVILIAN')
        .every((assignment) => assignment.secretWord === 'Aurora'),
    ).toBe(true);
    await expect(
      service.getMe(roomId, playerTwo.playerId, created.playerToken),
    ).rejects.toThrow(/invalid/);

    const spyAssignments: Array<
      [string, NonNullable<typeof hostPrivate.me.assignment>]
    > = [
      [created.playerId, hostPrivate.me.assignment!],
      [playerTwo.playerId, alicePrivate.me.assignment!],
      [playerThree.playerId, bobPrivate.me.assignment!],
    ];
    const spyPlayerId = spyAssignments.find(
      ([, assignment]) => assignment.role === 'SPY',
    )?.[0];
    expect(spyPlayerId).toBeDefined();

    const firstCheck = await service.checkPlayer(
      roomId,
      created.organiserToken,
      spyPlayerId!,
    );
    const repeatedCheck = await service.checkPlayer(
      roomId,
      created.organiserToken,
      spyPlayerId!,
    );
    expect(repeatedCheck.result).toEqual(firstCheck.result);
    expect(firstCheck.room.status).toBe('COMPLETED');
    expect(firstCheck.room.completedResult?.spies).toHaveLength(1);

    const restarted = await service.restartGame(roomId, created.organiserToken);
    expect(restarted.room.status).toBe('IN_PROGRESS');
    expect(restarted.room.roundId).not.toBe(firstCheck.room.roundId);
    expect(restarted.room.roomVersion).toBeGreaterThan(
      firstCheck.room.roomVersion,
    );
  });

  it('expires rooms when the expiry timestamp is in the past', async () => {
    const { service } = createTestService();
    const created = await service.createRoom({
      displayName: 'Host',
      settings: {
        spyCount: 1,
        minPlayers: 3,
        maxPlayers: 20,
        secretWordMode: 'MANUAL',
        secretWord: 'Aurora',
      },
    });
    const repository = (
      service as unknown as { repository: InMemoryRoomRepository }
    ).repository;
    const roomData = await repository.getRoomData(created.room.roomId);
    if (!roomData) {
      throw new Error('Expected room data');
    }
    roomData.room.expiresAt = new Date(Date.now() - 60_000).toISOString();
    await repository.updateRoom(roomData.room);

    await expect(service.getPublicRoom(created.room.roomId)).rejects.toThrow(
      /expired/i,
    );
  });
});
