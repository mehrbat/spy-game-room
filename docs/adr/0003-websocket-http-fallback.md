# ADR 0003: WebSocket notifications with HTTP state refresh

## Status

Accepted

## Context

API Gateway WebSockets are ideal for low-latency room updates, but delivery is not guaranteed to be ordered or exactly-once.

## Decision

Broadcast small typed events that include `roomVersion`, never the private assignment itself. Clients treat WebSockets as a hint, then fetch the latest authorised room state and private player state over HTTP. Manual refresh remains available at all times and reconnect uses bounded exponential backoff.
