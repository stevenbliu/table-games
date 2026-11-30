import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { openGameSocket, request, type ChatEntry } from '../game/gameSocket';

export interface GameSummary {
  id: string;
  name: string;
  host_id: string | null;
  max_players: number;
  private: boolean;
  status: 'waiting' | 'playing' | 'finished';
  players: { id: string; name: string; bot: boolean }[];
  created_at: number;
}

export interface NewGame {
  name?: string;
  max_players: number;
  private?: boolean;
  solo?: boolean;
}

/** Live list of games, how many people are online, and the lobby chat. */
export function useLobby(token: string) {
  const socketRef = useRef<Socket | null>(null);
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [online, setOnline] = useState(0);
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const socket = openGameSocket(token);
    socketRef.current = socket;
    socket.on('connect', async () => {
      setConnected(true);
      const ack = await request(socket, 'lobby', {});
      setError(ack.ok ? null : ack.error);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setError("Couldn't reach the server. Retrying..."));
    socket.on('lobby', (state: { online: number; games: GameSummary[] }) => {
      setGames(state.games);
      setOnline(state.online);
    });
    socket.on('chat_history', (history: ChatEntry[]) => setChat(history));
    socket.on('chat', (message: ChatEntry) => setChat((prev) => [...prev, message].slice(-100)));
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  const create = useCallback(async (game: NewGame): Promise<string | null> => {
    const ack = await request(socketRef.current, 'create', { ...game });
    setError(ack.ok ? null : ack.error);
    return ack.ok ? (ack.game_id ?? null) : null;
  }, []);

  const say = useCallback(async (text: string) => {
    const ack = await request(socketRef.current, 'chat', { text });
    setError(ack.ok ? null : ack.error);
    return ack.ok;
  }, []);

  return { games, online, chat, connected, error, create, say };
}
