// Question pool for minigames and the weekly quiz: cards plus multiple choice exam questions. Pure functions.
(function (root) {
  const Srs = root.Srs || require('./srs.js');
  const WEEK = 7;

  function normalize(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function shuffle(items, rng = Math.random) {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** @returns {{id:string,prompt:string,answer:string,subjectId:string,lapses:number,lastReview:string|null}[]} */
  function buildPool(state, subjectId) {
    const inSubject = x => !subjectId || x.subjectId === subjectId;
    const fromExams = state.exams.filter(e => inSubject(e) && !e.generated).flatMap(e => e.questions
      .filter(q => q.options && q.answer)
      .map(q => ({ id: `e:${e.id}:${q.n}`, prompt: q.text, answer: (q.options.find(o => o.key === q.answer) || {}).text || '', explanation: q.explanation || '', subjectId: e.subjectId, lapses: 0, lastReview: null })))
      .filter(i => i.answer);
    // A card copied from an exam question reads «b) text. explanation»; it plays with the exam's clean option instead.
    const examItem = new Map(fromExams.map(i => [normalize(i.prompt), i]));
    // Image cards need their picture: text-only games and exams leave them out.
    const fromCards = state.cards.filter(c => inSubject(c) && !c.occlusion).map(c => {
      const own = { id: `c:${c.id}`, prompt: Srs.face(c).front, answer: Srs.face(c).back, subjectId: c.subjectId, lapses: c.lapses || 0, lastReview: c.lastReview || null };
      const exam = examItem.get(normalize(own.prompt));
      return exam ? { ...own, answer: exam.answer, explanation: exam.explanation } : own;
    });
    const seen = new Set();
    return [...fromCards, ...fromExams].filter(i => {
      const key = normalize(i.prompt);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /** Right answer plus distinct wrong answers taken from the rest of the pool, shuffled. */
  function choices(item, pool, count = 4, rng = Math.random) {
    const used = new Set([normalize(item.answer)]);
    const wrong = [];
    for (const other of shuffle(pool, rng)) {
      const key = normalize(other.answer);
      if (wrong.length === count - 1) break;
      if (!used.has(key)) { used.add(key); wrong.push(other.answer); }
    }
    return shuffle([item.answer, ...wrong], rng);
  }

  const OPTION_ANSWER = /^\s*[a-e]\)\s/i;
  const hasOptions = text => (String(text).match(/(^|\s)[a-e]\)\s/gi) || []).length >= 2;

  /** Pairs game: theory only. Drops exam questions, cards copied from them and anything that reads as a multiple choice question. */
  function theoryItems(state, pool) {
    const examQuestions = new Set(state.exams.filter(e => !e.generated).flatMap(e => e.questions.map(q => normalize(q.text))));
    return pool.filter(i => i.id.startsWith('c:') && !examQuestions.has(normalize(i.prompt)) && !OPTION_ANSWER.test(i.answer) && !hasOptions(i.prompt));
  }

  const isLetter = ch => /[a-z0-9]/.test(normalize(ch));

  function maskAnswer(answer, guessed) {
    return [...answer].map(ch => (isLetter(ch) && !guessed.has(normalize(ch)) ? '_' : ch)).join('');
  }

  const isSolved = (answer, guessed) => !maskAnswer(answer, guessed).includes('_');

  /** Hangman needs short answers made of letters, digits, spaces and light punctuation. */
  function hangmanItems(pool) {
    return pool.filter(i => {
      const n = normalize(i.answer);
      return n.length >= 3 && n.length <= 28 && /^[a-z0-9 ,.\-]+$/.test(n);
    });
  }

  /** Sunday quiz: most failed and recently studied cards first, then exam questions, mixed. */
  function weeklyQuiz(state, day, size = 15, rng = Math.random) {
    const pool = buildPool(state, null);
    const recent = i => i.lastReview && Srs.daysBetween(i.lastReview, day) <= WEEK;
    const lapsed = pool.filter(i => i.lapses > 0).sort((a, b) => b.lapses - a.lapses);
    const priority = [...lapsed, ...shuffle(pool.filter(i => recent(i) && !i.lapses), rng)];
    const rest = shuffle(pool.filter(i => !priority.includes(i)), rng);
    return shuffle([...priority, ...rest].slice(0, size), rng);
  }

  const KEYS = 'abcd';

  /** Card as a question with KEYS.length options; the wrong ones are answers of other cards of the same subject. */
  function cardQuestion(card, cards, rng) {
    const { front, back } = Srs.face(card);
    const others = cards.filter(c => c.subjectId === card.subjectId && c.id !== card.id).map(c => ({ answer: Srs.face(c).back }));
    const options = choices({ answer: back }, others, KEYS.length, rng).map((text, i) => ({ key: KEYS[i], text }));
    if (options.length < KEYS.length) return null;
    return { text: front, options, answer: options.find(o => o.text === back).key, explanation: '', subjectId: card.subjectId };
  }

  /** Questions for a generated exam: exam questions keep their own options, cards become 4-option questions. Failed first, then due, then random. */
  function generateQuestions(state, subjectIds, day, size = 20, rng = Math.random) {
    const inScope = x => subjectIds.includes(x.subjectId);
    const sourceExams = state.exams.filter(e => !e.generated);
    const fromExam = new Set(sourceExams.flatMap(e => e.questions.map(q => normalize(q.text))));
    const cards = state.cards.filter(c => inScope(c) && !c.occlusion && !fromExam.has(normalize(c.front)) && !OPTION_ANSWER.test(c.back) && !hasOptions(c.front));
    const cardByFront = new Map(state.cards.filter(inScope).map(c => [normalize(c.front), c]));
    const items = [
      ...sourceExams.filter(inScope).flatMap(e => e.questions
        .filter(q => q.options && q.options.length > 1 && q.options.some(o => o.key === q.answer))
        .map(q => ({ make: () => ({ text: q.text, options: q.options, answer: q.answer, explanation: q.explanation || '', ...(q.steps ? { steps: q.steps } : {}), subjectId: e.subjectId }), front: normalize(q.text) }))),
      ...cards.map(c => ({ make: () => cardQuestion(c, cards, rng), front: normalize(c.front) })),
    ];
    const seen = new Set();
    const unique = items.filter(i => !seen.has(i.front) && seen.add(i.front));
    const card = i => cardByFront.get(i.front) || {};
    const lapsed = unique.filter(i => card(i).lapses > 0).sort((a, b) => card(b).lapses - card(a).lapses);
    const due = shuffle(unique.filter(i => !lapsed.includes(i) && !Srs.isNew(card(i)) && card(i).due && card(i).due <= day), rng);
    const rest = shuffle(unique.filter(i => !lapsed.includes(i) && !due.includes(i)), rng);
    const picked = [];
    for (const item of [...lapsed, ...due, ...rest]) {
      if (picked.length === size) break;
      const q = item.make();
      if (q) picked.push(q);
    }
    return shuffle(picked, rng).map((q, i) => ({ ...q, n: i + 1 }));
  }

  const ENDLESS_START = 15;
  const ENDLESS_FLOOR = 5;

  /** Seconds for the next question of the endless game: half a second less per hit, down to a floor. */
  function endlessSeconds(hits) { return Math.max(ENDLESS_FLOOR, ENDLESS_START - Math.floor(hits / 2)); }

  const SENTENCE = /(?<=[.!?])\s+(?=\S)/;

  /**
   * How to reach the answer after a miss: read the question, rule out each wrong option (saying which question it answers),
   * then the answer and its explanation split into sentences.
   * @returns {{title:string, text?:string, lines?:string[]}[]}
   */
  function solutionSteps(item, options, pool) {
    const right = normalize(item.answer);
    const owner = text => pool.find(p => p !== item && normalize(p.answer) === normalize(text));
    const ruledOut = options.filter(o => normalize(o) !== right).map(o => {
      const other = owner(o);
      return { kind: 'discard', title: 'Descarta', text: o, note: other ? `Es la respuesta de otra pregunta: «${other.prompt}»` : 'No corresponde a lo que se pregunta.' };
    });
    const why = String(item.explanation || '').trim().split(SENTENCE).filter(Boolean);
    return [
      { kind: 'question', title: 'Lee la pregunta', text: item.prompt },
      ...ruledOut,
      { kind: 'answer', title: 'La respuesta', text: item.answer },
      ...(why.length ? [{ kind: 'why', title: 'Por qué', lines: why }] : []),
    ];
  }

  /** Splits an answer for display: the first line's first sentence leads, every other sentence or line is a detail. */
  function answerParts(text) {
    const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
    const [first = '', ...rest] = lines;
    const [lead = '', ...more] = first.split(SENTENCE);
    return { lead, details: [...more, ...rest.flatMap(l => l.split(SENTENCE))] };
  }

  /** Cards holding every word of the query (any order, no accents or case), question hits first. */
  function searchCards(cards, query, limit = Infinity) {
    const words = normalize(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const card of cards) {
      const front = normalize(card.front);
      const text = `${front} ${normalize(card.back)}`;
      if (words.every(w => text.includes(w))) hits.push({ card, inFront: words.filter(w => front.includes(w)).length });
    }
    // Stable sort: equal scores keep the cards' own order.
    return hits.sort((a, b) => b.inFront - a.inFront).slice(0, limit).map(hit => hit.card);
  }

  /** Right answers per subject, in the order subjects first appear. answers: question number → chosen key. */
  function scoreBySubject(questions, answers) {
    const rows = new Map();
    for (const q of questions) {
      const row = rows.get(q.subjectId) || { subjectId: q.subjectId, right: 0, total: 0 };
      rows.set(q.subjectId, { ...row, right: row.right + (answers.get(q.n) === q.answer ? 1 : 0), total: row.total + 1 });
    }
    return [...rows.values()];
  }

  const api = { scoreBySubject, searchCards, answerParts, endlessSeconds, solutionSteps, normalize, shuffle, buildPool, choices, theoryItems, maskAnswer, isSolved, hangmanItems, weeklyQuiz, generateQuestions };
  root.Pool = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
