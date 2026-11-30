import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { PieceIcon, ResourceIcon } from './icons';
import { RESOURCES, type Act, type Bundle, type Card, type GameView, type Resource } from './types';
import styles from './catan.module.css';

export const CARD_INFO: Record<Card, { name: string; text: string }> = {
  knight: { name: 'Knight', text: 'Move the robber and steal' },
  victory: { name: 'Victory', text: 'Worth 1 point, counts automatically' },
  roads: { name: 'Two roads', text: 'Build 2 roads for free' },
  plenty: { name: 'Plenty', text: 'Take any 2 resources' },
  monopoly: { name: 'Monopoly', text: 'Take all of one resource from everyone' },
};

export function BundleText({ bundle }: { bundle: Bundle }) {
  return (
    <>
      {RESOURCES.filter((r) => bundle[r]).map((r) => (
        <span key={r} className={styles.bundle}>
          {bundle[r]}
          <ResourceIcon resource={r} size={18} label={r} />
        </span>
      ))}
    </>
  );
}

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={styles.overlay}>
      <div className={styles.dialog} role="dialog" aria-label={title}>
        <div className={styles.dialogHead}>
          <h3>{title}</h3>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Close">
              ✕
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

function Stepper({
  resource,
  value,
  max,
  note,
  onChange,
}: {
  resource: Resource;
  value: number;
  max: number;
  note?: string;
  onChange: (n: number) => void;
}) {
  return (
    <div className={styles.stepper}>
      <span>
        <ResourceIcon resource={resource} size={24} /> {resource} {note && <small>{note}</small>}
      </span>
      <button type="button" aria-label={`Less ${resource}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b>{value}</b>
      <button type="button" aria-label={`More ${resource}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

const total = (bundle: Bundle) => RESOURCES.reduce((sum, r) => sum + (bundle[r] ?? 0), 0);

export function DiscardDialog({ game, act }: { game: GameView; act: Act }) {
  const me = game.me!;
  const [picked, setPicked] = useState<Bundle>({});
  return (
    <Dialog title={`Discard ${me.discard} resources`}>
      {RESOURCES.map((r) => (
        <Stepper
          key={r}
          resource={r}
          value={picked[r] ?? 0}
          note={`(${me.hand[r]})`}
          max={total(picked) >= me.discard ? (picked[r] ?? 0) : me.hand[r]}
          onChange={(n) => setPicked({ ...picked, [r]: n })}
        />
      ))}
      <button
        type="button"
        className={styles.primary}
        disabled={total(picked) !== me.discard}
        onClick={() => act({ type: 'discard', resources: picked })}
      >
        Discard {total(picked)}/{me.discard}
      </button>
    </Dialog>
  );
}

export function TradeDialog({ game, act, onClose }: { game: GameView; act: Act; onClose: () => void }) {
  const me = game.me!;
  const [give, setGive] = useState<Bundle>({});
  const [get, setGet] = useState<Bundle>({});

  const giving = RESOURCES.filter((r) => give[r]);
  const getting = RESOURCES.filter((r) => get[r]);
  const bankGive = giving.length === 1 ? giving[0] : null;
  const bankOk =
    bankGive !== null &&
    give[bankGive] === me.rates[bankGive] &&
    getting.length === 1 &&
    get[getting[0]] === 1 &&
    game.bank[getting[0]] > 0;

  const done = async (ok: Promise<boolean>) => {
    if (await ok) onClose();
  };

  return (
    <Dialog title="Trade" onClose={onClose}>
      <div className={styles.columns}>
        <div>
          <h4>You give</h4>
          {RESOURCES.map((r) => (
            <Stepper
              key={r}
              resource={r}
              value={give[r] ?? 0}
              note={`(${me.hand[r]})`}
              max={get[r] ? 0 : me.hand[r]}
              onChange={(n) => setGive({ ...give, [r]: n })}
            />
          ))}
        </div>
        <div>
          <h4>You get</h4>
          {RESOURCES.map((r) => (
            <Stepper
              key={r}
              resource={r}
              value={get[r] ?? 0}
              max={give[r] ? 0 : 19}
              onChange={(n) => setGet({ ...get, [r]: n })}
            />
          ))}
        </div>
      </div>
      <p className={styles.hint}>
        Bank rates:{' '}
        {RESOURCES.map((r) => (
          <span key={r} className={styles.bundle}>
            <ResourceIcon resource={r} size={18} label={r} /> {me.rates[r]}:1
          </span>
        ))}
      </p>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.primary}
          disabled={!bankOk}
          onClick={() => done(act({ type: 'bank_trade', give: bankGive, get: getting[0] }))}
        >
          Trade with bank
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={!giving.length || !getting.length}
          onClick={() => done(act({ type: 'offer_trade', give, get }))}
        >
          Offer to players
        </button>
      </div>
    </Dialog>
  );
}

export function OfferBar({ game, act }: { game: GameView; act: Act }) {
  const { offer, me } = game;
  if (!offer) return null;
  const from = game.players[offer.from];
  const mine = me?.seat === offer.from;
  const canAfford = !!me && RESOURCES.every((r) => me.hand[r] >= (offer.get[r] ?? 0));
  const declined = !!me && offer.declined.includes(me.seat);
  const playing = !!me && game.players[me.seat].active;
  return (
    <div className={styles.offer} role="status">
      <span>
        <b style={{ color: from.color }}>{mine ? 'You' : from.name}</b> offer{mine ? '' : 's'}{' '}
        <BundleText bundle={offer.give} /> for <BundleText bundle={offer.get} />
      </span>
      {mine && (
        <button type="button" onClick={() => act({ type: 'cancel_trade' })}>
          Cancel
        </button>
      )}
      {!mine && playing && !declined && (
        <>
          <button
            type="button"
            className={styles.primary}
            disabled={!canAfford}
            onClick={() => act({ type: 'accept_trade', give: offer.give, get: offer.get })}
          >
            Accept
          </button>
          <button type="button" onClick={() => act({ type: 'decline_trade' })}>
            Decline
          </button>
        </>
      )}
      {declined && <em>Declined</em>}
    </div>
  );
}

/** Choose resources for the Plenty (2) and Monopoly (1) cards. */
export function PickDialog({
  card,
  act,
  onClose,
}: {
  card: 'plenty' | 'monopoly';
  act: Act;
  onClose: () => void;
}) {
  const need = card === 'plenty' ? 2 : 1;
  const [picks, setPicks] = useState<Resource[]>([]);
  const play = async () => {
    const choice = card === 'plenty' ? { resources: picks } : { resource: picks[0] };
    if (await act({ type: 'play_card', card, ...choice })) onClose();
  };
  return (
    <Dialog title={CARD_INFO[card].text} onClose={onClose}>
      <div className={styles.row}>
        {RESOURCES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={picks.includes(r)}
            onClick={() => setPicks([...picks, r].slice(-need))}
          >
            <ResourceIcon resource={r} size={26} /> {r}
            {picks.includes(r) && ` ×${picks.filter((p) => p === r).length}`}
          </button>
        ))}
      </div>
      <button type="button" className={styles.primary} disabled={picks.length !== need} onClick={play}>
        Play
      </button>
    </Dialog>
  );
}

export function PlayerList({
  game,
  connected,
  held,
  onRemove,
}: {
  game: GameView;
  /** Cards not shown yet, because they are still flying over. */
  held: (seat: number) => number;
  connected: string[];
  onRemove: (playerId: string) => void;
}) {
  return (
    <ul className={styles.players}>
      {game.players.map((p) => {
        const away = p.active && !connected.includes(p.id);
        return (
          <li
            key={p.seat}
            data-seat={p.seat}
            className={game.waitingOn.includes(p.seat) ? styles.activePlayer : undefined}
            style={{ '--seat': p.color, opacity: p.active ? 1 : 0.5 } as CSSProperties}
          >
            <div className={styles.playerTop}>
              <span className={styles.badge}>
                <PieceIcon kind="settlement" color={p.color} size={20} />
              </span>
              <b>
                {p.name}
                {p.seat === game.me?.seat && ' (you)'}
              </b>
              <span className={styles.points} title="Points">
                {p.points}
                <span className={styles.srOnly}> points</span>
              </span>
            </div>
            <div className={styles.stats}>
              <span>Hand <b>{p.handCount - held(p.seat)}</b></span>
              <span>Cards <b>{p.cardCount}</b></span>
              <span>Knights <b>{p.knights}</b></span>
              <span>Road <b>{p.roadLength}</b></span>
            </div>
            {(game.longestRoad === p.seat || game.largestArmy === p.seat) && (
              <div className={styles.awards}>
                {game.longestRoad === p.seat && <span>Longest road +2</span>}
                {game.largestArmy === p.seat && <span>Largest army +2</span>}
              </div>
            )}
            {!p.active && <em>Left the game</em>}
            {away && (
              <div className={styles.row}>
                <em>Disconnected</em>
                {game.me && game.phase !== 'over' && game.players[game.me.seat].active && (
                  <button type="button" onClick={() => onRemove(p.id)}>
                    Remove
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
