// Study statistics in the style of Anki: true retention, upcoming reviews and card maturity. Pure functions.
(function (root) {
  const Srs = root.Srs || require('./srs.js');
  const MATURE_DAYS = 21;

  /** Share of reviews not failed over the last `days` days; rate is null with no reviews. */
  function retention(activity, day, days) {
    let reviews = 0;
    let fails = 0;
    for (let i = 0; i < days; i++) {
      const a = activity[Srs.addDays(day, -i)];
      if (!a) continue;
      reviews += a.reviews || 0;
      fails += a.fails || 0;
    }
    return { reviews, fails, rate: reviews ? (reviews - fails) / reviews : null };
  }

  /** Reviews due on each of the next `days` days (index 0 is today, overdue included). */
  function forecast(cards, day, days) {
    const counts = Array(days).fill(0);
    for (const c of cards) {
      if (c.paused || Srs.isNew(c) || !c.due) continue;
      const offset = Math.max(0, Srs.daysBetween(day, c.due));
      if (offset < days) counts[offset]++;
    }
    return counts;
  }

  /** New, learning, and mature (next review 21+ days away, as in Anki) cards. */
  function maturity(cards) {
    const out = { fresh: 0, learning: 0, mature: 0 };
    for (const c of cards) {
      if (Srs.isNew(c)) out.fresh++;
      else if (c.interval >= MATURE_DAYS) out.mature++;
      else out.learning++;
    }
    return out;
  }

  const api = { MATURE_DAYS, retention, forecast, maturity };
  root.Stats = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
