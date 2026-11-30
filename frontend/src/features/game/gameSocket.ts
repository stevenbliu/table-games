import { io, type Socket } from 'socket.io-client';

const TIMEOUT_MS = 8000;

export interface Ack {
  ok: boolean;
  error: string | null;
  game_id?: string;
}

export interface ChatEntry {
  user_id: string;
  name: string;
  text: string;
  at: number; // seconds
}

export const openGameSocket = (token: string): Socket =>
  io(`${import.meta.env.VITE_API_URL}/game`, {
    transports: ['websocket', 'polling'],
    forceNew: true,
    auth: { token },
  });

/** Send an event and wait for the server's answer. Never rejects. */
export async function request(
  socket: Socket | null,
  event: string,
  data: Record<string, unknown>
): Promise<Ack> {
  if (!socket?.connected) return { ok: false, error: 'Reconnecting. Try again in a moment.' };
  try {
    return (await socket.timeout(TIMEOUT_MS).emitWithAck(event, data)) as Ack;
  } catch {
    return { ok: false, error: 'The server did not answer' };
  }
}
