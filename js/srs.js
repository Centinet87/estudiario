// Spaced repetition (simplified SM-2) and date helpers. Pure functions, shared by the app and the tests.
(function (root) {
  const GRADE = { AGAIN: 0, HARD: 1, GOOD: 2, EASY: 3 };
  const START_EASE = 2.5;
  const MIN_EASE = 1.3;
  const LEARNED_DAYS = 3;
  const RETAKE_OFFSETS = [7, 30];

  /** @param {Date} [date] @returns {string} local date as YYYY-MM-DD */
  function today(date = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /** @param {string} isoDate @param {number} days @returns {string} */
  function addDays(isoDate, days) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return today(new Date(y, m - 1, d + days));
  }

  /** @param {string} a @param {string} b @returns {number} whole days from a to b */
  function daysBetween(a, b) {
    const toUtc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
    return Math.round((toUtc(b) - toUtc(a)) / 86400000);
  }

  function newCardState() {
    return { reps: 0, interval: 0, ease: START_EASE, due: null, lapses: 0, goodDays: [], lastReview: null };
  }

  function isNew(card) { return card.reps === 0 && !card.lastReview; }

  /**
   * Returns a new card state after one review; the given card is not changed.
   * @param {object} card @param {number} grade one of GRADE @param {string} day YYYY-MM-DD
   */
  function review(card, grade, day) {
    const next = { ...card, goodDays: [...(card.goodDays || [])], lastReview: day };
    if (grade === GRADE.AGAIN) {
      return { ...next, reps: 0, interval: 0, due: day, lapses: card.lapses + 1, lastLapse: day, ease: Math.max(MIN_EASE, card.ease - 0.2), goodDays: [] };
    }
    if (grade === GRADE.HARD) {
      const interval = Math.max(1, Math.round(card.interval * 1.2));
      return { ...next, reps: card.reps + 1, interval, ease: Math.max(MIN_EASE, card.ease - 0.15), due: addDays(day, interval) };
    }
    const ease = grade === GRADE.EASY ? card.ease + 0.15 : card.ease;
    let interval = card.reps === 0 ? 1 : card.reps === 1 ? 3 : Math.round(card.interval * card.ease);
    if (grade === GRADE.EASY) interval = Math.round(interval * 1.3) + 1;
    if (!next.goodDays.includes(day)) next.goodDays.push(day);
    return { ...next, reps: card.reps + 1, interval, ease, due: addDays(day, interval) };
  }

  /** A card counts as learned after good recalls on 3 different days without a lapse since. */
  function isLearned(card) { return (card.goodDays || []).length >= LEARNED_DAYS; }

  /**
   * Cards to study today: due reviews (oldest first), then new cards up to the daily limit.
   * @param {object[]} cards @param {string} day @param {number} newLimit @param {number} newDoneToday
   */
  function dueQueue(cards, day, newLimit, newDoneToday) {
    const active = cards.filter(c => !c.paused);
    const reviews = active.filter(c => !isNew(c) && c.due && c.due <= day).sort((a, b) => a.due.localeCompare(b.due));
    const fresh = active.filter(isNew).slice(0, Math.max(0, newLimit - newDoneToday));
    return [...reviews, ...fresh];
  }

  // Anki's default: after 8 lapses a card is a "leech" that eats time; better to rewrite or split it.
  const LEECH_LAPSES = 8;
  const isLeech = card => card.lapses >= LEECH_LAPSES;

  const HARD_EASE = 2.3;

  /**
   * Cards you struggle with (failed at least once, or graded "hard" until the ease dropped), worst first.
   * A card graded well today leaves until tomorrow; one failed today stays, so it comes back in the session.
   */
  function hardQueue(cards, day) {
    const isHard = c => !c.paused && !isNew(c) && (c.lapses > 0 || c.ease < HARD_EASE);
    const doneToday = c => c.lastReview === day && c.due > day;
    return cards.filter(c => isHard(c) && !doneToday(c)).sort((a, b) => b.lapses - a.lapses || a.ease - b.ease);
  }

  /** Anki's custom study «review forgotten cards»: failed in the last `days` days, newest lapse first. */
  function forgottenQueue(cards, day, days) {
    const since = addDays(day, -days);
    const doneToday = c => c.lastReview === day && c.due > day;
    return cards.filter(c => !c.paused && c.lastLapse && c.lastLapse > since && !doneToday(c))
      .sort((a, b) => b.lastLapse.localeCompare(a.lastLapse));
  }

  /** Anki's custom study «review ahead»: reviews due in the next `days` days, soonest first. */
  function aheadQueue(cards, day, days) {
    const until = addDays(day, days);
    // Reviewed today means done: a card graded ahead can land inside the window again and would loop.
    return cards.filter(c => !c.paused && !isNew(c) && c.lastReview !== day && c.due && c.due > day && c.due <= until)
      .sort((a, b) => a.due.localeCompare(b.due));
  }

  const CLOZE = /\{\{(.+?)\}\}/g;
  const hasCloze = text => /\{\{.+?\}\}/.test(text);

  /** What a card shows: a cloze card («El {{x}} …») asks with blanks and answers with the hidden words, then its back as a note. */
  function face(card) {
    if (!hasCloze(card.front)) return { front: card.front, back: card.back };
    const hidden = [...card.front.matchAll(CLOZE)].map(m => m[1].trim());
    return { front: card.front.replace(CLOZE, '[ … ]'), back: [hidden.join(' · '), card.back].filter(Boolean).join('\n') };
  }

  /** @param {string} day @returns {string[]} dates for the 1-week and 1-month exam retakes */
  function retakeDates(day) { return RETAKE_OFFSETS.map(n => addDays(day, n)); }

  const REQUEUE_TAIL = 3;

  /** Review session as a rotating deck: the answered card goes to a random spot among the last REQUEUE_TAIL places. */
  function requeue(deck, id, rng = Math.random) {
    const rest = deck.filter(x => x !== id);
    const tail = Math.min(REQUEUE_TAIL, rest.length);
    const at = rest.length - Math.floor(rng() * tail);
    return [...rest.slice(0, at), id, ...rest.slice(at)];
  }

  /** Swiping through the deck without grading: step 1 sends the first card to the back, -1 brings the last one to the front. */
  function rotate(deck, step) {
    if (deck.length < 2) return [...deck];
    return step > 0 ? [...deck.slice(1), deck[0]] : [deck[deck.length - 1], ...deck.slice(0, -1)];
  }

  /** Keeps the deck's order for cards still due, drops the rest and appends due cards it did not have. */
  function syncDeck(deck, dueIds) {
    const due = new Set(dueIds);
    const kept = deck.filter(id => due.has(id));
    return [...kept, ...dueIds.filter(id => !kept.includes(id))];
  }

  const api = { REQUEUE_TAIL, requeue, rotate, syncDeck, GRADE, MIN_EASE, LEARNED_DAYS, today, addDays, daysBetween, newCardState, isNew, review, isLearned, dueQueue, hardQueue, forgottenQueue, aheadQueue, isLeech, LEECH_LAPSES, retakeDates, face, hasCloze };
  root.Srs = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
