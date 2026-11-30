import Board3D from './board/Board3D';
import type { GameView } from './types';
import position from './showcase.json';

/** A slowly turning mid-game board, for decoration. */
export default function Showcase() {
  return <Board3D game={position as unknown as GameView} showcase />;
}
