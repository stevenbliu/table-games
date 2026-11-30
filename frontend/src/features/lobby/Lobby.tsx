import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../app/hooks';
import ChatPanel from '../game/ChatPanel';
import RoomList from './components/RoomList/RoomList';
import { useLobby, type NewGame } from './useLobby';
import styles from './Lobby.module.css';

type Filter = 'all' | 'open' | 'mine';

const Lobby: React.FC = () => {
  const navigate = useNavigate();
  const token = useAppSelector((state) => state.auth.token)!;
  const userId = useAppSelector((state) => state.auth.userId);
  const { games, online, chat, connected, error, create, say } = useLobby(token);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [isPrivate, setIsPrivate] = useState(false);
  const [bots, setBots] = useState(3);
  const [filter, setFilter] = useState<Filter>('all');

  const open = async (game: NewGame) => {
    setBusy(true);
    const id = await create(game);
    setBusy(false);
    if (id) navigate(`/catan/${id}`);
  };

  const mine = (g: { players: { id: string }[] }) => g.players.some((p) => p.id === userId);
  const shown = (games ?? []).filter((g) => {
    if (filter === 'mine') return mine(g);
    if (filter === 'open') return g.status === 'waiting' && g.players.length < g.max_players;
    return true;
  });

  return (
    <div className={styles.lobby}>
      <section className={styles.main}>
        <header className={styles.header}>
          <h2>Lobby</h2>
          <span className={styles.online}>{connected ? `${online} online` : 'Connecting...'}</span>
        </header>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        <div className={styles.starters}>
          <form
            className={styles.card}
            onSubmit={(e) => {
              e.preventDefault();
              open({ max_players: bots + 1, solo: true, name: 'Solo game' });
            }}
          >
            <h3>Play solo</h3>
            <p>Start right away against computer players.</p>
            <div className={styles.fields}>
              <select
                aria-label="Number of bots"
                value={bots}
                onChange={(e) => setBots(Number(e.target.value))}
              >
                <option value={1}>1 bot</option>
                <option value={2}>2 bots</option>
                <option value={3}>3 bots</option>
              </select>
              <button type="submit" disabled={busy || !connected}>
                Play now
              </button>
            </div>
          </form>

          <form
            className={styles.card}
            onSubmit={(e) => {
              e.preventDefault();
              open({ name, max_players: maxPlayers, private: isPrivate });
            }}
          >
            <h3>Create a game</h3>
            <div className={styles.fields}>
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
            </div>
            <div className={styles.fields}>
              <label>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                />{' '}
                Private (invite by link)
              </label>
              <button type="submit" disabled={busy || !connected}>
                Create game
              </button>
            </div>
          </form>
        </div>

        <div className={styles.filters} role="group" aria-label="Filter games">
          {(
            [
              ['all', 'All games'],
              ['open', 'Open seats'],
              ['mine', 'My games'],
            ] as [Filter, string][]
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {text}
            </button>
          ))}
        </div>

        {games === null ? (
          <p className={styles.empty}>Loading games...</p>
        ) : shown.length > 0 ? (
          <RoomList games={shown} userId={userId} onOpen={(id) => navigate(`/catan/${id}`)} />
        ) : (
          <p className={styles.empty}>
            {filter === 'all' ? 'No games yet. Create one, or play solo.' : 'No games match.'}
          </p>
        )}
      </section>

      <aside className={styles.side}>
        <h3>Lobby chat</h3>
        <ChatPanel messages={chat} onSend={say} />
      </aside>
    </div>
  );
};

export default Lobby;
