import { useLayoutEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { BoardPoints } from './board/Board3D';
import { ResourceIcon } from './icons';
import type { GameView } from './types';
import { FLIGHT_TIME, type Reveal, type Unit } from './useReveal';
import styles from './catan.module.css';

interface Spot {
  x: number;
  y: number;
}

function FlyingCard({
  unit,
  color,
  mine,
  points,
}: {
  unit: Unit;
  color: string;
  mine: boolean;
  points: RefObject<BoardPoints | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const target = document.querySelector(
      mine ? `[data-hand="${unit.resource}"]` : `[data-seat="${unit.seat}"]`
    );
    if (!ref.current || !target || !points.current) return;
    const tile = points.current.tile(unit.tile);
    const house = points.current.vertex(unit.vertex);
    const box = target.getBoundingClientRect();
    const end = { x: box.left + (mine ? box.width / 2 : 24), y: box.top + box.height / 2 };
    const top = { x: house.x, y: house.y - 46 };
    const middle = { x: (top.x + end.x) / 2, y: Math.min(top.y, end.y) + Math.abs(end.y - top.y) * 0.3 - 40 };
    const frame = ({ x, y }: Spot, scale: number, offset: number, opacity = 1) => ({
      transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`,
      offset,
      opacity,
      easing: offset < 0.3 ? 'ease-out' : 'ease-in-out',
    });
    const flight = ref.current.animate(
      [
        frame(tile, 0.2, 0, 0),
        frame(top, 1, 0.24),
        frame(top, 1, 0.38),
        frame(middle, 0.95, 0.68),
        frame(end, mine ? 0.9 : 0.45, 1),
      ],
      { duration: FLIGHT_TIME, delay: unit.delay, fill: 'both' }
    );
    flight.onfinish = () => {
      if (ref.current) ref.current.style.visibility = 'hidden';
      target.animate(
        [{ boxShadow: `0 0 0 3px ${color}, 0 0 22px ${color}` }, { boxShadow: `0 0 0 0 transparent` }],
        { duration: 500, easing: 'ease-out' }
      );
    };
    return () => flight.cancel();
  }, [unit, color, mine, points]);

  return (
    <div ref={ref} className={`${styles.flyer} ${styles[unit.resource]}`} style={{ borderColor: color }}>
      <ResourceIcon resource={unit.resource} size={30} />
    </div>
  );
}

/** Cards flying from the board to whoever earned them. */
export default function Payouts({
  reveal,
  game,
  points,
}: {
  reveal: Reveal;
  game: GameView;
  points: RefObject<BoardPoints | null>;
}) {
  return createPortal(
    <div className={styles.flyers} aria-hidden="true">
      {reveal.units.map((unit) => (
        <FlyingCard
          key={unit.key}
          unit={unit}
          color={game.players[unit.seat].color}
          mine={unit.seat === game.me?.seat}
          points={points}
        />
      ))}
    </div>,
    document.body
  );
}
