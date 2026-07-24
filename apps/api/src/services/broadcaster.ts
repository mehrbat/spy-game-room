import {
  ApiGatewayManagementApiClient,
  DeleteConnectionCommand,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import type { ServerEvent } from '@spy-game-room/shared';
import type { WebSocket } from 'ws';
import { log } from '../utils/logging.js';
import type { RoomRepository } from '../repositories/types.js';

export interface RoomBroadcaster {
  broadcast(roomId: string, event: ServerEvent): Promise<void>;
}

export class NullBroadcaster implements RoomBroadcaster {
  public async broadcast(): Promise<void> {}
}

export class LocalWebSocketBroadcaster implements RoomBroadcaster {
  private readonly sockets = new Map<string, WebSocket>();

  public attach(connectionId: string, socket: WebSocket): void {
    this.sockets.set(connectionId, socket);
  }

  public detach(connectionId: string): void {
    this.sockets.delete(connectionId);
  }

  public async broadcast(roomId: string, event: ServerEvent): Promise<void> {
    const payload = JSON.stringify(event);
    for (const socket of this.sockets.values()) {
      if (socket.readyState === socket.OPEN) {
        socket.send(payload);
      }
    }
    log('info', {
      operation: 'broadcast',
      roomId,
      eventType: event.type,
      roomVersion: event.roomVersion,
      result: 'sent',
    });
  }
}

export class ApiGatewayRoomBroadcaster implements RoomBroadcaster {
  private readonly client: ApiGatewayManagementApiClient;

  public constructor(
    endpoint: string,
    private readonly repository: RoomRepository,
  ) {
    this.client = new ApiGatewayManagementApiClient({ endpoint });
  }

  public async broadcast(roomId: string, event: ServerEvent): Promise<void> {
    const connections = await this.repository.listConnections(roomId);
    const data = Buffer.from(JSON.stringify(event));

    for (const connection of connections) {
      try {
        await this.client.send(
          new PostToConnectionCommand({
            ConnectionId: connection.connectionId,
            Data: data,
          }),
        );
      } catch (error) {
        const metadata = error as { $metadata?: { httpStatusCode?: number } };
        if (metadata.$metadata?.httpStatusCode === 410) {
          await this.repository.removeConnection(connection.connectionId);
          continue;
        }

        log('warn', {
          operation: 'broadcast',
          roomId,
          eventType: event.type,
          connectionId: connection.connectionId,
          result: 'failed',
        });
      }
    }
  }

  public async disconnect(connectionId: string): Promise<void> {
    await this.client.send(
      new DeleteConnectionCommand({ ConnectionId: connectionId }),
    );
  }
}
