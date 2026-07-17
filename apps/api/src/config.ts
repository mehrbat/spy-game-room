import {
  ROOM_INACTIVITY_TTL_HOURS,
  ROOM_MAX_LIFETIME_HOURS,
  WEBSOCKET_TOKEN_TTL_SECONDS,
} from '@spy-game-room/shared';

export type AppConfig = {
  appBaseUrl: string;
  awsRegion: string;
  dynamoDbEndpoint?: string;
  tableName: string;
  repositoryDriver: 'memory' | 'dynamodb';
  roomInactivityTtlHours: number;
  roomMaxLifetimeHours: number;
  websocketApiEndpoint?: string;
  websocketTokenSecret: string;
  websocketTokenTtlSeconds: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    appBaseUrl: env.APP_BASE_URL ?? 'http://localhost:5173',
    awsRegion: env.AWS_REGION ?? 'eu-west-2',
    dynamoDbEndpoint: env.DYNAMODB_ENDPOINT,
    tableName: env.TABLE_NAME ?? 'spy-game-room',
    repositoryDriver:
      env.REPOSITORY_DRIVER === 'dynamodb' ? 'dynamodb' : 'memory',
    roomInactivityTtlHours: Number(
      env.ROOM_INACTIVITY_TTL_HOURS ?? ROOM_INACTIVITY_TTL_HOURS,
    ),
    roomMaxLifetimeHours: Number(
      env.ROOM_MAX_LIFETIME_HOURS ?? ROOM_MAX_LIFETIME_HOURS,
    ),
    websocketApiEndpoint: env.WEBSOCKET_API_ENDPOINT,
    websocketTokenSecret:
      env.WEBSOCKET_TOKEN_SECRET ?? 'development-websocket-token-secret',
    websocketTokenTtlSeconds: Number(
      env.WEBSOCKET_TOKEN_TTL_SECONDS ?? WEBSOCKET_TOKEN_TTL_SECONDS,
    ),
  };
}
