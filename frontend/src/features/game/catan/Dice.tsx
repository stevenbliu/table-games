import { useRef, type CSSProperties } from 'react';
import styles from './dice.module.css';

// Which cells of a 3x3 grid hold a pip.
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// Turns that bring each face to the front.
const TURN: Record<number, [number, number]> = {
  1: [0, 0],
  2: [0, -90],
  3: [-90, 0],
  4: [90, 0],
  5: [0, 90],
  6: [0, 180],
};

function Die({ value, spins }: { value: number; spins: number }) {
  const [x, y] = TURN[value];
  const turn = { '--x': `${x + spins * 360}deg`, '--y': `${y + spins * 720}deg` } as CSSProperties;
  return (
    <span className={styles.scene}>
      <span className={styles.cube} style={turn}>
        {[1, 2, 3, 4, 5, 6].map((face) => (
          <span key={face} className={`${styles.face} ${styles[`f${face}`]}`}>
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} data-on={PIPS[face].includes(i)} />
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}

/** `roll` identifies the throw, so the same numbers twice still tumble. */
export default function Dice({ values, roll }: { values: [number, number]; roll: number }) {
  const spins = useRef({ roll, count: 1 });
  if (spins.current.roll !== roll) {
    spins.current = { roll, count: spins.current.count + 1 };
  }
  const total = values[0] + values[1];
  return (
    <span className={styles.dice} role="img" aria-label={`Rolled ${total}`}>
      <Die value={values[0]} spins={spins.current.count} />
      <Die value={values[1]} spins={-spins.current.count} />
      <b>{total}</b>
    </span>
  );
}
