# ADR 0004: Separate public and private game state

## Status

Accepted

## Context

The organiser and players need different visibility rules, especially before the game completes.

## Decision

Public room responses expose only share-safe room metadata, player list, checked history, and completed-game results. Private player responses expose only the caller's own assignment. The organiser can reveal a single checked player's spy status through the dedicated check action, but does not receive the full spy list until the room reaches `COMPLETED`.
