import type { ThreeEvent } from '@react-three/fiber';

export type Point = [number, number, number];

export const UNIT_X = Math.sqrt(3) / 2;
export const TOP = 0.2; // height of the tile surface

/** Ignore clicks that were really camera drags. */
export const onPick = (handler: () => void) => (e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation();
  if (e.delta <= 6) handler();
};

export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
