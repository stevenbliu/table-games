import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { TableState } from './types';

type Ack = { ok: boolean; error: string | null };
const TIMEOUT_MS = 8000;

/** Live connection to one game table. The server sends the full state on every change. */
export function useGameTable(gameId: string, token: string) {
  const socketRef = useRef<Socket | null>(null);
  const [table, setTable] = useState<TableState | null>(null);
  const [connected, setConnected] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTable(null);
    setMissing(null);
    const socket = io(`${import.meta.env.VITE_API_URL}/game`, {
      transports: ['websocket', 'polling'],
      forceNew: true,
      auth: { token },
    });
    socketRef.current = socket;

    // Also runs after a reconnect, which restores the seat.
    socket.on('connect', () => {
      setConnected(true);
      socket.timeout(TIMEOUT_MS).emit('watch', { game_id: gameId }, (err: Error | null, ack?: Ack) => {
        if (!err && ack && !ack.ok) setMissing(ack.error);
      });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('state', (next: TableState) => {
      if (next.id === gameId) setTable(next);
    });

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
    (event: string, data: Record<string, unknown> = {}) =>
      new Promise<boolean>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          setError('Reconnecting. Try again in a moment.');
          resolve(false);
          return;
        }
        socket
          .timeout(TIMEOUT_MS)
          .emit(event, { ...data, game_id: gameId }, (err: Error | null, ack?: Ack) => {
            const ok = !err && !!ack?.ok;
            setError(ok ? null : (ack?.error ?? 'The server did not answer'));
            resolve(ok);
          });
      }),
    [gameId]
  );

  return { table, connected, missing, error, send };
}
