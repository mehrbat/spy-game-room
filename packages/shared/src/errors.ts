import { z } from 'zod';

export const errorCodeSchema = z.enum([
  'BAD_REQUEST',
  'ROOM_NOT_FOUND',
  'ROOM_EXPIRED',
  'ROOM_CLOSED',
  'ROOM_FULL',
  'ROOM_NOT_JOINABLE',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'PLAYER_NOT_FOUND',
  'PLAYER_NAME_TAKEN',
  'GAME_NOT_STARTED',
  'GAME_ALREADY_STARTED',
  'INVALID_GAME_CONFIGURATION',
  'PLAYER_ALREADY_CHECKED',
  'CONFLICT',
  'INTERNAL_ERROR',
]);

export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
