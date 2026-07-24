import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  ConnectionStatus,
  RoomSummary,
  PlayerMe,
  UpdateSettingsRequest,
} from '@spy-game-room/shared';
import { gameSettingsSchema } from '@spy-game-room/shared';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { AssignmentPanel } from './components/AssignmentPanel.js';
import { ApiClient, type Credentials } from './lib/api.js';
import {
  clearRoomCredentials,
  loadRoomCredentials,
  saveRoomCredentials,
} from './lib/storage.js';

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/create" element={<CreateRoomPage />} />
      <Route path="/rooms/:roomId" element={<RoomPage />} />
    </Routes>
  );
}

function HomePage() {
  return (
    <main className="page page--centered">
      <section className="card hero-card">
        <p className="eyebrow">Mobile-first party game</p>
        <h1>Spy</h1>
        <p>
          Create a private room, hand every player a secret assignment, and let
          the organiser reveal suspected spies one at a time.
        </p>
        <Link className="button" to="/create">
          Create room
        </Link>
      </section>
    </main>
  );
}

function CreateRoomPage() {
  const navigate = useNavigate();
  const api = useMemo(() => new ApiClient(), []);
  const [displayName, setDisplayName] = useState('');
  const [roomName, setRoomName] = useState('');
  const [spyCount, setSpyCount] = useState(1);
  const [minPlayers, setMinPlayers] = useState(3);
  const [secretWordMode, setSecretWordMode] = useState<'BUILT_IN' | 'MANUAL'>(
    'BUILT_IN',
  );
  const [secretWord, setSecretWord] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(undefined);

    try {
      const settings = gameSettingsSchema.parse({
        roomName: roomName || undefined,
        spyCount,
        minPlayers,
        maxPlayers: 20,
        secretWordMode,
        secretWord: secretWordMode === 'MANUAL' ? secretWord : undefined,
      });
      const response = await api.createRoom({ displayName, settings });
      saveRoomCredentials(response.room.roomId, {
        playerId: response.playerId,
        playerToken: response.playerToken,
        organiserToken: response.organiserToken,
      });
      navigate(response.room.sharePath);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to create the room.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page">
      <section className="card">
        <h1>Create room</h1>
        <form className="stack" onSubmit={handleSubmit}>
          <label>
            Your display name
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              required
              minLength={2}
              maxLength={24}
            />
          </label>
          <label>
            Room name (optional)
            <input
              value={roomName}
              onChange={(event) => setRoomName(event.target.value)}
              maxLength={40}
            />
          </label>
          <label>
            Number of spies
            <input
              type="number"
              min={1}
              max={19}
              value={spyCount}
              onChange={(event) => setSpyCount(Number(event.target.value))}
            />
          </label>
          <label>
            Minimum players
            <input
              type="number"
              min={3}
              max={20}
              value={minPlayers}
              onChange={(event) => setMinPlayers(Number(event.target.value))}
            />
          </label>
          <label>
            Secret word mode
            <select
              value={secretWordMode}
              onChange={(event) =>
                setSecretWordMode(event.target.value as 'BUILT_IN' | 'MANUAL')
              }
            >
              <option value="BUILT_IN">Random built-in word</option>
              <option value="MANUAL">Manual word</option>
            </select>
          </label>
          {secretWordMode === 'MANUAL' ? (
            <label>
              Secret word
              <input
                value={secretWord}
                onChange={(event) => setSecretWord(event.target.value)}
                minLength={2}
                maxLength={32}
                required
              />
            </label>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create room'}
          </button>
        </form>
      </section>
    </main>
  );
}

function RoomPage() {
  const { roomId = '' } = useParams();
  const api = useMemo(() => new ApiClient(), []);
  const [room, setRoom] = useState<RoomSummary>();
  const [me, setMe] = useState<PlayerMe>();
  const [joinName, setJoinName] = useState('');
  const [error, setError] = useState<string>();
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('CONNECTING');
  const [revealed, setRevealed] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<UpdateSettingsRequest>();
  const reconnectTimer = useRef<number | undefined>(undefined);
  const wsRef = useRef<WebSocket | undefined>(undefined);

  const credentials = loadRoomCredentials(roomId);

  const refreshPublic = useCallback(async () => {
    const response = await api.getPublicRoom(roomId);
    setRoom(response.room);
  }, [api, roomId]);

  const refreshPrivate = useCallback(
    async (activeCredentials: Credentials) => {
      const [stateResponse, meResponse] = await Promise.all([
        api.getState(roomId, activeCredentials),
        api.getMe(roomId, activeCredentials),
      ]);
      setRoom(stateResponse.room);
      setMe(meResponse.me);
    },
    [api, roomId],
  );

  useEffect(() => {
    void (async () => {
      try {
        if (credentials) {
          await refreshPrivate(credentials);
        } else {
          await refreshPublic();
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Unable to load the room.',
        );
      }
    })();
  }, [credentials, refreshPrivate, refreshPublic]);

  useEffect(() => {
    if (!credentials || !room || room.status === 'CLOSED') {
      setConnectionStatus('OFFLINE');
      return;
    }
    const activeCredentials: Credentials = credentials;
    const currentRoom: RoomSummary = room;

    let attempts = 0;
    let cancelled = false;

    async function connect() {
      setConnectionStatus(attempts === 0 ? 'CONNECTING' : 'RECONNECTING');
      try {
        const { token } = await api.createWebSocketToken(
          roomId,
          activeCredentials,
        );
        const base =
          import.meta.env.VITE_WS_BASE_URL ??
          `${window.location.origin.replace(/^http/, 'ws')}/ws`;
        const socket = new WebSocket(
          `${base}?token=${encodeURIComponent(token)}`,
        );
        wsRef.current = socket;

        socket.addEventListener('open', () => {
          attempts = 0;
          setConnectionStatus('CONNECTED');
        });

        socket.addEventListener('message', (event) => {
          const payload = JSON.parse(event.data) as { roomVersion: number };
          if (payload.roomVersion >= currentRoom.roomVersion) {
            void refreshPrivate(activeCredentials);
          }
        });

        socket.addEventListener('close', () => {
          if (cancelled || currentRoom.status === 'CLOSED') {
            setConnectionStatus('OFFLINE');
            return;
          }
          attempts += 1;
          setConnectionStatus('RECONNECTING');
          reconnectTimer.current = window.setTimeout(
            () => {
              void connect();
            },
            Math.min(1000 * 2 ** attempts, 8000),
          );
        });
      } catch {
        setConnectionStatus('OFFLINE');
      }
    }

    void connect();

    return () => {
      cancelled = true;
      wsRef.current?.close();
      if (reconnectTimer.current) {
        window.clearTimeout(reconnectTimer.current);
      }
    };
  }, [api, credentials, refreshPrivate, room, roomId]);

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    try {
      const response = await api.joinRoom(roomId, { displayName: joinName });
      saveRoomCredentials(roomId, {
        playerId: response.playerId,
        playerToken: response.playerToken,
      });
      await refreshPrivate({
        playerId: response.playerId,
        playerToken: response.playerToken,
      });
    } catch (joinError) {
      setError(
        joinError instanceof Error
          ? joinError.message
          : 'Unable to join the room.',
      );
    }
  }

  async function handleRefresh() {
    setError(undefined);
    try {
      if (credentials) {
        await refreshPrivate(credentials);
      } else {
        await refreshPublic();
      }
    } catch (refreshError) {
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : 'Unable to refresh the room.',
      );
    }
  }

  async function handleSettingsSave() {
    if (!credentials?.organiserToken || !settingsDraft) {
      return;
    }
    try {
      const response = await api.updateSettings(
        roomId,
        credentials.organiserToken,
        settingsDraft,
      );
      setRoom(response.room);
      setSettingsDraft(undefined);
    } catch (settingsError) {
      setError(
        settingsError instanceof Error
          ? settingsError.message
          : 'Unable to update settings.',
      );
    }
  }

  async function handleStart() {
    if (!credentials?.organiserToken) {
      return;
    }
    try {
      const response = await api.startGame(roomId, credentials.organiserToken);
      setRoom(response.room);
      await refreshPrivate(credentials);
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : 'Unable to start the game.',
      );
    }
  }

  async function handleCheck(targetPlayerId: string) {
    if (!credentials?.organiserToken) {
      return;
    }
    if (!window.confirm('Reveal whether this player is a spy?')) {
      return;
    }
    try {
      const response = await api.checkPlayer(
        roomId,
        credentials.organiserToken,
        targetPlayerId,
      );
      setRoom(response.room);
      await refreshPrivate(credentials);
    } catch (checkError) {
      setError(
        checkError instanceof Error
          ? checkError.message
          : 'Unable to check that player.',
      );
    }
  }

  async function handleEnd() {
    if (!credentials?.organiserToken) {
      return;
    }
    const response = await api.endGame(roomId, credentials.organiserToken);
    setRoom(response.room);
    await refreshPrivate(credentials);
  }

  async function handleRestart() {
    if (!credentials?.organiserToken) {
      return;
    }
    const response = await api.restartGame(roomId, credentials.organiserToken);
    setRoom(response.room);
    await refreshPrivate(credentials);
  }

  async function handleClose() {
    if (!credentials?.organiserToken) {
      return;
    }
    const response = await api.closeRoom(roomId, credentials.organiserToken);
    setRoom(response.room);
  }

  async function handleLeave() {
    if (credentials) {
      await api.leaveRoom(roomId, credentials);
    }
    clearRoomCredentials(roomId);
    window.location.reload();
  }

  const isOrganiser = Boolean(me?.isOrganiser && credentials?.organiserToken);

  return (
    <main className="page">
      <section className="card stack">
        <div className="room-header">
          <div>
            <p className="eyebrow">Room</p>
            <h1>{room?.roomName ?? roomId}</h1>
            <p>Status: {room?.status ?? 'Loading…'}</p>
          </div>
          <StatusBadge status={connectionStatus} />
        </div>
        <div className="button-row">
          <button
            className="button button--secondary"
            type="button"
            onClick={handleRefresh}
          >
            Refresh game state
          </button>
          <button
            className="button button--ghost"
            type="button"
            onClick={() => navigator.clipboard.writeText(window.location.href)}
          >
            Copy link
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </section>

      {!credentials && room?.status === 'LOBBY' ? (
        <section className="card">
          <h2>Join room</h2>
          <form className="stack" onSubmit={handleJoin}>
            <label>
              Display name
              <input
                value={joinName}
                onChange={(event) => setJoinName(event.target.value)}
                required
                minLength={2}
                maxLength={24}
              />
            </label>
            <button className="button" type="submit">
              Join room
            </button>
          </form>
        </section>
      ) : null}

      {room ? (
        <>
          <section className="card stack">
            <h2>Players</h2>
            <ul className="player-list">
              {room.players.map((player) => (
                <li key={player.playerId} className="player-row">
                  <span>
                    {player.displayName}
                    {player.isOrganiser ? ' · Organiser' : ''}
                    {player.joinStatus === 'LEFT' ? ' · Left' : ''}
                  </span>
                  <span>{player.checkedStatus.replace(/_/g, ' ')}</span>
                  {isOrganiser &&
                  room.status === 'IN_PROGRESS' &&
                  player.joinStatus === 'ACTIVE' ? (
                    <button
                      className="button button--secondary"
                      type="button"
                      onClick={() => void handleCheck(player.playerId)}
                    >
                      Check player
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          {me?.assignment ? (
            <AssignmentPanel
              assignment={me.assignment}
              revealed={revealed}
              onRevealToggle={() => setRevealed((value) => !value)}
            />
          ) : null}

          {isOrganiser ? (
            <section className="card stack">
              <h2>Organiser controls</h2>
              {room.status === 'LOBBY' ? (
                <>
                  <label>
                    Number of spies
                    <input
                      type="number"
                      min={1}
                      max={19}
                      defaultValue={room.settings.spyCount}
                      onChange={(event) =>
                        setSettingsDraft((draft) => ({
                          ...draft,
                          spyCount: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                  <label>
                    Minimum players
                    <input
                      type="number"
                      min={3}
                      max={20}
                      defaultValue={room.settings.minPlayers}
                      onChange={(event) =>
                        setSettingsDraft((draft) => ({
                          ...draft,
                          minPlayers: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                  <div className="button-row">
                    <button
                      className="button button--secondary"
                      type="button"
                      onClick={() => void handleSettingsSave()}
                    >
                      Save settings
                    </button>
                    <button
                      className="button"
                      type="button"
                      onClick={() => void handleStart()}
                    >
                      Start game
                    </button>
                    <button
                      className="button button--ghost"
                      type="button"
                      onClick={() => void handleClose()}
                    >
                      Close room
                    </button>
                  </div>
                </>
              ) : null}
              {room.status === 'IN_PROGRESS' ? (
                <div className="button-row">
                  <button
                    className="button button--ghost"
                    type="button"
                    onClick={() => void handleEnd()}
                  >
                    End game
                  </button>
                </div>
              ) : null}
              {room.status === 'COMPLETED' ? (
                <div className="button-row">
                  <button
                    className="button"
                    type="button"
                    onClick={() => void handleRestart()}
                  >
                    Restart game
                  </button>
                  <button
                    className="button button--ghost"
                    type="button"
                    onClick={() => void handleClose()}
                  >
                    Close room
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          {room.status === 'COMPLETED' && room.completedResult ? (
            <section className="card stack">
              <h2>Game completed</h2>
              <p>
                Secret word: <strong>{room.completedResult.secretWord}</strong>
              </p>
              <p>
                Spies:{' '}
                {room.completedResult.spies
                  .map((spy) => spy.displayName)
                  .join(', ')}
              </p>
            </section>
          ) : null}

          <section className="card stack">
            <h2>Checked players</h2>
            {room.checkedHistory.length === 0 ? <p>No checks yet.</p> : null}
            <ul className="player-list">
              {room.checkedHistory.map((entry) => (
                <li
                  key={`${entry.playerId}:${entry.checkedAt}`}
                  className="player-row"
                >
                  <span>{entry.displayName}</span>
                  <span>{entry.isSpy ? 'Spy' : 'Not a spy'}</span>
                </li>
              ))}
            </ul>
            {credentials ? (
              <button
                className="button button--ghost"
                type="button"
                onClick={() => void handleLeave()}
              >
                Leave room
              </button>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}

function StatusBadge({ status }: { status: ConnectionStatus }) {
  const label =
    status === 'CONNECTED'
      ? 'Connected'
      : status === 'CONNECTING'
        ? 'Connecting'
        : status === 'RECONNECTING'
          ? 'Reconnecting'
          : 'Offline — use Refresh';
  return (
    <span className={`status-badge status-badge--${status.toLowerCase()}`}>
      {label}
    </span>
  );
}

export default App;
