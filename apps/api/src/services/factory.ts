import { loadConfig } from '../config.js';
import { DynamoRoomRepository } from '../repositories/dynamoRoomRepository.js';
import { InMemoryRoomRepository } from '../repositories/inMemoryRoomRepository.js';
import type { RoomRepository } from '../repositories/types.js';
import {
  ApiGatewayRoomBroadcaster,
  NullBroadcaster,
  type RoomBroadcaster,
} from './broadcaster.js';
import { SpyGameService } from './spyGameService.js';

let repositorySingleton: RoomRepository | undefined;
let serviceSingleton: SpyGameService | undefined;

export function createRepository(): RoomRepository {
  const config = loadConfig();
  if (repositorySingleton) {
    return repositorySingleton;
  }

  repositorySingleton =
    config.repositoryDriver === 'dynamodb'
      ? new DynamoRoomRepository({
          region: config.awsRegion,
          tableName: config.tableName,
          endpoint: config.dynamoDbEndpoint,
        })
      : new InMemoryRoomRepository();
  return repositorySingleton;
}

export function createService(broadcaster?: RoomBroadcaster): SpyGameService {
  if (serviceSingleton && !broadcaster) {
    return serviceSingleton;
  }

  const config = loadConfig();
  const repository = createRepository();
  const resolvedBroadcaster =
    broadcaster ??
    (config.websocketApiEndpoint
      ? new ApiGatewayRoomBroadcaster(config.websocketApiEndpoint, repository)
      : new NullBroadcaster());
  const service = new SpyGameService(repository, resolvedBroadcaster, config);
  if (!broadcaster) {
    serviceSingleton = service;
  }
  return service;
}
