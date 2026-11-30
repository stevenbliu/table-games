import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PieceIcon, ResourceIcon, type PieceKind } from './icons';
import { BundleText, CARD_INFO } from './panels';
import type { Bundle, GameEvent, GameView, Payout } from './types';
import styles from './log.module.css';

type Icon = PieceKind | 'dice' | 'robber' | 'award' | 'person';

function Mark({ icon, color }: { icon: Icon; color?: string }) {
  if (icon === 'robber') {
    return (
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
        <path d="M24 5c6 5 9 10 9 15 0 4 5 12 7 22H8c2-10 7-18 7-22 0-5 3-10 9-15z" fill="#2b2730" stroke="#c9bd9f" strokeWidth="2" />
        <circle cx="20" cy="22" r="2.4" fill="#ff5a3c" />
        <circle cx="28" cy="22" r="2.4" fill="#ff5a3c" />
      </svg>
    );
  }
  if (icon === 'dice') {
    return (
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
        <rect x="7" y="7" width="34" height="34" rx="8" fill="#fffaf0" />
        {[[16, 16], [32, 32], [24, 24], [32, 16], [16, 32]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3.6" fill="#2b2118" />
        ))}
      </svg>
    );
  }
  if (icon === 'award') {
    return (
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
        <path d="M14 7h20v10c0 8-4 13-10 13s-10-5-10-13zM20 30h8v6h6v5H14v-5h6z" fill="#ffd873" />
        <path d="M14 11H7c0 8 3 12 9 12M34 11h7c0 8-3 12-9 12" fill="none" stroke="#ffd873" strokeWidth="3" />
      </svg>
    );
  }
  if (icon === 'person') {
    return (
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
        <circle cx="24" cy="16" r="8" fill="#c9bd9f" />
        <path d="M8 42c0-10 7-15 16-15s16 5 16 15z" fill="#c9bd9f" />
      </svg>
    );
  }
  return <PieceIcon kind={icon} color={color} size={18} />;
}

/** Adds up what each player earned, in seat order. */
function earnings(payouts: Payout[]): [number, Bundle][] {
  const totals = new Map<number, Bundle>();
  for (const { seat, resource, n } of payouts) {
    const bundle = totals.get(seat) ?? {};
    bundle[resource] = (bundle[resource] ?? 0) + n;
    totals.set(seat, bundle);
  }
  return [...totals].sort(([a], [b]) => a - b);
}

function Entry({ event, game }: { event: GameEvent; game: GameView }) {
  const me = game.me?.seat;
  const color = event.seat === null ? undefined : game.players[event.seat].color;
  const Who = ({ seat, object = false }: { seat: number; object?: boolean }) => (
    <b className={styles.who}>
      <i style={{ background: game.players[seat].color }} />
      {seat === me ? (object ? 'you' : 'You') : game.players[seat].name}
    </b>
  );
  const tileName = (id: number) => {
    const { terrain, token } = game.tiles[id];
    return token ? `${terrain} ${token}` : terrain;
  };
  const paid = (payouts: Payout[]) =>
    earnings(payouts).map(([seat, bundle]) => (
      <span key={seat} className={styles.gain}>
        <Who seat={seat} /> <BundleText bundle={bundle} />
      </span>
    ));

  let icon: Icon = 'person';
  let body: ReactNode;
  let extra: ReactNode = null;
  let tone = '';

  switch (event.kind) {
    case 'started':
      icon = 'settlement';
      body = 'The game begins';
      break;
    case 'first':
      body = <><Who seat={event.seat} /> {event.seat === me ? 'go' : 'goes'} first</>;
      break;
    case 'built':
      icon = event.piece;
      body = <><Who seat={event.seat} /> built a {event.piece}</>;
      extra = event.payouts.length > 0 && paid(event.payouts);
      break;
    case 'rolled': {
      const total = event.dice[0] + event.dice[1];
      icon = 'dice';
      tone = total === 7 ? styles.bad : styles.roll;
      body = (
        <>
          <Who seat={event.seat} /> rolled <strong>{total}</strong>{' '}
          <small>({event.dice[0]} + {event.dice[1]})</small>
        </>
      );
      extra = (
        <>
          {paid(event.payouts)}
          {event.blocked !== null && (
            <span className={styles.note}>The robber blocked {tileName(event.blocked)}</span>
          )}
          {event.short.map((r) => (
            <span key={r} className={styles.note}>The bank ran short of {r}</span>
          ))}
          {total !== 7 && event.payouts.length === 0 && event.blocked === null && event.short.length === 0 && (
            <span className={styles.note}>Nobody collects</span>
          )}
        </>
      );
      break;
    }
    case 'discarded':
      tone = styles.bad;
      icon = 'card';
      body = <><Who seat={event.seat} /> discarded {event.count}</>;
      break;
    case 'robbed':
      icon = 'robber';
      tone = styles.bad;
      body = <><Who seat={event.seat} /> moved the robber to {tileName(event.tile)}</>;
      extra = event.victim !== null && (
        <span className={styles.gain}>
          Stole{' '}
          {event.resource ? (
            <>1 <ResourceIcon resource={event.resource} size={18} label={event.resource} /></>
          ) : (
            '1 resource'
          )}{' '}
          from <Who seat={event.victim} object />
        </span>
      );
      break;
    case 'bought':
      icon = 'card';
      body = (
        <>
          <Who seat={event.seat} /> bought a card
          {event.card && <small> ({CARD_INFO[event.card].name})</small>}
        </>
      );
      break;
    case 'played': {
      icon = 'card';
      tone = styles.special;
      body = <><Who seat={event.seat} /> played <strong>{CARD_INFO[event.card].name}</strong></>;
      const picks: Bundle = {};
      for (const r of event.resources ?? []) picks[r] = (picks[r] ?? 0) + 1;
      extra =
        event.card === 'plenty' ? (
          <span className={styles.gain}>Took <BundleText bundle={picks} /></span>
        ) : event.card === 'monopoly' && event.resource ? (
          <span className={styles.gain}>
            Took {event.count} <ResourceIcon resource={event.resource} size={18} label={event.resource} /> from everyone
          </span>
        ) : null;
      break;
    }
    case 'bank_trade':
    case 'offered':
      icon = 'trade';
      body = (
        <>
          <Who seat={event.seat} />{' '}
          {event.kind === 'offered' ? (event.seat === me ? 'offer' : 'offers') : 'traded'}{' '}
          <BundleText bundle={event.give} /> for <BundleText bundle={event.get} />
          {event.kind === 'bank_trade' && ' with the bank'}
        </>
      );
      break;
    case 'traded':
      icon = 'trade';
      tone = styles.special;
      body = <><Who seat={event.seat} /> and <Who seat={event.partner} object /> traded</>;
      extra = (
        <span className={styles.gain}>
          <BundleText bundle={event.give} /> for <BundleText bundle={event.get} />
        </span>
      );
      break;
    case 'declined':
      icon = 'trade';
      body = <span className={styles.note}>Everyone declined</span>;
      break;
    case 'left':
      body = <><Who seat={event.seat} /> left the game</>;
      break;
    case 'award':
      icon = 'award';
      tone = styles.special;
      body = (
        <>
          <Who seat={event.seat} /> {event.seat === me ? 'have' : 'has'} the{' '}
          {event.award === 'road' ? 'longest road' : 'largest army'} <small>(+2 points)</small>
        </>
      );
      break;
    case 'won':
      icon = 'award';
      tone = styles.special;
      body = <><Who seat={event.seat} /> {event.seat === me ? 'win' : 'wins'} with {event.points} points</>;
      break;
  }

  return (
    <li className={`${styles.entry} ${tone}`}>
      <span className={styles.icon}>
        <Mark icon={icon} color={color} />
      </span>
      <div>
        <div>{body}</div>
        {extra && <div className={styles.extra}>{extra}</div>}
      </div>
    </li>
  );
}

const QUIET = 40; // pixels from the bottom that still count as reading the latest

/** What has happened, grouped by turn. `before` hides newer events for now. */
export default function GameLog({ game, before = Infinity }: { game: GameView; before?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const events = game.log.filter((e) => e.n < before);
  const newest = events[events.length - 1]?.n ?? 0;
  const [read, setRead] = useState(newest);

  const groups: { turn: number; current: number; events: GameEvent[] }[] = [];
  for (const event of events) {
    const group = groups[groups.length - 1];
    if (group && group.turn === event.turn) group.events.push(event);
    else groups.push({ turn: event.turn, current: event.current, events: [event] });
  }

  const toEnd = () => ref.current?.scrollTo({ top: ref.current.scrollHeight });
  useLayoutEffect(() => {
    if (following) toEnd();
  }, [newest, following]);
  useEffect(() => {
    if (following) setRead(newest);
  }, [newest, following]);
  useEffect(() => {
    const el = ref.current!;
    // A resized panel should stay at the end.
    const observer = new ResizeObserver(() => {
      if (el.dataset.following === 'true') toEnd();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const unread = events.filter((e) => e.n > read).length;
  return (
    <div className={styles.wrap}>
      <div
        className={styles.log}
        ref={ref}
        role="log"
        aria-label="Game log"
        tabIndex={0}
        data-following={following}
        onScroll={(e) => {
          const el = e.currentTarget;
          setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < QUIET);
        }}
      >
        {groups.map((group) => (
          <section key={`${group.turn}-${group.current}`}>
            <h4
              className={styles.turn}
              style={{ '--seat': group.turn ? game.players[group.current].color : '#b98a45' } as CSSProperties}
            >
              {group.turn === 0
                ? 'Setup'
                : group.current === game.me?.seat
                  ? `Turn ${group.turn}: you`
                  : `Turn ${group.turn}: ${game.players[group.current].name}`}
            </h4>
            <ul>
              {group.events.map((event) => (
                <Entry key={event.n} event={event} game={game} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!following && (
        <button type="button" className={styles.jump} onClick={toEnd}>
          {unread > 0 ? `${unread} new ↓` : 'Latest ↓'}
        </button>
      )}
    </div>
  );
}
