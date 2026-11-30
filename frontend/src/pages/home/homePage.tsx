import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { PieceIcon, ResourceIcon, type PieceKind } from '../../features/game/catan/icons';
import { RESOURCES } from '../../features/game/catan/types';
import styles from './homePage.module.css';

const Showcase = lazy(() => import('../../features/game/catan/Showcase'));

const STEPS: { icon: PieceKind; title: string; desc: string }[] = [
  { icon: 'settlement', title: 'Settle', desc: 'Place two settlements and roads to start' },
  { icon: 'road', title: 'Expand', desc: 'Tiles matching the roll pay their neighbours' },
  { icon: 'trade', title: 'Trade', desc: 'Swap with other players, ports or the bank' },
  { icon: 'city', title: 'Win', desc: 'Build up to 10 points before anyone else' },
];

export default function HomePage() {
  return (
    <div className={styles.home}>
      <section className={styles.hero}>
        <div className={styles.scene} aria-hidden="true">
          <Suspense fallback={null}>
            <Showcase />
          </Suspense>
        </div>
        <div className={styles.copy}>
          <h1>Settle the island</h1>
          <p>Play Catan online with friends, or solo against bots.</p>
          <div className={styles.actions}>
            <Link to="/lobby" className={styles.primary}>Play now</Link>
            <Link to="/rules" className={styles.secondary}>Learn the rules</Link>
          </div>
          <div className={styles.resources}>
            {RESOURCES.map((r) => (
              <span key={r}>
                <ResourceIcon resource={r} size={38} />
                {r}
              </span>
            ))}
          </div>
        </div>
      </section>
      <section className={styles.steps}>
        {STEPS.map((step) => (
          <div key={step.title} className={styles.step}>
            <PieceIcon kind={step.icon} color="#ffd873" size={44} />
            <div>
              <h2>{step.title}</h2>
              <p>{step.desc}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
