import React from 'react';
import styles from './RoomList.module.css';
import type { GameSummary } from '../../useLobby';

type RoomListProps = {
  games: GameSummary[];
  userId: string | null;
  onOpen: (gameId: string) => void;
};

const STATUS = { waiting: 'Waiting', playing: 'In progress', finished: 'Finished' };

function label(game: GameSummary, userId: string | null) {
  if (game.status === 'finished') return 'View';
  if (game.players.some((p) => p.id === userId)) return 'Return';
  if (game.status === 'playing') return 'Watch';
  return game.players.length >= game.max_players ? 'Full' : 'Join';
}

const RoomList: React.FC<RoomListProps> = ({ games, userId, onOpen }) => (
  <ul className={styles.rooms}>
    {games.map((game) => {
      const action = label(game, userId);
      return (
        <li key={game.id} className={styles.room}>
          <div className={styles.info}>
            <b>
              {game.name}
              {game.private && ' (private)'}
            </b>
            <span>{game.players.map((p) => p.name).join(', ')}</span>
          </div>
          <span className={styles[game.status]}>
            {STATUS[game.status]} · {game.players.length}/{game.max_players}
          </span>
          <button type="button" onClick={() => onOpen(game.id)} disabled={action === 'Full'}>
            {action}
          </button>
        </li>
      );
    })}
  </ul>
);

export default RoomList;
