// Fairness analysis of an allocation: per-person outcome vs. what they asked
// for and ranked, plus group-level summary. Pure functions (no UI).

const slotKey = (d, s) => `${d}|${s}`;

function cleanPrefs(list, wk) {
  const seen = new Set();
  return (list || [])
    .filter((r) => r && wk[r.date] && (r.service === "RNI" || r.service === "COA"))
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
    .filter((r) => { const k = slotKey(r.date, r.service); if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * @param names     all attending names
 * @param weekends  WEEKENDS from config
 * @param schedule  { date: { RNI, COA } }
 * @param how       { "date|service": "on-service"|"ranked"|"shortfall"|"leftover"|"edited" }
 * @param rankings  { name: [{date, service, rank}] }
 * @param requests  { name: {type, n} }  (missing = did not submit)
 * @param targets   { name: number }
 */
export function analyzeFairness({ names, weekends, schedule, how, rankings, requests, targets }) {
  const wk = Object.fromEntries(weekends.map((w) => [w.date, w]));
  const holder = {};      // slot -> name
  const holds = {};       // name -> [{date, service, how}]
  names.forEach((n) => (holds[n] = []));
  for (const w of weekends) {
    for (const s of ["RNI", "COA"]) {
      const n = schedule[w.date]?.[s];
      if (!n) continue;
      holder[slotKey(w.date, s)] = n;
      (holds[n] ||= []).push({ date: w.date, service: s, how: how?.[slotKey(w.date, s)] || "edited" });
    }
  }

  const people = names.map((n) => {
    const prefs = cleanPrefs(rankings[n], wk);
    const pos = Object.fromEntries(prefs.map((r, i) => [slotKey(r.date, r.service), i + 1]));
    const mine = holds[n] || [];
    const target = targets[n] || 0;
    const got = mine.length;
    const fromRanks = mine.filter((x) => pos[slotKey(x.date, x.service)]);
    const onService = fromRanks.filter((x) => x.how === "on-service").length;
    const notRanked = mine.filter((x) => !pos[slotKey(x.date, x.service)]);
    const ranksGot = fromRanks.map((x) => pos[slotKey(x.date, x.service)]).sort((a, b) => a - b);
    const topN = Math.min(target, prefs.length);
    const topHit = prefs.slice(0, topN).filter((r) => holder[slotKey(r.date, r.service)] === n).length;
    const holidays = mine.filter((x) => wk[x.date].paid).length;

    // Why ranked weekends they ranked above their lowest one received (or all, if short) went elsewhere.
    // If they were short or given unranked weekends, explain every ranked weekend they didn't get.
    const notRankedCount = mine.filter((x) => !pos[slotKey(x.date, x.service)]).length;
    const worst = got >= target && !notRankedCount && ranksGot.length ? ranksGot[ranksGot.length - 1] : prefs.length;
    const lost = { onService: 0, other: 0, sameWeekend: 0, holiday: 0 };
    const myDates = new Set(mine.map((x) => x.date));
    prefs.slice(0, worst).forEach((r) => {
      const h = holder[slotKey(r.date, r.service)];
      if (h === n) return;
      if (myDates.has(r.date)) { lost.sameWeekend++; return; }
      const hHow = how?.[slotKey(r.date, r.service)];
      if (hHow === "on-service") lost.onService++;
      else if (wk[r.date].paid) lost.holiday++;
      else lost.other++;
    });

    const req = requests[n];
    const flags = [];
    if (req && target > 0 && got < target) flags.push("short");
    if (notRanked.some((x) => x.how !== "edited")) flags.push("unranked");
    return {
      name: n, request: req || null, submitted: !!req, target, ranked: prefs.length, got,
      fromRanks: fromRanks.length, onService, ranked_: fromRanks.length - onService,
      notRanked, topN, topHit, topRate: topN ? topHit / topN : null,
      avgRank: ranksGot.length ? ranksGot.reduce((a, b) => a + b, 0) / ranksGot.length : null,
      holidays, lost, flags,
    };
  });

  // Flag those whose top-choice rate is well below the group's.
  const rates = people.filter((p) => p.topRate !== null).map((p) => p.topRate).sort((a, b) => a - b);
  const median = rates.length ? rates[Math.floor(rates.length / 2)] : null;
  people.forEach((p) => {
    if (p.topRate !== null && median !== null && p.topN >= 2 && p.topRate < Math.min(0.5, median - 0.25)) p.flags.push("lowTop");
  });

  const active = people.filter((p) => p.target > 0);
  const filled = Object.keys(holder).length;
  const fromRanksTotal = people.reduce((s, p) => s + p.fromRanks, 0);
  const hol = active.map((p) => p.holidays);
  const holidaySlots = weekends.filter((w) => w.paid).length * 2;
  const summary = {
    slots: weekends.length * 2,
    filled,
    fromRanks: fromRanksTotal,
    fromRanksPct: filled ? fromRanksTotal / filled : 0,
    unranked: filled - fromRanksTotal,
    activeCount: active.length,
    metNumber: active.filter((p) => p.got >= p.target).length,
    medianTop: median,
    allTop: active.reduce((s, p) => s + p.topHit, 0),
    allTopN: active.reduce((s, p) => s + p.topN, 0),
    holidaySlots,
    holidayMin: hol.length ? Math.min(...hol) : 0,
    holidayMax: hol.length ? Math.max(...hol) : 0,
    flagged: people.filter((p) => p.flags.length).length,
  };
  return { people, summary };
}

/** Stable pseudo-random ordering for anonymous labels (not alphabetical). */
export function anonLabels(names, seed = "anon") {
  const h = (s) => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
  const order = [...names].sort((a, b) => h(seed + a) - h(seed + b));
  return Object.fromEntries(order.map((n, i) => [n, `Attending ${String.fromCharCode(65 + i)}`]));
}
