import crypto from 'node:crypto';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import { handleApiRequest } from '../transport/http.js';

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const response = await handleApiRequest({
    method: event.requestContext.http.method,
    path: event.rawPath,
    headers: event.headers,
    body: event.body ?? undefined,
    query: event.queryStringParameters ?? undefined,
    requestId: event.requestContext.requestId ?? crypto.randomUUID(),
  });

  return response;
}
