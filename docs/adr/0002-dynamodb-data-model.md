# ADR 0002: DynamoDB room-scoped data model

## Status

Accepted

## Context

The game needs room-scoped reads, private assignments, checked-player history, and transient WebSocket connection tracking without scans.

## Decision

Use one DynamoDB table with composite keys. Room metadata, player records, rounds, assignments, and room-scoped connection records all live under `PK = ROOM#{roomId}`. A second connection lookup item with `PK = CONNECTION#{connectionId}` supports disconnect handling without scans. TTL is applied with `ttlEpoch` and rooms are also checked against `expiresAt` in application logic because DynamoDB TTL deletion is asynchronous.
