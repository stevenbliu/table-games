import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import styles from './homePage.module.css';

// Card Back Component
const CardBack = ({ delay = 0 }: { delay?: number }) => (
  <motion.div 
    className={styles.cardBack}
    initial={{ rotateY: 0, opacity: 0 }}
    animate={{ 
      rotateY: [0, 180, 360],
      opacity: 1,
      y: [0, -10, 0] // Add slight float
    }}
    transition={{
      duration: 4,
      repeat: Infinity,
      ease: "easeInOut",
      delay: delay
    }}
  >
    <div className={styles.cardPattern}></div>
  </motion.div>
);

// Animated Card Component
const AnimatedCard = ({ suit, value, delay = 0 }: { suit: string; value: string; delay?: number }) => (
  <motion.div
    initial={{ y: 50, opacity: 0 }}
    animate={{ 
      y: [0, -20, 0],
      rotate: [0, 5, -5, 0],
      scale: [1, 1.05, 1],
      opacity: 1
    }}
    transition={{
      duration: 6,
      repeat: Infinity,
      ease: "easeInOut",
      times: [0, 0.5, 1],
      delay: delay
    }}
    className={styles.playingCard}
  >
    <div className={styles.cardValue}>{value}</div>
    <div className={styles.cardSuit}>{suit}</div>
  </motion.div>
);

const STEPS = [
  { icon: '🏠', title: 'Settle', desc: 'Place two settlements and roads to start' },
  { icon: '🎲', title: 'Roll', desc: 'Tiles matching the roll pay their neighbours' },
  { icon: '🤝', title: 'Trade', desc: 'Swap with other players, ports or the bank' },
  { icon: '🏆', title: 'Win', desc: 'Build up to 10 points before anyone else' }
];

export default function HomePage() {
  return (
    <div className={styles.homePage}>
      {/* Hero Section */}
      <section className={styles.hero}>
        <motion.div
          className={styles.heroContent}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
        >
          <h1>Welcome to <span>GameHub</span></h1>
          <p>Play Catan online with 2-4 players</p>
          <div className={styles.ctaButtons}>
            <Link to="/lobby" className={styles.primaryButton}>Play Now</Link>
          </div>
        </motion.div>

        <div className={styles.cardAnimation}>
          <div className={styles.cardStack}>
            <CardBack delay={0} />
            <AnimatedCard suit="♥" value="A" delay={0.2} />
            <AnimatedCard suit="♠" value="K" delay={0.4} />
            <AnimatedCard suit="♦" value="Q" delay={0.6} />
            <AnimatedCard suit="♣" value="J" delay={0.8} />
          </div>
        </div>
      </section>

      <section className={styles.combinedSection}>
        <div className={styles.features}>
          <h2>How to play</h2>
          <div className={styles.featureGrid}>
            {STEPS.map((step, index) => (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: index * 0.1 + 0.5 }}
                className={styles.featureCard}
              >
                <div className={styles.featureIcon}>{step.icon}</div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
