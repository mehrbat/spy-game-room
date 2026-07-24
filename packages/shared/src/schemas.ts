import { z } from 'zod';
import {
  DEFAULT_MIN_PLAYERS,
  DEFAULT_SPY_COUNT,
  EVENT_VERSION,
  MAX_PLAYERS,
} from './constants.js';

export const roomStatusSchema = z.enum([
  'LOBBY',
  'IN_PROGRESS',
  'COMPLETED',
  'CLOSED',
]);
export const joinStatusSchema = z.enum(['ACTIVE', 'LEFT']);
export const checkedStatusSchema = z.enum([
  'UNCHECKED',
  'CHECKED_SPY',
  'CHECKED_NON_SPY',
]);
export const secretWordModeSchema = z.enum(['BUILT_IN', 'MANUAL']);
export const playerRoleSchema = z.enum(['SPY', 'CIVILIAN']);
export const connectionStatusSchema = z.enum([
  'CONNECTED',
  'CONNECTING',
  'RECONNECTING',
  'OFFLINE',
]);

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters long.')
  .max(24, 'Display name must be 24 characters or fewer.')
  .regex(/^[^\p{C}<>]+$/u, 'Display name contains unsupported characters.');

export const roomNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[^\p{C}<>]+$/u)
  .optional();

const baseGameSettingsSchema = z.object({
  roomName: roomNameSchema,
  spyCount: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PLAYERS - 1)
    .default(DEFAULT_SPY_COUNT),
  minPlayers: z.coerce
    .number()
    .int()
    .min(3)
    .max(MAX_PLAYERS)
    .default(DEFAULT_MIN_PLAYERS),
  maxPlayers: z.coerce
    .number()
    .int()
    .min(3)
    .max(MAX_PLAYERS)
    .default(MAX_PLAYERS),
  secretWordMode: secretWordModeSchema.default('BUILT_IN'),
  secretWord: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[^\p{C}<>]+$/u)
    .optional(),
});

export const gameSettingsSchema = baseGameSettingsSchema.superRefine(
  (value, ctx) => {
    if (value.minPlayers > value.maxPlayers) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minPlayers'],
        message:
          'Minimum players must be less than or equal to maximum players.',
      });
    }

    if (value.secretWordMode === 'MANUAL' && !value.secretWord) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['secretWord'],
        message: 'A manual word is required when manual mode is selected.',
      });
    }

    if (value.secretWordMode === 'BUILT_IN' && value.secretWord) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['secretWord'],
        message: 'Secret word must be omitted when built-in mode is selected.',
      });
    }
  },
);

export const publicPlayerSchema = z.object({
  playerId: z.string().min(1),
  displayName: z.string().min(1),
  isOrganiser: z.boolean(),
  joinStatus: joinStatusSchema,
  checkedStatus: checkedStatusSchema,
});

export const checkedPlayerResultSchema = z.object({
  playerId: z.string().min(1),
  displayName: z.string().min(1),
  isSpy: z.boolean(),
  checkedAt: z.string().datetime(),
});

export const roomSummarySchema = z.object({
  roomId: z.string().min(1),
  roomName: z.string().min(1).optional(),
  sharePath: z.string().min(1),
  status: roomStatusSchema,
  roomVersion: z.number().int().nonnegative(),
  settings: z.object({
    roomName: z.string().min(1).optional(),
    spyCount: z.number().int().positive(),
    minPlayers: z.number().int().positive(),
    maxPlayers: z.number().int().positive(),
    secretWordMode: secretWordModeSchema,
    manualWordConfigured: z.boolean(),
  }),
  players: z.array(publicPlayerSchema),
  checkedHistory: z.array(checkedPlayerResultSchema),
  completedResult: z
    .object({
      secretWord: z.string().min(1),
      spies: z.array(
        z.object({
          playerId: z.string().min(1),
          displayName: z.string().min(1),
        }),
      ),
    })
    .optional(),
  roundId: z.string().min(1).optional(),
  updatedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

export const createRoomRequestSchema = z.object({
  displayName: displayNameSchema,
  settings: gameSettingsSchema,
});

export const createRoomResponseSchema = z.object({
  room: roomSummarySchema,
  organiserToken: z.string().min(1),
  playerId: z.string().min(1),
  playerToken: z.string().min(1),
});

export const joinRoomRequestSchema = z.object({
  displayName: displayNameSchema,
});

export const joinRoomResponseSchema = z.object({
  room: roomSummarySchema,
  playerId: z.string().min(1),
  playerToken: z.string().min(1),
});

export const updateSettingsRequestSchema = z
  .object({
    roomName: roomNameSchema,
    spyCount: z
      .number()
      .int()
      .min(1)
      .max(MAX_PLAYERS - 1)
      .optional(),
    minPlayers: z.number().int().min(3).max(MAX_PLAYERS).optional(),
    maxPlayers: z.number().int().min(3).max(MAX_PLAYERS).optional(),
    secretWordMode: secretWordModeSchema.optional(),
    secretWord: z
      .string()
      .trim()
      .min(2)
      .max(32)
      .regex(/^[^\p{C}<>]+$/u)
      .optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    'At least one setting must be updated.',
  );

export const privateAssignmentSchema = z.object({
  roundId: z.string().min(1),
  role: playerRoleSchema,
  secretWord: z.string().min(1).optional(),
  assignmentReady: z.boolean(),
});

export const playerMeSchema = z.object({
  roomId: z.string().min(1),
  playerId: z.string().min(1),
  displayName: z.string().min(1),
  isOrganiser: z.boolean(),
  assignment: privateAssignmentSchema.optional(),
  currentRoomVersion: z.number().int().nonnegative(),
  roomStatus: roomStatusSchema,
});

export const roomStateResponseSchema = z.object({
  room: roomSummarySchema,
});

export const playerMeResponseSchema = z.object({
  me: playerMeSchema,
});

export const websocketTokenResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().datetime(),
});

export const checkPlayerResponseSchema = z.object({
  room: roomSummarySchema,
  result: checkedPlayerResultSchema,
});

export const actionRoomResponseSchema = z.object({
  room: roomSummarySchema,
});

export const serverEventSchema = z.object({
  version: z.literal(EVENT_VERSION),
  eventId: z.string().min(1),
  roomId: z.string().min(1),
  type: z.enum([
    'ROOM_UPDATED',
    'PLAYER_JOINED',
    'PLAYER_LEFT',
    'PLAYER_CONNECTION_CHANGED',
    'GAME_STARTED',
    'ASSIGNMENT_READY',
    'PLAYER_CHECKED',
    'GAME_COMPLETED',
    'GAME_ENDED',
    'GAME_RESTARTED',
    'ROOM_CLOSED',
  ]),
  occurredAt: z.string().datetime(),
  roomVersion: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
});

export type RoomStatus = z.infer<typeof roomStatusSchema>;
export type JoinStatus = z.infer<typeof joinStatusSchema>;
export type CheckedStatus = z.infer<typeof checkedStatusSchema>;
export type SecretWordMode = z.infer<typeof secretWordModeSchema>;
export type PlayerRole = z.infer<typeof playerRoleSchema>;
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;
export type GameSettings = z.infer<typeof gameSettingsSchema>;
export type PublicPlayer = z.infer<typeof publicPlayerSchema>;
export type CheckedPlayerResult = z.infer<typeof checkedPlayerResultSchema>;
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;
export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;
export type JoinRoomRequest = z.infer<typeof joinRoomRequestSchema>;
export type JoinRoomResponse = z.infer<typeof joinRoomResponseSchema>;
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequestSchema>;
export type PrivateAssignment = z.infer<typeof privateAssignmentSchema>;
export type PlayerMe = z.infer<typeof playerMeSchema>;
export type RoomStateResponse = z.infer<typeof roomStateResponseSchema>;
export type PlayerMeResponse = z.infer<typeof playerMeResponseSchema>;
export type WebsocketTokenResponse = z.infer<
  typeof websocketTokenResponseSchema
>;
export type CheckPlayerResponse = z.infer<typeof checkPlayerResponseSchema>;
export type ActionRoomResponse = z.infer<typeof actionRoomResponseSchema>;
export type ServerEvent = z.infer<typeof serverEventSchema>;
