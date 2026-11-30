const API = `${import.meta.env.VITE_API_URL}/api/games`;

export interface GameSummary {
  id: string;
  name: string;
  host_id: string | null;
  max_players: number;
  status: 'waiting' | 'playing' | 'finished';
  players: { id: string; name: string }[];
  created_at: number;
}

async function request<T>(init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API, init);
  } catch {
    throw new Error("Couldn't reach the server");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      typeof body?.detail === 'string' ? body.detail : 'Something went wrong'
    );
  }
  return body as T;
}

export const listGames = () => request<GameSummary[]>();

export const createGame = (token: string, name: string, maxPlayers: number) =>
  request<GameSummary>({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, max_players: maxPlayers }),
  });
