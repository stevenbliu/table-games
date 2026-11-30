import { useEffect, useRef } from 'react';
import type { ChatEntry } from '../gameSocket';
import { sounds } from './sounds';
import type { GameEvent, GameView } from './types';
import type { Reveal } from './useReveal';

function playEvent(event: GameEvent, me: number | undefined) {
  switch (event.kind) {
    case 'built':
      return sounds[event.piece]();
    case 'rolled':
      return sounds.dice();
    case 'discarded':
      return sounds.discard();
    case 'robbed':
      return sounds.robber();
    case 'bought':
      return sounds.card();
    case 'played':
      return sounds.play();
    case 'offered':
      return event.seat === me ? undefined : sounds.offer();
    case 'traded':
    case 'bank_trade':
      return sounds.trade();
    case 'award':
      return sounds.award();
    case 'won':
      return event.seat === me || me === undefined ? sounds.win() : sounds.lose();
  }
}

/** Plays what just happened. Nothing plays for what happened before you arrived. */
export function useGameSounds(
  game: GameView,
  reveal: Reveal | null,
  chat: ChatEntry[],
  userId: string | null
) {
  const me = game.me?.seat;

  const newest = game.log[game.log.length - 1]?.n ?? 0;
  const heard = useRef(newest);
  useEffect(() => {
    const fresh = game.log.filter((e) => e.n > heard.current);
    heard.current = newest;
    // A long batch means we were away.
    if (fresh.length <= 4) fresh.forEach((e) => playEvent(e, me));
  }, [newest, game.log, me]);

  const landed = reveal?.landed ?? 0;
  useEffect(() => {
    if (!reveal || landed === 0) return;
    sounds.collect(landed - 1, reveal.units[landed - 1].seat === me);
    // Once per landing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed, reveal?.event.n]);

  const blocked =
    reveal?.step === 'paying' && reveal.event.kind === 'rolled' && reveal.event.blocked !== null;
  useEffect(() => {
    if (blocked) sounds.blocked();
  }, [blocked]);

  const myRoll = me !== undefined && game.current === me && game.phase === 'roll';
  const wasMyRoll = useRef(myRoll);
  useEffect(() => {
    if (myRoll && !wasMyRoll.current) sounds.turn();
    wasMyRoll.current = myRoll;
  }, [myRoll]);

  // The first chat to appear is usually the history, which is not news.
  const lastChat = chat[chat.length - 1];
  const chatAt = useRef<number | null>(null);
  useEffect(() => {
    if (!lastChat) return;
    const news = chatAt.current === null ? chat.length === 1 : lastChat.at > chatAt.current;
    chatAt.current = lastChat.at;
    if (news && lastChat.user_id !== userId) sounds.chat();
  }, [lastChat, chat.length, userId]);
}
