import { useEffect, useState } from 'react';
import { reducedMotion } from './board/space';
import type { GameEvent, GameView, Payout, Resource } from './types';

// Milliseconds.
export const DICE_TIME = 900;
const HOUSE_TIME = 500; // a new settlement drops before its first resources
const GLOW_TIME = 300;
export const FLIGHT_TIME = 1050;
const REST_TIME = 350;

export interface Unit extends Payout {
  key: string;
  delay: number;
}

export interface Reveal {
  event: GameEvent & { payouts: Payout[] };
  step: 'waiting' | 'paying';
  units: Unit[];
  landed: number;
}

/** Fresh events worth acting out, or null to show the result at once. */
function begin(fresh: GameEvent[]): Reveal | null {
  const event = fresh[fresh.length - 1];
  // A batch means we were away; don't replay it.
  if (!event || fresh.length > 3 || document.hidden || reducedMotion()) return null;
  if (event.kind !== 'rolled' && event.kind !== 'built') return null;
  if (event.kind === 'built' && event.payouts.length === 0) return null;
  const singles = event.payouts.flatMap((p) => Array.from({ length: p.n }, () => p));
  const gap = Math.min(110, 800 / Math.max(1, singles.length));
  const units = singles.map((p, i) => ({
    ...p,
    n: 1,
    key: `${event.n}-${i}`,
    delay: GLOW_TIME + i * gap,
  }));
  return { event, step: 'waiting', units, landed: 0 };
}

/**
 * Plays out dice payouts. The game state is already final: this only says how
 * much of it to hold back from the screen. Anything new that happens cuts it
 * short.
 */
export function useReveal(game: GameView) {
  const newest = game.log[game.log.length - 1]?.n ?? 0;
  const [seen, setSeen] = useState(newest);
  const [reveal, setReveal] = useState<Reveal | null>(null);

  // During render, so the final counts never flash up first.
  if (newest !== seen) {
    setSeen(newest);
    setReveal(begin(game.log.filter((e) => e.n > seen)));
  }

  const id = reveal?.event.n;
  useEffect(() => {
    if (!reveal) return;
    const change = (next: (r: Reveal) => Reveal | null) =>
      setReveal((r) => (r && r.event.n === id ? next(r) : r));
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, next: (r: Reveal) => Reveal | null) =>
      timers.push(setTimeout(() => change(next), ms));

    const start = reveal.event.kind === 'rolled' ? DICE_TIME : HOUSE_TIME;
    at(start, (r) => ({ ...r, step: 'paying' }));
    reveal.units.forEach((unit, i) =>
      at(start + unit.delay + FLIGHT_TIME, (r) => ({ ...r, landed: i + 1 }))
    );
    const lastDelay = reveal.units.length ? reveal.units[reveal.units.length - 1].delay + FLIGHT_TIME : 600;
    at(start + lastDelay + REST_TIME, () => null);

    // Timers stall in a hidden tab, so finish straight away.
    const onHide = () => document.hidden && change(() => null);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', onHide);
    };
    // Restart only for a new event, not as cards land.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const pending = reveal ? reveal.units.slice(reveal.landed) : [];
  return {
    reveal,
    rolling: reveal?.event.kind === 'rolled' && reveal.step === 'waiting',
    paying: reveal?.step === 'paying',
    /** Cards still on their way to a player (of one kind, if given). */
    held: (seat: number | null, resource?: Resource) =>
      pending.filter(
        (u) => (seat === null || u.seat === seat) && (!resource || u.resource === resource)
      ).length,
  };
}
