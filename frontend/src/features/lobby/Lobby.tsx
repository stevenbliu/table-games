import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../app/hooks';
import RoomList from './components/RoomList/RoomList';
import { createGame, listGames, type GameSummary } from './lobbyApi';
import styles from './Lobby.module.css';

const POLL_INTERVAL_MS = 4000;

const Lobby: React.FC = () => {
  const navigate = useNavigate();
  const token = useAppSelector((state) => state.auth.token);
  const userId = useAppSelector((state) => state.auth.userId);
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(4);

  const refresh = useCallback(async () => {
    try {
      setGames(await listGames());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      const game = await createGame(token!, name, maxPlayers);
      navigate(`/catan/${game.id}`);
    } catch (e) {
      setError((e as Error).message);
      setCreating(false);
    }
  };

  return (
    <div className={styles.lobbyContainer}>
      <div className={styles.lobbyHeader}>
        <h2>Lobby</h2>
        <button type="button" onClick={refresh} className={styles.refreshButton}>
          ⟲ Refresh
        </button>
      </div>

      <form className={styles.createForm} onSubmit={handleCreate}>
        <input
          aria-label="Game name"
          placeholder="Game name (optional)"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          aria-label="Players"
          value={maxPlayers}
          onChange={(e) => setMaxPlayers(Number(e.target.value))}
        >
          <option value={2}>2 players</option>
          <option value={3}>Up to 3 players</option>
          <option value={4}>Up to 4 players</option>
        </select>
        <button type="submit" disabled={creating}>
          {creating ? 'Creating...' : 'Create game'}
        </button>
      </form>

      {error && <div className={styles.error} role="alert">{error}</div>}

      <div className={styles.roomListContainer}>
        {games === null ? (
          !error && <div className={styles.noGames}>Loading games...</div>
        ) : games.length > 0 ? (
          <RoomList
            games={games}
            userId={userId}
            onOpen={(id) => navigate(`/catan/${id}`)}
          />
        ) : (
          <div className={styles.noGames}>No open games. Create one!</div>
        )}
      </div>
    </div>
  );
};

export default Lobby;
