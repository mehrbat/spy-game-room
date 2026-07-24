import crypto from 'node:crypto';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { loadConfig } from './config.js';
import { createRepository } from './services/factory.js';
import { LocalWebSocketBroadcaster } from './services/broadcaster.js';
import { SpyGameService } from './services/spyGameService.js';
import { handleApiRequest } from './transport/http.js';

const config = loadConfig();
const repository = createRepository();
const broadcaster = new LocalWebSocketBroadcaster();
const service = new SpyGameService(repository, broadcaster, config);

const server = http.createServer(async (req, res) => {
  const bodyChunks: Buffer[] = [];
  req.on('data', (chunk) => bodyChunks.push(Buffer.from(chunk)));
  req.on('end', async () => {
    const requestUrl = new URL(
      req.url ?? '/',
      `http://${req.headers.host ?? 'localhost'}`,
    );
    const response = await handleApiRequest(
      {
        method: req.method ?? 'GET',
        path: requestUrl.pathname,
        headers: Object.fromEntries(
          Object.entries(req.headers).map(([key, value]) => [
            key,
            Array.isArray(value) ? value.join(',') : value,
          ]),
        ),
        body:
          bodyChunks.length > 0
            ? Buffer.concat(bodyChunks).toString('utf8')
            : undefined,
        query: Object.fromEntries(requestUrl.searchParams.entries()),
        requestId: crypto.randomUUID(),
      },
      service,
    );
    res.writeHead(response.statusCode, response.headers);
    res.end(response.body);
  });
});

const websocketServer = new WebSocketServer({ noServer: true });

server.on('upgrade', async (request, socket, head) => {
  try {
    const url = new URL(
      request.url ?? '/',
      `http://${request.headers.host ?? 'localhost'}`,
    );
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const token = url.searchParams.get('token');
    if (!token) {
      socket.destroy();
      return;
    }
    const connectionId = crypto.randomUUID();
    await service.connectSocket(connectionId, token);
    websocketServer.handleUpgrade(request, socket, head, (ws) => {
      broadcaster.attach(connectionId, ws);
      ws.on('close', () => {
        broadcaster.detach(connectionId);
        void service.disconnectSocket(connectionId);
      });
    });
  } catch {
    socket.destroy();
  }
});

const port = Number(process.env.PORT ?? 3001);
server.listen(port, () => {
  console.log(`Spy Game API listening on http://localhost:${port}`);
});
