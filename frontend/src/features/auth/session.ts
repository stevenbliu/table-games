// Keeps the login across reloads. Only the token is trusted by the server; the
// rest is for display.
import { jwtDecode } from 'jwt-decode';

const KEY = 'session';

export interface Session {
  token: string;
  userId: string;
  username: string;
  isGuest: boolean;
}

export function loadSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
    if (!session?.token || !session.userId || !session.username) return null;
    const { exp } = jwtDecode<{ exp?: number }>(session.token);
    if (!exp || exp * 1000 <= Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is unavailable (private mode): the login lasts until reload.
  }
}
