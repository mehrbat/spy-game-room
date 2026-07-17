import type { ErrorResponse } from '@spy-game-room/shared';
import {
  createRoomRequestSchema,
  joinRoomRequestSchema,
  updateSettingsRequestSchema,
} from '@spy-game-room/shared';
import { AppError } from '../errors.js';
import type { SpyGameService } from '../services/spyGameService.js';
import { createService } from '../services/factory.js';

export type ApiRequest = {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body?: string;
  query?: Record<string, string | undefined>;
  requestId: string;
};

export type ApiResponse = {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
};

export async function handleApiRequest(
  request: ApiRequest,
  service: SpyGameService = createService(),
): Promise<ApiResponse> {
  try {
    const pathname = trimTrailingSlashes(request.path) || '/';
    const segments = pathname.split('/').filter(Boolean);
    const authHeader =
      request.headers.authorization ?? request.headers.Authorization;
    const bearer = authHeader?.replace(/^Bearer\s+/i, '') ?? '';
    const playerIdHeader =
      request.headers['x-player-id'] ?? request.headers['X-Player-Id'];

    if (request.method === 'OPTIONS') {
      return json(204, {});
    }

    if (request.method === 'POST' && pathname === '/rooms') {
      const result = await service.createRoom(
        createRoomRequestSchema.parse(parseBody(request.body)),
      );
      return json(201, result);
    }

    if (segments[0] === 'rooms' && segments[1]) {
      const roomId = segments[1];
      if (request.method === 'GET' && segments[2] === 'public') {
        return json(200, await service.getPublicRoom(roomId));
      }
      if (
        request.method === 'POST' &&
        segments[2] === 'players' &&
        !segments[3]
      ) {
        return json(
          201,
          await service.joinRoom(
            roomId,
            joinRoomRequestSchema.parse(parseBody(request.body)),
          ),
        );
      }
      if (request.method === 'GET' && segments[2] === 'state') {
        assertAuth(playerIdHeader, bearer);
        return json(
          200,
          await service.getState(roomId, playerIdHeader, bearer),
        );
      }
      if (request.method === 'GET' && segments[2] === 'me') {
        assertAuth(playerIdHeader, bearer);
        return json(200, await service.getMe(roomId, playerIdHeader, bearer));
      }
      if (request.method === 'PATCH' && segments[2] === 'settings') {
        assertBearer(bearer);
        return json(
          200,
          await service.updateSettings(
            roomId,
            bearer,
            updateSettingsRequestSchema.parse(parseBody(request.body)),
          ),
        );
      }
      if (request.method === 'POST' && segments[2] === 'start') {
        assertBearer(bearer);
        return json(200, await service.startGame(roomId, bearer));
      }
      if (request.method === 'POST' && segments[2] === 'end') {
        assertBearer(bearer);
        return json(200, await service.endGame(roomId, bearer));
      }
      if (request.method === 'POST' && segments[2] === 'restart') {
        assertBearer(bearer);
        return json(200, await service.restartGame(roomId, bearer));
      }
      if (request.method === 'POST' && segments[2] === 'close') {
        assertBearer(bearer);
        return json(200, await service.closeRoom(roomId, bearer));
      }
      if (request.method === 'POST' && segments[2] === 'websocket-token') {
        assertAuth(playerIdHeader, bearer);
        return json(
          200,
          await service.issueWebSocketToken(roomId, playerIdHeader, bearer),
        );
      }
      if (request.method === 'POST' && segments[2] === 'leave') {
        assertAuth(playerIdHeader, bearer);
        return json(
          200,
          await service.leaveRoom(roomId, playerIdHeader, bearer),
        );
      }
      if (
        request.method === 'POST' &&
        segments[2] === 'players' &&
        segments[3] &&
        segments[4] === 'check'
      ) {
        assertBearer(bearer);
        return json(
          200,
          await service.checkPlayer(roomId, bearer, segments[3]),
        );
      }
    }

    throw new AppError(
      404,
      'BAD_REQUEST',
      'The requested endpoint does not exist.',
    );
  } catch (error) {
    return errorResponse(request.requestId, error);
  }
}

function parseBody(body: string | undefined): unknown {
  if (!body) {
    return {};
  }
  return JSON.parse(body) as unknown;
}

function json(statusCode: number, payload: unknown): ApiResponse {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type,authorization,x-player-id',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    },
    body: JSON.stringify(payload),
  };
}

function errorResponse(requestId: string, error: unknown): ApiResponse {
  if (error instanceof AppError) {
    const body: ErrorResponse = {
      error: {
        code: error.code,
        message: error.message,
        requestId,
      },
    };
    return json(error.statusCode, body);
  }

  const body: ErrorResponse = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      requestId,
    },
  };
  return json(500, body);
}

function assertBearer(token: string): void {
  if (!token) {
    throw new AppError(401, 'UNAUTHENTICATED', 'A bearer token is required.');
  }
}

function assertAuth(
  playerId: string | undefined,
  token: string,
): asserts playerId is string {
  if (!playerId) {
    throw new AppError(
      401,
      'UNAUTHENTICATED',
      'A player ID header is required.',
    );
  }
  assertBearer(token);
}

function trimTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 1 && path[end - 1] === '/') {
    end -= 1;
  }
  return path.slice(0, end);
}
