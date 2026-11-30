import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { openGameSocket, request, type ChatEntry } from '../gameSocket';
import type { TableState } from './types';

/** Live connection to one game table. The server sends the full state on every change. */
export function useGameTable(gameId: string, token: string) {
  const socketRef = useRef<Socket | null>(null);
  const [table, setTable] = useState<TableState | null>(null);
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [connected, setConnected] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTable(null);
    setChat([]);
    setMissing(null);
    const socket = openGameSocket(token);
    socketRef.current = socket;

    // Also runs after a reconnect, which restores the seat.
    socket.on('connect', async () => {
      setConnected(true);
      const ack = await request(socket, 'watch', { game_id: gameId });
      if (!ack.ok && socket.connected) setMissing(ack.error);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('state', (next: TableState) => {
      if (next.id === gameId) setTable(next);
    });
    socket.on('closed', ({ id }: { id: string }) => {
      if (id === gameId) setMissing('This game was closed');
    });
    socket.on('chat_history', (history: ChatEntry[]) => setChat(history));
    socket.on('chat', (message: ChatEntry) => setChat((prev) => [...prev, message].slice(-100)));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [gameId, token]);

  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(id);
  }, [error]);

  const send = useCallback(
    async (event: string, data: Record<string, unknown> = {}) => {
      const ack = await request(socketRef.current, event, { ...data, game_id: gameId });
      setError(ack.ok ? null : ack.error);
      return ack.ok;
    },
    [gameId]
  );

  return { table, chat, connected, missing, error, send };
}
