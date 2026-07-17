import { createRoomRequestSchema } from '@spy-game-room/shared';
import { handleApiRequest } from './http.js';

describe('HTTP transport', () => {
  it('creates a room through the API surface', async () => {
    const response = await handleApiRequest({
      method: 'POST',
      path: '/rooms',
      headers: {},
      body: JSON.stringify(
        createRoomRequestSchema.parse({
          displayName: 'Host',
          settings: {
            spyCount: 1,
            minPlayers: 3,
            maxPlayers: 20,
            secretWordMode: 'MANUAL',
            secretWord: 'Aurora',
          },
        }),
      ),
      requestId: 'req-1',
    });

    expect(response.statusCode).toBe(201);
    expect(response.body).toContain('organiserToken');
  });
});
