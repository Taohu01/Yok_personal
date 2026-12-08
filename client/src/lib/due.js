import { fromISO, thaiShort, todayISO } from './thai.js';

/** Days from today to the card's due date (negative = past it); null when there is none. */
export function dueDays(card, today = todayISO()) {
  if (!card.due_date) return null;
  return Math.round((fromISO(card.due_date) - fromISO(today)) / 86400000);
}

/** Not done and due today or earlier: the cards to warn about. */
export const isDue = (card, today = todayISO()) => card.status !== 'done' && !!card.due_date && card.due_date <= today;

/** How the due date reads on a card: null when there is none. */
export function dueInfo(card, today = todayISO()) {
  const days = dueDays(card, today);
  if (days === null) return null;
  const date = thaiShort(card.due_date);
  if (card.status === 'done') return { tone: 'quiet', text: `กำหนด ${date}` };
  if (days < 0) return { tone: 'late', text: `เลยกำหนด ${-days} วัน`, title: `ครบกำหนด ${date}` };
  if (days === 0) return { tone: 'today', text: 'ครบกำหนดวันนี้' };
  if (days === 1) return { tone: 'soon', text: 'ครบกำหนดพรุ่งนี้' };
  return { tone: 'quiet', text: `ครบกำหนด ${date}`, title: `อีก ${days} วัน` };
}

/** Cards to warn about, most overdue first. */
export function dueCards(cards, today = todayISO()) {
  return (cards || []).filter((c) => isDue(c, today)).sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : a.id - b.id));
}
