import crypto from 'node:crypto';
import type {
  CheckedPlayerResult,
  GameSettings,
  PlayerRole,
} from '@spy-game-room/shared';
import { DEFAULT_MIN_PLAYERS } from '@spy-game-room/shared';
import { AppError } from '../errors.js';
import { builtInWords } from './wordList.js';

export type Assignment = {
  playerId: string;
  role: PlayerRole;
  secretWord?: string;
};

export function normalizeDisplayName(displayName: string): string {
  return displayName.trim().toLocaleLowerCase();
}

export function validateGameCanStart(
  playerCount: number,
  settings: GameSettings,
): void {
  const minPlayers = settings.minPlayers ?? DEFAULT_MIN_PLAYERS;

  if (playerCount < minPlayers) {
    throw new AppError(
      409,
      'INVALID_GAME_CONFIGURATION',
      `At least ${minPlayers} active players are required.`,
    );
  }

  if (settings.spyCount >= playerCount) {
    throw new AppError(
      409,
      'INVALID_GAME_CONFIGURATION',
      'Spy count must be at least 1 and lower than the number of active players.',
    );
  }
}

export function pickSecretWord(
  settings: GameSettings,
  availableWords: readonly string[] = builtInWords,
): string {
  if (settings.secretWordMode === 'MANUAL') {
    return settings.secretWord!.trim();
  }

  const index = crypto.randomInt(0, availableWords.length);
  return availableWords[index] ?? availableWords[0] ?? 'Aurora';
}

export function selectSpyIds(playerIds: string[], spyCount: number): string[] {
  const copy = [...playerIds];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(0, index + 1);
    [copy[index], copy[swapIndex]] = [copy[swapIndex]!, copy[index]!];
  }
  return copy.slice(0, spyCount);
}

export function buildAssignments(
  playerIds: string[],
  spyIds: string[],
  secretWord: string,
): Assignment[] {
  const spySet = new Set(spyIds);
  return playerIds.map((playerId) => {
    if (spySet.has(playerId)) {
      return { playerId, role: 'SPY' };
    }

    return { playerId, role: 'CIVILIAN', secretWord };
  });
}

export function isGameComplete(
  spyIds: string[],
  checkedResults: CheckedPlayerResult[],
): boolean {
  const foundSpies = new Set(
    checkedResults
      .filter((result) => result.isSpy)
      .map((result) => result.playerId),
  );
  return spyIds.every((spyId) => foundSpies.has(spyId));
}
