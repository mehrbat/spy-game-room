# ADR 0001: Capability-token authentication without accounts

## Status

Accepted

## Context

The first release has no user accounts, but the organiser and each player still need strong server-side authorisation.

## Decision

The backend issues random organiser and player capability tokens once, hashes them with SHA-256 before persistence, and validates the hashes on every authorised request. The organiser token never appears in the room URL. Player tokens are scoped to one room player record and are required together with the server-generated player ID.

For WebSocket connections, the browser first requests a short-lived signed WebSocket token over HTTP and then presents that token during the WebSocket handshake. This keeps the long-lived capability token out of the handshake URL while still working with API Gateway's connection model.
