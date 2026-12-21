// Swap finder: trades that move a weekend someone doesn't want to an attending
// who ranked it, in exchange for a weekend the first person ranked.
// Pure functions (no UI).

const key = (d, s) => `${d}|${s}`;

function cleanRanks(list, wk) {
  const pos = {};
  let i = 0;
  for (const r of [...(list || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))) {
    if (!r || !wk[r.date] || (r.service !== "RNI" && r.service !== "COA")) continue;
    const k = key(r.date, r.service);
    if (pos[k]) continue;
    pos[k] = ++i;
  }
  return pos;
}

/**
 * @param weekends  WEEKENDS
 * @param schedule  { date: { RNI, COA } }
 * @param how       { "date|service": how }
 * @param rankings  { name: [{date, service, rank}] }
 * @param give      { date, service }  the weekend to give away (its current holder is the requester)
 * @param avoidMonths  months ("01".."12", by calendar date) the requester should not be given
 * @param maxResults   cap on suggestions returned
 * @returns { requester, give, twoWay: [...], threeWay: [...], rankedBy: [names who ranked the weekend] }
 *   Each suggestion: { moves: [{ name, gives:{date,service}, gets:{date,service}, getsRank, givesRank, givesHow }], score }
 */
export function findSwaps({ weekends, schedule, how = {}, rankings, give, avoidMonths = [], maxResults = 25 }) {
  const wk = Object.fromEntries(weekends.map((w) => [w.date, w]));
  const holder = {};
  const holds = {};
  for (const w of weekends) for (const s of ["RNI", "COA"]) {
    const n = schedule[w.date]?.[s];
    if (!n) continue;
    holder[key(w.date, s)] = n;
    (holds[n] ||= []).push({ date: w.date, service: s });
  }
  const pos = Object.fromEntries(Object.keys(rankings).map((n) => [n, cleanRanks(rankings[n], wk)]));
  const rk = (n, slot) => pos[n]?.[key(slot.date, slot.service)] || null;
  const A = holder[key(give.date, give.service)];
  if (!A) return { requester: null, give, twoWay: [], threeWay: [], relaxed: [], rankedBy: [], rankers: [] };
  const avoid = new Set(avoidMonths);
  const month = (d) => d.slice(5, 7);

  // Can `n`, giving up `out`, take `inn` without working both sides of one weekend?
  const fits = (n, out, inn) => !(holds[n] || []).some((h) => h.date === inn.date && !(h.date === out.date && h.service === out.service));
  const okForA = (slot) => !avoid.has(month(slot.date)) && !avoid.has(wk[slot.date]?.month);
  const mv = (name, gives, gets) => ({
    name, gives, gets, getsRank: rk(name, gets), givesRank: rk(name, gives), givesHow: how[key(gives.date, gives.service)] || null,
  });
  // Lower is better: how far down each person's list the new weekend is, plus how much better the weekend they gave up was.
  const cost = (moves) => moves.reduce((s, m) => {
    const getR = m.getsRank ?? 60;
    const loss = m.givesRank ? Math.max(0, m.givesRank < getR ? getR - m.givesRank : 0) : 0;
    return s + getR + loss * 0.5 + (m.givesHow === "on-service" && m.name !== A ? 6 : 0);
  }, 0);

  const X = { date: give.date, service: give.service };
  const rankedBy = Object.keys(pos).filter((n) => n !== A && rk(n, X));

  // Two-way: B ranked X; A ranked one of B's weekends Y.
  const twoWay = [];
  for (const B of rankedBy) {
    for (const Y of holds[B] || []) {
      if (!rk(A, Y) || !okForA(Y)) continue;
      if (!fits(A, X, Y) || !fits(B, Y, X)) continue;
      const moves = [mv(A, X, Y), mv(B, Y, X)];
      twoWay.push({ moves, score: cost(moves) });
    }
  }

  // Three-way: B ranked X; C ranked B's weekend Y; A ranked C's weekend Z.
  const threeWay = [];
  for (const B of rankedBy) {
    for (const Y of holds[B] || []) {
      if (!fits(B, Y, X)) continue;
      for (const C of Object.keys(pos)) {
        if (C === A || C === B || !rk(C, Y)) continue;
        for (const Z of holds[C] || []) {
          if (!rk(A, Z) || !okForA(Z)) continue;
          if (!fits(C, Z, Y) || !fits(A, X, Z)) continue;
          const moves = [mv(A, X, Z), mv(B, Y, X), mv(C, Z, Y)];
          threeWay.push({ moves, score: cost(moves) });
        }
      }
    }
  }

  // Relaxed: B ranked X, and A takes any of B's weekends outside A's excluded months
  // (A only wants to be rid of X; the weekend A gets need not be on A's list).
  const relaxed = [];
  for (const B of rankedBy) {
    for (const Y of holds[B] || []) {
      if (rk(A, Y) || !okForA(Y)) continue;          // ranked ones are already in twoWay
      if (!fits(A, X, Y) || !fits(B, Y, X)) continue;
      const moves = [mv(A, X, Y), mv(B, Y, X)];
      relaxed.push({ moves, score: (rk(B, X) || 60) + (rk(B, Y) ? Math.max(0, rk(B, X) - rk(B, Y)) * 0.5 : 0) });
    }
  }

  // Why each person who ranked X has no trade.
  const rankers = rankedBy.map((B) => {
    const n2 = twoWay.filter((t) => t.moves[1].name === B).length;
    const n3 = threeWay.filter((t) => t.moves[1].name === B).length;
    const nr = relaxed.filter((t) => t.moves[1].name === B).length;
    let reason = null;
    if (!n2 && !n3 && !nr) {
      const otherSide = (holds[B] || []).some((h) => h.date === X.date);
      const theirs = holds[B] || [];
      if (otherSide) reason = `already works the ${X.service === "RNI" ? "COA" : "RNI"} side that weekend`;
      else if (!theirs.length) reason = "has no weekends to trade";
      else if (theirs.every((Y) => !okForA(Y))) reason = "all their weekends are in the excluded months";
      else reason = `every weekend they have clashes with one ${A} already works`;
    }
    return { name: B, rank: rk(B, X), twoWay: n2, threeWay: n3, relaxed: nr, reason };
  }).sort((a, b) => a.rank - b.rank);

  const sortCut = (l) => l.sort((a, b) => a.score - b.score).slice(0, maxResults);
  return { requester: A, give: X, twoWay: sortCut(twoWay), threeWay: sortCut(threeWay), relaxed: sortCut(relaxed), rankedBy, rankers };
}

/** Apply a suggestion's moves to a schedule (returns a new schedule). */
export function applySwap(schedule, moves) {
  const next = JSON.parse(JSON.stringify(schedule));
  for (const m of moves) {
    (next[m.gets.date] ||= {})[m.gets.service] = m.name;
  }
  return next;
}
