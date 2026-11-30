import { useSyncExternalStore } from 'react';
import { getSound, onSoundChange, setSound, sounds } from './sounds';
import styles from './catan.module.css';

export default function SoundControl() {
  const { muted, volume } = useSyncExternalStore(onSoundChange, getSound);
  const silent = muted || volume === 0;
  return (
    <div className={styles.sound}>
      <button
        type="button"
        aria-label={silent ? 'Turn sound on' : 'Mute sound'}
        aria-pressed={silent}
        onClick={() => {
          setSound(silent ? { muted: false, volume: volume || 0.6 } : { muted: true });
          if (silent) sounds.offer();
        }}
      >
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
          <path d="M6 18h9l11-9v30l-11-9H6z" fill="currentColor" />
          <path
            d={silent ? 'M32 18l11 12M43 18L32 30' : 'M32 17q6 7 0 14M37 11q11 13 0 26'}
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <input
        type="range"
        aria-label="Sound volume"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        onChange={(e) => setSound({ muted: false, volume: Number(e.target.value) })}
        onPointerUp={() => sounds.offer()}
      />
    </div>
  );
}
