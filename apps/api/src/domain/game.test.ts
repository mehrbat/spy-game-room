import {
  buildAssignments,
  isGameComplete,
  normalizeDisplayName,
  selectSpyIds,
  validateGameCanStart,
} from './game.js';

describe('game domain', () => {
  it('normalises display names for uniqueness checks', () => {
    expect(normalizeDisplayName('  Alice  ')).toBe('alice');
  });

  it('selects unique spy ids', () => {
    const spyIds = selectSpyIds(['a', 'b', 'c', 'd'], 2);
    expect(new Set(spyIds).size).toBe(2);
    expect(spyIds.every((id) => ['a', 'b', 'c', 'd'].includes(id))).toBe(true);
  });

  it('assigns the secret word only to civilians', () => {
    const assignments = buildAssignments(['a', 'b', 'c'], ['b'], 'Aurora');
    expect(assignments.find((entry) => entry.playerId === 'b')).toEqual({
      playerId: 'b',
      role: 'SPY',
    });
    expect(
      assignments
        .filter((entry) => entry.role === 'CIVILIAN')
        .every((entry) => entry.secretWord === 'Aurora'),
    ).toBe(true);
  });

  it('detects when all spies have been checked', () => {
    expect(
      isGameComplete(
        ['a', 'c'],
        [
          {
            playerId: 'a',
            displayName: 'Alice',
            isSpy: true,
            checkedAt: new Date().toISOString(),
          },
          {
            playerId: 'c',
            displayName: 'Cara',
            isSpy: true,
            checkedAt: new Date().toISOString(),
          },
        ],
      ),
    ).toBe(true);
  });

  it('rejects invalid spy counts at game start', () => {
    expect(() =>
      validateGameCanStart(3, {
        spyCount: 3,
        minPlayers: 3,
        maxPlayers: 20,
        secretWordMode: 'BUILT_IN',
      }),
    ).toThrow(/Spy count/);
  });
});
