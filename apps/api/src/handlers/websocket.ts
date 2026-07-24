import type { APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { createService } from '../services/factory.js';

export async function handler(
  event: APIGatewayProxyWebsocketEventV2,
): Promise<{ statusCode: number; body: string }> {
  const service = createService();
  const connectionId = event.requestContext.connectionId ?? '';

  try {
    if (event.requestContext.routeKey === '$connect') {
      const token = event.queryStringParameters?.token;
      if (!token) {
        return { statusCode: 401, body: 'Missing token' };
      }
      await service.connectSocket(connectionId, token);
    }

    if (event.requestContext.routeKey === '$disconnect') {
      await service.disconnectSocket(connectionId);
    }

    return { statusCode: 200, body: 'ok' };
  } catch {
    return { statusCode: 401, body: 'unauthorised' };
  }
}
