import type { GameSummary } from '../../lobby/useLobby';

export const RESOURCES = ['brick', 'wood', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Bundle = Partial<Record<Resource, number>>;
export type Card = 'knight' | 'victory' | 'roads' | 'plenty' | 'monopoly';
export type Phase = 'setup' | 'roll' | 'discard' | 'robber' | 'main' | 'over';

export interface PlayerView {
  seat: number;
  id: string;
  name: string;
  color: string;
  active: boolean;
  handCount: number;
  cardCount: number;
  knights: number;
  points: number;
  roadLength: number;
  left: { road: number; settlement: number; city: number };
}

export interface Legal {
  settlements: number[];
  cities: number[];
  roads: number[];
  robber: Record<string, number[]>;
  canBuyCard: boolean;
  canPlayCard: boolean;
}

/** What one building earned from one tile. */
export interface Payout {
  seat: number;
  resource: Resource;
  n: number;
  tile: number;
  vertex: number;
}

/** Turn 0 is the setup. `n` rises by one with every event in a game. */
export type GameEvent = { n: number; turn: number; current: number } & (
  | { kind: 'started' | 'declined'; seat: null }
  | { kind: 'first' | 'left'; seat: number }
  | { kind: 'built'; seat: number; piece: 'road' | 'settlement' | 'city'; payouts: Payout[] }
  | {
      kind: 'rolled';
      seat: number;
      dice: [number, number];
      payouts: Payout[];
      short: Resource[];
      blocked: number | null;
    }
  | { kind: 'discarded'; seat: number; count: number }
  // `resource` and `card` are only sent to those who may know.
  | { kind: 'robbed'; seat: number; tile: number; victim: number | null; resource?: Resource }
  | { kind: 'bought'; seat: number; card?: Card }
  | { kind: 'played'; seat: number; card: Card; resources?: Resource[]; resource?: Resource; count?: number }
  | { kind: 'bank_trade' | 'offered'; seat: number; give: Bundle; get: Bundle }
  | { kind: 'traded'; seat: number; partner: number; give: Bundle; get: Bundle }
  | { kind: 'award'; seat: number; award: 'road' | 'army' }
  | { kind: 'won'; seat: number; points: number }
);

export interface GameView {
  phase: Phase;
  turn: number;
  current: number;
  dice: [number, number] | null;
  tiles: { id: number; q: number; r: number; terrain: Resource | 'desert'; token: number | null }[];
  vertices: { x: number; y: number }[];
  edges: [number, number][];
  ports: { type: Resource | 'any'; edge: number }[];
  robber: number;
  buildings: { vertex: number; owner: number; kind: 'settlement' | 'city' }[];
  roads: { edge: number; owner: number }[];
  bank: Record<Resource, number>;
  deckCount: number;
  players: PlayerView[];
  me: {
    seat: number;
    hand: Record<Resource, number>;
    cards: Card[];
    newCards: Card[];
    discard: number;
    rates: Record<Resource, number>;
    legal: Legal;
  } | null;
  waitingOn: number[];
  freeRoads: number;
  setupVertex: number | null;
  offer: { from: number; give: Bundle; get: Bundle; declined: number[] } | null;
  longestRoad: number | null;
  largestArmy: number | null;
  winner: number | null;
  costs: Record<'road' | 'settlement' | 'city' | 'card', Bundle>;
  log: GameEvent[];
}

export interface TableState extends GameSummary {
  connected: string[];
  game: GameView | null;
}

export type Action = { type: string } & Record<string, unknown>;
export type Act = (action: Action) => Promise<boolean>;
export type BuildMode = 'road' | 'settlement' | 'city' | null;
