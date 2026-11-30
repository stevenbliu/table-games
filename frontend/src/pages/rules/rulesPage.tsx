import { Link } from 'react-router-dom';
import { ResourceIcon } from '../../features/game/catan/icons';
import { RESOURCES, type Bundle } from '../../features/game/catan/types';
import styles from './rulesPage.module.css';

const COSTS: [string, Bundle, string][] = [
  ['Road', { brick: 1, wood: 1 }, 'Connects your buildings'],
  ['Settlement', { brick: 1, wood: 1, wool: 1, grain: 1 }, '1 point, collects 1 per roll'],
  ['City', { grain: 2, ore: 3 }, 'Replaces a settlement. 2 points, collects 2 per roll'],
  ['Card', { wool: 1, grain: 1, ore: 1 }, 'A random development card'],
];

const SECTIONS: [string, string[]][] = [
  [
    'Goal',
    ['Be the first to reach 10 points on your own turn.'],
  ],
  [
    'Setup',
    [
      'Everyone places a settlement and a road, then does it again in reverse order.',
      'Your second settlement pays you one resource for each tile it touches.',
      'Settlements must be at least two edges apart.',
    ],
  ],
  [
    'Your turn',
    [
      'Roll the dice. Every tile showing that number pays the settlements and cities on its corners.',
      'Then build, trade and play cards as you like, and end your turn.',
      'You can play one development card a turn, but not one you just bought.',
    ],
  ],
  [
    'Rolling a 7',
    [
      'Anyone with more than 7 resources discards half.',
      'You move the robber. Its tile pays nothing, and you steal from someone next to it.',
    ],
  ],
  [
    'Trading',
    [
      'Trade 4 of one resource for 1 of another with the bank.',
      'A port you have built on improves that to 3:1, or 2:1 for its own resource.',
      'You can also offer any swap to the other players.',
    ],
  ],
  [
    'Bonus points',
    [
      'Longest road: 2 points for an unbroken road of at least 5.',
      'Largest army: 2 points for playing the most knights, at least 3.',
      'Victory cards: 1 point each, hidden until the end.',
    ],
  ],
];

export default function RulesPage() {
  return (
    <div className={styles.rules}>
      <h1>How to play</h1>
      {SECTIONS.map(([title, lines]) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      ))}
      <section className={styles.costs}>
        <h2>Costs</h2>
        <table>
          <tbody>
            {COSTS.map(([name, cost, note]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>
                  {RESOURCES.filter((r) => cost[r]).map((r) => (
                    <span key={r} className={styles.cost}>
                      {cost[r]} <ResourceIcon resource={r} size={26} /> {r}
                    </span>
                  ))}
                </td>
                <td>{note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <Link to="/lobby" className={styles.play}>
        Go to the lobby
      </Link>
    </div>
  );
}
