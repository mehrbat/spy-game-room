import crypto from 'node:crypto';
import { AppError } from '../errors.js';

export type WebSocketTokenPayload = {
  roomId: string;
  playerId: string;
  expiresAt: string;
};

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyToken(token: string, expectedHash: string): boolean {
  const actual = hashToken(token);
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expectedHash));
}

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

function sign(input: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(input).digest('base64url');
}

export function createWebSocketToken(
  payload: WebSocketTokenPayload,
  secret: string,
): string {
  const encoded = base64url(JSON.stringify(payload));
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyWebSocketToken(
  token: string,
  secret: string,
): WebSocketTokenPayload {
  const [encodedPayload, signature] = token.split('.');
  if (
    !encodedPayload ||
    !signature ||
    sign(encodedPayload, secret) !== signature
  ) {
    throw new AppError(
      401,
      'UNAUTHENTICATED',
      'The WebSocket token is invalid.',
    );
  }

  const payload = JSON.parse(
    Buffer.from(encodedPayload, 'base64url').toString('utf8'),
  ) as WebSocketTokenPayload;
  if (Date.parse(payload.expiresAt) <= Date.now()) {
    throw new AppError(
      401,
      'UNAUTHENTICATED',
      'The WebSocket token has expired.',
    );
  }

  return payload;
}
