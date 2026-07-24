# Spy Game Room

Spy is a serverless, mobile-first multiplayer party game for in-person play. One or more players are secretly assigned as spies, every other player shares the same secret word, and the organiser reveals suspected players one at a time.

## Architecture

```mermaid
flowchart LR
  Browser[React + Vite web client] -->|HTTP| HttpApi[API Gateway HTTP API]
  Browser -->|WebSocket| WsApi[API Gateway WebSocket API]
  HttpApi --> Lambda[TypeScript Lambda handlers]
  WsApi --> Lambda
  Lambda --> Dynamo[DynamoDB single table]
  Lambda --> Logs[CloudWatch Logs]
  Infra[AWS CDK] --> HttpApi
  Infra --> WsApi
  Infra --> Dynamo
```

## Repository structure

```text
apps/
  api/            Lambda handlers, domain logic, repositories, local dev server
  web/            React mobile-first client
packages/
  shared/         Shared contracts, schemas, enums, constants
infrastructure/   AWS CDK stack
docs/adr/         Architecture decision records
```

## Core gameplay flow

1. The organiser creates a room and receives organiser/player capability tokens.
2. Players join with unique display names.
3. The organiser starts the round.
4. Each player fetches only their private assignment.
5. The organiser checks suspected players one at a time.
6. The game completes automatically when every spy has been identified.
7. The organiser can restart the room with a new round.

## HTTP API summary

- `POST /rooms`
- `GET /rooms/{roomId}/public`
- `POST /rooms/{roomId}/players`
- `GET /rooms/{roomId}/state`
- `GET /rooms/{roomId}/me`
- `PATCH /rooms/{roomId}/settings`
- `POST /rooms/{roomId}/start`
- `POST /rooms/{roomId}/players/{playerId}/check`
- `POST /rooms/{roomId}/end`
- `POST /rooms/{roomId}/restart`
- `POST /rooms/{roomId}/close`
- `POST /rooms/{roomId}/websocket-token`
- `POST /rooms/{roomId}/leave`

## WebSocket events

Events use a versioned envelope and currently include `PLAYER_JOINED`, `PLAYER_LEFT`, `PLAYER_CONNECTION_CHANGED`, `GAME_STARTED`, `ASSIGNMENT_READY`, `PLAYER_CHECKED`, `GAME_COMPLETED`, `GAME_ENDED`, `GAME_RESTARTED`, and `ROOM_CLOSED`.

## DynamoDB design

- `PK = ROOM#{roomId}`, `SK = META`
- `PK = ROOM#{roomId}`, `SK = PLAYER#{playerId}`
- `PK = ROOM#{roomId}`, `SK = ROUND#{roundId}`
- `PK = ROOM#{roomId}`, `SK = ROUND#{roundId}#ASSIGNMENT#{playerId}`
- `PK = ROOM#{roomId}`, `SK = CONNECTION#{connectionId}`
- `PK = CONNECTION#{connectionId}`, `SK = META`

Rooms expire after 24 hours of inactivity with a 7-day hard maximum lifetime.

## Security model

- Capability tokens are random, server-generated, and hashed before persistence.
- Room URLs never contain organiser or player tokens.
- Private assignments are fetched only through player-authorised endpoints.
- Public state never exposes token hashes, secret words during play, or the complete spy list before completion.
- WebSocket auth uses short-lived signed connection tokens.

## Local setup

```bash
npm install
cp .env.example .env
npm run dev
```

The web client runs on Vite and proxies `/api` to the local API server. To use DynamoDB Local instead of the in-memory repository, start DynamoDB Local and set `REPOSITORY_DRIVER=dynamodb` plus `DYNAMODB_ENDPOINT`.

## Testing and quality

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
npm run infra:synth
```

## Deployment

1. Install dependencies with `npm install`.
2. Build the repository with `npm run build`.
3. Provide AWS credentials and a strong `WEBSOCKET_TOKEN_SECRET`.
4. Run `npm run infra:deploy`.
5. Point the web app at the deployed HTTP and WebSocket endpoints using the Vite environment variables.

## Current limitations

- The organiser manually reveals suspected players; there is no in-app voting workflow.
- The local development server uses a lightweight in-process WebSocket broadcaster.
- Restart currently keeps the configured manual word and generates a fresh random built-in word when built-in mode is active.

## Future improvements

- Persist idempotency keys for client retries.
- Add category-based word lists.
- Add richer frontend test coverage and offline UX polish.
