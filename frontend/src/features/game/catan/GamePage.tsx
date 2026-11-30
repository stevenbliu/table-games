import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppSelector } from '@/app/hooks';
import { ChatModal } from '../../chat/ChatModal';
import Board3D from './board/Board3D';
import { typeEmojiMap } from './assets/temp_assets';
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
import { RESOURCES, type Act, type BuildMode, type Card, type GameView, type TableState } from './types';
import { useGameTable } from './useGameTable';
import styles from './catan.module.css';

export default function GamePage() {
  const { gameId = '' } = useParams();
  const token = useAppSelector((state) => state.auth.token)!;
  const { table, connected, missing, error, send } = useGameTable(gameId, token);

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
        <Playing table={table} game={table.game} send={send} />
      ) : (
        <WaitingRoom table={table} send={send} />
      )}
      {!connected && <div className={styles.toast} role="status">Reconnecting...</div>}
      {connected && error && <div className={styles.toast} role="alert">{error}</div>}
      <div className="fixed bottom-4 right-4 z-50">
        <ChatModal />
      </div>
    </div>
  );
}

type Send = (event: string, data?: Record<string, unknown>) => Promise<boolean>;

function WaitingRoom({ table, send }: { table: TableState; send: Send }) {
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
        {table.players.length}/{table.max_players} players. Share the link to invite friends.
      </p>
      <ul className={styles.seats}>
        {table.players.map((p) => (
          <li key={p.id}>
            {p.name}
            {p.id === userId && ' (you)'}
            {p.id === table.host_id && ' · host'}
            {!table.connected.includes(p.id) && ' · away'}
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

function Playing({ table, game, send }: { table: TableState; game: GameView; send: Send }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<BuildMode>(null);
  const [trading, setTrading] = useState(false);
  const [picking, setPicking] = useState<'plenty' | 'monopoly' | null>(null);
  const [stealTile, setStealTile] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const me = game.me;
  const myTurn = !!me && game.current === me.seat && game.phase !== 'over';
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
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [game.log]);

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
      aria-pressed={mode === kind}
      disabled={!main || spots.length === 0}
      title={main && spots.length === 0 ? 'Not enough resources or no valid spot' : undefined}
      onClick={() => setMode(mode === kind ? null : kind)}
    >
      {label} <small><BundleText bundle={game.costs[kind]} /></small>
    </button>
  );

  const cards = me ? [...new Set(me.cards)] : [];

  return (
    <>
      <div className={styles.boardArea}>
        <div className={styles.status} role="status">
          {game.dice && (
            <b className={styles.dice} aria-label={`Rolled ${game.dice[0] + game.dice[1]}`}>
              {game.dice[0]} + {game.dice[1]} = {game.dice[0] + game.dice[1]}
            </b>
          )}
          <span>{statusText(game)}</span>
        </div>
        <Board3D
          game={game}
          mode={forced ?? mode}
          onSettlement={(vertex) => build({ type: 'settlement', vertex })}
          onCity={(vertex) => build({ type: 'city', vertex })}
          onRoad={(edge) => build({ type: 'road', edge })}
          onRobber={pickTile}
        />
        <OfferBar game={game} act={act} />
      </div>

      <aside className={styles.side}>
        <PlayerList
          game={game}
          connected={table.connected}
          onRemove={(id) => send('remove_absent', { player_id: id })}
        />
        <div className={styles.log} ref={logRef} aria-label="Game log">
          {game.log.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
        <p className={styles.hint}>
          Bank: {RESOURCES.map((r) => `${typeEmojiMap[r]}${game.bank[r]}`).join(' ')} · 🃏{game.deckCount}
        </p>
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
              <span key={r} title={r}>
                {typeEmojiMap[r]} <b>{me.hand[r]}</b>
                <span className={styles.srOnly}>{r}</span>
              </span>
            ))}
          </div>
          {playing && (
            <div className={styles.actions}>
              {myTurn && game.phase === 'roll' && (
                <button type="button" className={styles.primary} onClick={() => act({ type: 'roll' })}>
                  🎲 Roll
                </button>
              )}
              {buildButton('road', 'Road', me.legal.roads)}
              {buildButton('settlement', 'Settlement', me.legal.settlements)}
              {buildButton('city', 'City', me.legal.cities)}
              <button
                type="button"
                disabled={!main || !me.legal.canBuyCard}
                onClick={() => act({ type: 'buy_card' })}
              >
                Card <small><BundleText bundle={game.costs.card} /></small>
              </button>
              <button type="button" disabled={!main} onClick={() => setTrading(true)}>
                Trade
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
                  🃏 {CARD_INFO[c].name} ×{me.cards.filter((x) => x === c).length}
                </button>
              ))}
              {me.newCards.map((c, i) => (
                <button key={`new-${i}`} type="button" disabled title={CARD_INFO[c].text}>
                  🃏 {CARD_INFO[c].name} (next turn)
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

      {playing && game.phase === 'discard' && me!.discard > 0 && <DiscardDialog game={game} act={act} />}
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
