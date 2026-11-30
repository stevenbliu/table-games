import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppSelector } from '@/app/hooks';
import ChatPanel from '../ChatPanel';
import type { ChatEntry } from '../gameSocket';
import Board3D, { type BoardPoints } from './board/Board3D';
import Dice from './Dice';
import GameLog from './GameLog';
import { PieceIcon, ResourceIcon } from './icons';
import {
  BundleText,
  CARD_INFO,
  Dialog,
  DiscardDialog,
  OfferBar,
  PickDialog,
  PlayerList,
  TradeDialog,
} from './panels';
import {
  RESOURCES,
  type Act,
  type BuildMode,
  type Card,
  type GameView,
  type Resource,
  type TableState,
} from './types';
import Payouts from './Payouts';
import SoundControl from './SoundControl';
import { useGameSounds } from './useGameSounds';
import { useGameTable } from './useGameTable';
import { useReveal } from './useReveal';
import styles from './catan.module.css';

export default function GamePage() {
  const { gameId = '' } = useParams();
  const token = useAppSelector((state) => state.auth.token)!;
  const { table, chat, connected, missing, error, send } = useGameTable(gameId, token);

  if (missing) {
    return (
      <div className={styles.notice}>
        <p>{missing}</p>
        <Link to="/lobby">Back to the lobby</Link>
      </div>
    );
  }
  if (!table) return <div className={styles.notice}>Connecting...</div>;

  return (
    <div className={styles.page}>
      {table.game ? (
        <Playing table={table} game={table.game} chat={chat} send={send} />
      ) : (
        <WaitingRoom table={table} chat={chat} send={send} />
      )}
      {!connected && <div className={styles.toast} role="status">Reconnecting...</div>}
      {connected && error && <div className={styles.toast} role="alert">{error}</div>}
    </div>
  );
}

type Send = (event: string, data?: Record<string, unknown>) => Promise<boolean>;

interface TableProps {
  table: TableState;
  chat: ChatEntry[];
  send: Send;
}

function WaitingRoom({ table, chat, send }: TableProps) {
  const navigate = useNavigate();
  const userId = useAppSelector((state) => state.auth.userId);
  const [copied, setCopied] = useState(false);
  const seated = table.players.some((p) => p.id === userId);
  const isHost = table.host_id === userId;
  const full = table.players.length >= table.max_players;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      window.prompt('Copy this link', window.location.href);
    }
  };

  return (
    <div className={styles.waiting}>
      <h2>{table.name}</h2>
      <p className={styles.hint}>
        {table.players.length}/{table.max_players} players.{' '}
        {table.private ? 'Private: only people with the link can join.' : 'Anyone in the lobby can join.'}
      </p>
      <ul className={styles.seats}>
        {table.players.map((p) => (
          <li key={p.id}>
            <span>
              {p.name}
              {p.id === userId && ' (you)'}
              {p.id === table.host_id && ' · host'}
              {!table.connected.includes(p.id) && ' · away'}
            </span>
            {isHost && p.id !== userId && (
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => send('kick', { player_id: p.id })}
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className={styles.row}>
        {!seated && (
          <button type="button" className={styles.primary} disabled={full} onClick={() => send('join')}>
            {full ? 'Full' : 'Join game'}
          </button>
        )}
        {isHost && (
          <button
            type="button"
            className={styles.primary}
            disabled={table.players.length < 2}
            onClick={() => send('start')}
          >
            {table.players.length < 2 ? 'Waiting for players' : 'Start game'}
          </button>
        )}
        {isHost && (
          <button type="button" disabled={full} onClick={() => send('add_bot')}>
            Add bot
          </button>
        )}
        <button type="button" onClick={copyLink}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {seated && (
          <button
            type="button"
            onClick={async () => {
              if (await send('leave')) navigate('/lobby');
            }}
          >
            Leave
          </button>
        )}
      </div>
      {seated && !isHost && <p className={styles.hint}>Waiting for the host to start.</p>}
      <div className={styles.waitingChat}>
        <ChatPanel messages={chat} onSend={(text) => send('chat', { text })} />
      </div>
    </div>
  );
}

function statusText(game: GameView): string {
  const names = game.waitingOn.map((s) => game.players[s].name).join(', ');
  const mine = !!game.me && game.waitingOn.includes(game.me.seat);
  switch (game.phase) {
    case 'over':
      return `${game.players[game.winner!].name} wins!`;
    case 'discard':
      return mine ? 'Too many resources: discard half' : `Waiting for ${names} to discard`;
    case 'setup':
      if (!mine) return `${names} is placing`;
      return game.setupVertex === null ? 'Place a settlement' : 'Place a road next to it';
    case 'roll':
      return mine ? 'Your turn: roll the dice' : `${names} is rolling`;
    case 'robber':
      return mine ? 'Choose a tile for the robber' : `${names} is moving the robber`;
    default:
      if (mine && game.freeRoads) return `Place ${game.freeRoads} free road${game.freeRoads > 1 ? 's' : ''}`;
      return mine ? 'Your turn: build, trade or end your turn' : `${names}'s turn`;
  }
}

/** A card for one resource; changes float up from it. */
function ResourceCard({ resource, count }: { resource: Resource; count: number }) {
  const before = useRef(count);
  const [change, setChange] = useState<{ amount: number; key: number } | null>(null);
  useEffect(() => {
    const amount = count - before.current;
    before.current = count;
    if (amount) setChange((prev) => ({ amount, key: (prev?.key ?? 0) + 1 }));
  }, [count]);
  return (
    <div
      className={`${styles.card} ${styles[resource]}`}
      data-empty={count === 0}
      data-hand={resource}
    >
      <ResourceIcon resource={resource} size={40} />
      <span>{resource}</span>
      <b>{count}</b>
      {change && (
        <em key={change.key} data-loss={change.amount < 0} aria-hidden="true">
          {change.amount > 0 ? `+${change.amount}` : `−${-change.amount}`}
        </em>
      )}
    </div>
  );
}

function Playing({ table, game, chat, send }: TableProps & { game: GameView }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<BuildMode>(null);
  const [trading, setTrading] = useState(false);
  const [picking, setPicking] = useState<'plenty' | 'monopoly' | null>(null);
  const [stealTile, setStealTile] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const pointsRef = useRef<BoardPoints | null>(null);
  const [tab, setTab] = useState<'log' | 'chat'>('log');
  // The history can be trimmed, so unread is tracked by time rather than count.
  const [readAt, setReadAt] = useState(() => Date.now() / 1000);
  const userId = useAppSelector((state) => state.auth.userId);
  const lastAt = chat[chat.length - 1]?.at ?? 0;
  const unread = chat.filter((m) => m.at > readAt && m.user_id !== userId).length;

  const { reveal, rolling, paying, held } = useReveal(game);
  useGameSounds(game, reveal, chat, userId);

  const me = game.me;
  const myTurn = !!me && game.current === me.seat && game.phase !== 'over';
  const myColor = me ? game.players[me.seat].color : undefined;
  const main = myTurn && game.phase === 'main' && !game.freeRoads;
  const playing = !!me && game.players[me.seat].active && game.phase !== 'over';
  const act: Act = (action) => send('action', { action });

  // A new turn or phase cancels whatever was half-chosen.
  useEffect(() => {
    setMode(null);
    setTrading(false);
    setPicking(null);
    setStealTile(null);
  }, [game.turn, game.phase]);

  useEffect(() => {
    if (tab === 'chat') setReadAt((prev) => Math.max(prev, lastAt));
  }, [tab, lastAt]);

  const forced: BuildMode = !myTurn
    ? null
    : game.phase === 'setup'
      ? game.setupVertex === null
        ? 'settlement'
        : 'road'
      : game.freeRoads
        ? 'road'
        : null;

  const build = async (action: Parameters<Act>[0]) => {
    if (await act(action)) setMode(null);
  };

  const pickTile = (tile: number) => {
    const victims = me!.legal.robber[String(tile)];
    if (victims.length > 1) setStealTile(tile);
    else act({ type: 'robber', tile, victim: victims[0] ?? null });
  };

  const playCard = (card: Card) => {
    if (card === 'plenty' || card === 'monopoly') setPicking(card);
    else act({ type: 'play_card', card });
  };

  const buildButton = (kind: 'road' | 'settlement' | 'city', label: string, spots: number[]) => (
    <button
      type="button"
      className={styles.build}
      aria-pressed={mode === kind}
      disabled={!main || spots.length === 0}
      title={main && spots.length === 0 ? 'Not enough resources or no valid spot' : undefined}
      onClick={() => setMode(mode === kind ? null : kind)}
    >
      <PieceIcon kind={kind} color={myColor} />
      <span>{label}</span>
      <small><BundleText bundle={game.costs[kind]} /></small>
    </button>
  );

  const cards = me ? [...new Set(me.cards)] : [];
  const winner = game.winner === null ? null : game.players[game.winner];

  return (
    <>
      <div className={styles.boardArea}>
        <div className={styles.status} role="status">
          {game.dice && (
            <Dice values={game.dice} roll={game.turn} />
          )}
          <span>{rolling ? `${game.players[game.current].name} rolled...` : statusText(game)}</span>
        </div>
        <SoundControl />
        <Board3D
          game={game}
          mode={forced ?? mode}
          rolled={game.dice && !rolling ? game.dice[0] + game.dice[1] : 0}
          hit={
            paying && reveal?.event.kind === 'rolled'
              ? {
                  total: reveal.event.dice[0] + reveal.event.dice[1],
                  blocked: reveal.event.blocked,
                }
              : null
          }
          pointsRef={pointsRef}
          onSettlement={(vertex) => build({ type: 'settlement', vertex })}
          onCity={(vertex) => build({ type: 'city', vertex })}
          onRoad={(edge) => build({ type: 'road', edge })}
          onRobber={pickTile}
        />
        {winner && (
          <div className={styles.banner} style={{ '--seat': winner.color } as CSSProperties}>
            <PieceIcon kind="city" color={winner.color} size={64} />
            <strong>{winner.seat === me?.seat ? 'You win!' : `${winner.name} wins!`}</strong>
            <span>{winner.points} points</span>
          </div>
        )}
        <OfferBar game={game} act={act} />
      </div>

      <aside className={styles.side}>
        <PlayerList
          game={game}
          connected={table.connected}
          held={held}
          onRemove={(id) => send('remove_absent', { player_id: id })}
        />
        <div className={styles.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>
            Log
          </button>
          <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
            Chat{unread > 0 && tab !== 'chat' && ` (${unread})`}
          </button>
        </div>
        {tab === 'log' ? (
          <GameLog game={game} before={rolling ? reveal!.event.n : undefined} />
        ) : (
          <ChatPanel messages={chat} onSend={(text) => send('chat', { text })} />
        )}
        <p className={styles.hint}>
          Bank:{' '}
          {RESOURCES.map((r) => (
            <span key={r} className={styles.bundle}>
              <ResourceIcon resource={r} size={18} label={r} /> {game.bank[r] + held(null, r)}
            </span>
          ))}
          <span className={styles.bundle}>
            <PieceIcon kind="card" size={18} /> {game.deckCount}
          </span>
        </p>
        {me && game.phase === 'over' && (
          <button type="button" className={styles.primary} onClick={() => send('rematch')}>
            Play again
          </button>
        )}
        {playing ? (
          <button type="button" onClick={() => setLeaving(true)}>
            Leave game
          </button>
        ) : (
          <button type="button" onClick={() => navigate('/lobby')}>
            Back to lobby
          </button>
        )}
      </aside>

      {me ? (
        <div className={styles.bar}>
          <div className={styles.hand} aria-label="Your resources">
            {RESOURCES.map((r) => (
              <ResourceCard key={r} resource={r} count={me.hand[r] - held(me.seat, r)} />
            ))}
          </div>
          {playing && (
            <div className={styles.actions}>
              {myTurn && game.phase === 'roll' && (
                <button type="button" className={styles.primary} onClick={() => act({ type: 'roll' })}>
                  Roll dice
                </button>
              )}
              {buildButton('road', 'Road', me.legal.roads)}
              {buildButton('settlement', 'Settlement', me.legal.settlements)}
              {buildButton('city', 'City', me.legal.cities)}
              <button
                type="button"
                className={styles.build}
                disabled={!main || !me.legal.canBuyCard}
                onClick={() => act({ type: 'buy_card' })}
              >
                <PieceIcon kind="card" />
                <span>Card</span>
                <small><BundleText bundle={game.costs.card} /></small>
              </button>
              <button
                type="button"
                className={styles.build}
                disabled={!main}
                onClick={() => setTrading(true)}
              >
                <PieceIcon kind="trade" />
                <span>Trade</span>
                <small>Bank or players</small>
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={!myTurn || game.phase !== 'main'}
                onClick={() => act({ type: 'end_turn' })}
              >
                End turn
              </button>
            </div>
          )}
          {(cards.length > 0 || me.newCards.length > 0) && (
            <div className={styles.actions}>
              {cards.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={CARD_INFO[c].text}
                  disabled={c === 'victory' || !me.legal.canPlayCard || (c === 'roads' && !main)}
                  onClick={() => playCard(c)}
                >
                  <PieceIcon kind="card" size={18} color="#ffd873" /> {CARD_INFO[c].name} ×{me.cards.filter((x) => x === c).length}
                </button>
              ))}
              {me.newCards.map((c, i) => (
                <button key={`new-${i}`} type="button" disabled title={CARD_INFO[c].text}>
                  <PieceIcon kind="card" size={18} /> {CARD_INFO[c].name} (next turn)
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className={styles.bar}>
          <span className={styles.hint}>You are watching this game.</span>
        </div>
      )}

      {reveal && paying && <Payouts key={reveal.event.n} reveal={reveal} game={game} points={pointsRef} />}

      {playing && !rolling && game.phase === 'discard' && me!.discard > 0 && <DiscardDialog game={game} act={act} />}
      {trading && main && <TradeDialog game={game} act={act} onClose={() => setTrading(false)} />}
      {picking && <PickDialog card={picking} act={act} onClose={() => setPicking(null)} />}
      {stealTile !== null && me && (
        <Dialog title="Steal from" onClose={() => setStealTile(null)}>
          <div className={styles.row}>
            {(me.legal.robber[String(stealTile)] ?? []).map((seat) => (
              <button
                key={seat}
                type="button"
                className={styles.primary}
                onClick={() => act({ type: 'robber', tile: stealTile, victim: seat })}
              >
                {game.players[seat].name}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {leaving && (
        <Dialog title="Leave this game?" onClose={() => setLeaving(false)}>
          <p>You can't rejoin. Your pieces stay on the board.</p>
          <button
            type="button"
            className={styles.primary}
            onClick={async () => {
              if (await send('leave')) navigate('/lobby');
            }}
          >
            Leave game
          </button>
        </Dialog>
      )}
    </>
  );
}
