import type { GameSummary } from '../../lobby/lobbyApi';

export const RESOURCES = ['fire', 'earth', 'water', 'air', 'aether'] as const;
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
  log: string[];
}

export interface TableState extends GameSummary {
  connected: string[];
  game: GameView | null;
}

export type Action = { type: string } & Record<string, unknown>;
export type Act = (action: Action) => Promise<boolean>;
export type BuildMode = 'road' | 'settlement' | 'city' | null;
