export type RoomCredentials = {
  playerId: string;
  playerToken: string;
  organiserToken?: string;
};

const prefix = 'spy-game-room:';

export function loadRoomCredentials(roomId: string): RoomCredentials | null {
  const raw = localStorage.getItem(`${prefix}${roomId}`);
  return raw ? (JSON.parse(raw) as RoomCredentials) : null;
}

export function saveRoomCredentials(
  roomId: string,
  credentials: RoomCredentials,
): void {
  localStorage.setItem(`${prefix}${roomId}`, JSON.stringify(credentials));
}

export function clearRoomCredentials(roomId: string): void {
  localStorage.removeItem(`${prefix}${roomId}`);
}
