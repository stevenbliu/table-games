import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAppSelector } from '@/app/hooks';
import type { ChatEntry } from './gameSocket';
import styles from './ChatPanel.module.css';

interface ChatPanelProps {
  messages: ChatEntry[];
  onSend: (text: string) => Promise<boolean>;
}

export default function ChatPanel({ messages, onSend }: ChatPanelProps) {
  const userId = useAppSelector((state) => state.auth.userId);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && (await onSend(text))) setText('');
  };

  return (
    <div className={styles.chat}>
      <div className={styles.messages} ref={listRef} role="log" aria-label="Chat messages">
        {messages.length === 0 && <p className={styles.empty}>No messages yet.</p>}
        {messages.map((m, i) => (
          <p key={`${m.at}-${i}`}>
            <b className={m.user_id === userId ? styles.me : undefined}>{m.name}</b>{' '}
            <time>
              {new Date(m.at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </time>
            <br />
            {m.text}
          </p>
        ))}
      </div>
      <form onSubmit={submit}>
        <input
          aria-label="Message"
          placeholder="Say something"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
