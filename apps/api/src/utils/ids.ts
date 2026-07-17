import crypto from 'node:crypto';
import {
  CAPABILITY_TOKEN_BYTES,
  PLAYER_ID_LENGTH,
  ROOM_ID_LENGTH,
} from '@spy-game-room/shared';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYER_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function randomId(length: number, alphabet: string): string {
  const bytes = crypto.randomBytes(length);
  return Array.from(
    bytes,
    (value, index) =>
      alphabet[value % alphabet.length] ?? alphabet[index % alphabet.length],
  ).join('');
}

export function createRoomId(): string {
  return randomId(ROOM_ID_LENGTH, ROOM_ALPHABET);
}

export function createPlayerId(): string {
  return randomId(PLAYER_ID_LENGTH, PLAYER_ALPHABET);
}

export function createRoundId(): string {
  return crypto.randomUUID();
}

export function createEventId(): string {
  return crypto.randomUUID();
}

export function createCapabilityToken(): string {
  return crypto.randomBytes(CAPABILITY_TOKEN_BYTES).toString('base64url');
}
