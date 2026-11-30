import React from 'react';
import styles from './RoomList.module.css';
import type { GameSummary } from '../../lobbyApi';

type RoomListProps = {
  games: GameSummary[];
  userId: string | null;
  onOpen: (gameId: string) => void;
};

const STATUS = { waiting: 'Waiting', playing: 'In progress', finished: 'Finished' };

const formatTime = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function label(game: GameSummary, userId: string | null) {
  if (game.status === 'finished') return 'View';
  if (game.players.some((p) => p.id === userId)) return 'Return';
  if (game.status === 'playing') return 'Watch';
  return game.players.length >= game.max_players ? 'Full' : 'Join game';
}

const RoomList: React.FC<RoomListProps> = ({ games, userId, onOpen }) => (
  <div className={styles.roomGrid}>
    {games.map((game) => {
      const action = label(game, userId);
      return (
        <div key={game.id} className={styles.roomCard}>
          <div className={styles.roomHeader}>
            <h3 className={styles.roomName}>{game.name}</h3>
            <span className={styles.roomTime}>{formatTime(game.created_at)}</span>
          </div>

          <div className={styles.roomMeta}>
            <span className={styles.playerCount}>
              {STATUS[game.status]} · {game.players.length}/{game.max_players} players
            </span>
            <div className={styles.progressBar}>
              <div
                className={styles.progressFill}
                style={{ width: `${(game.players.length / game.max_players) * 100}%` }}
              ></div>
            </div>
          </div>

          <ul className={styles.playerList}>
            {game.players.map((player) => (
              <li key={player.id} className={styles.playerItem}>
                <span className={styles.playerName}>{player.name}</span>
              </li>
            ))}
          </ul>

          <button
            className={styles.joinButton}
            onClick={() => onOpen(game.id)}
            disabled={action === 'Full'}
          >
            {action}
          </button>
        </div>
      );
    })}
  </div>
);

export default RoomList;
