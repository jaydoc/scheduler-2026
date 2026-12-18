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
    // Only weekends they got from their own list count as "already had the other side" (a gap-filler came later).
    const myDates = new Set(mine.filter((x) => pos[slotKey(x.date, x.service)]).map((x) => x.date));
    prefs.slice(0, worst).forEach((r) => {
      const h = holder[slotKey(r.date, r.service)];
      if (h === n) return;
      if (myDates.has(r.date)) { lost.sameWeekend++; return; }
      const hHow = how?.[slotKey(r.date, r.service)];
      if (hHow === "on-service") lost.onService++;
      else if (wk[r.date].paid) lost.holiday++;
      else lost.other++;
    });

    // Per-choice outcome, in their rank order.
    const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const choices = prefs.map((r, i) => {
      const k = slotKey(r.date, r.service);
      const h = holder[k];
      const hHow = how?.[k];
      const w = wk[r.date];
      let outcome, reason;
      if (h === n) { outcome = "got"; reason = hHow === "on-service" ? "on-service priority" : hHow === "edited" ? "assigned by the scheduler" : "from your rankings"; }
      else if (myDates.has(r.date)) { outcome = "conflict"; reason = `you already had the ${r.service === "RNI" ? "COA" : "RNI"} side that weekend`; }
      else if (!h) { outcome = "open"; reason = "left open"; }
      else if (hHow === "edited") { outcome = "lost"; reason = "reassigned by the scheduler"; }
      else if (hHow === "on-service") { outcome = "lost"; reason = `went to the attending on ${r.service} service in ${MONTHS_FULL[+w.month - 1]} (on-service priority)`; }
      else if (i + 1 > worst) { outcome = "notNeeded"; reason = "not needed: you had already reached your number"; }
      else if (w.paid) { outcome = "lost"; reason = "went to another attending who ranked it (holiday weekends are spread out, and turns go to whoever is furthest from their number)"; }
      else { outcome = "lost"; reason = "went to another attending who ranked it and was further from their number at that point"; }
      return { rank: i + 1, date: r.date, service: r.service, outcome, reason };
    });
    const assigned = [...mine].sort((a, b) => a.date.localeCompare(b.date)).map((x) => ({
      ...x, rank: pos[slotKey(x.date, x.service)] || null, holiday: wk[x.date].paid ? wk[x.date].detail : null,
    }));

    const req = requests[n];
    const flags = [];
    if (req && target > 0 && got < target) flags.push("short");
    if (notRanked.some((x) => x.how !== "edited")) flags.push("unranked");
    return {
      name: n, request: req || null, submitted: !!req, target, ranked: prefs.length, got,
      fromRanks: fromRanks.length, onService, ranked_: fromRanks.length - onService,
      notRanked, topN, topHit, topRate: topN ? topHit / topN : null,
      avgRank: ranksGot.length ? ranksGot.reduce((a, b) => a + b, 0) / ranksGot.length : null,
      holidays, lost, flags, choices, assigned,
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

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Jan 16–18" style label for a weekend. */
export function weekendLabel(w) {
  if (!w) return "";
  if (/[A-Za-z]/.test(w.day)) return w.day;
  return `${MON[+w.date.slice(5, 7) - 1]} ${String(w.day).replace("-", "–")}`;
}

/**
 * Plain-text personal summary an attending can be emailed.
 * @param p        one entry of analyzeFairness().people
 * @param weekends WEEKENDS
 * @param opts     { firstName, share: {level}, signature }
 */
export function personalSummary(p, weekends, { greeting, level, signature = "Jegen" } = {}) {
  const wk = Object.fromEntries(weekends.map((w) => [w.date, w]));
  const lbl = (d, s) => `${weekendLabel(wk[d])} (${s})`;
  const L = [];
  L.push(`Hi ${greeting},`, "");
  L.push("Here's how your 2027 weekend preferences were handled.", "");
  const req = p.request;
  if (!req || p.target === 0) {
    L.push("You didn't ask for any weekends, so none were assigned to you.");
  } else {
    const asked = req.type === "max" ? '"as many as possible"' : `${req.n} weekend${req.n === 1 ? "" : "s"}`;
    if (req.type === "number" && req.n > p.target) {
      L.push(`You asked for ${asked}. More weekends were requested than there are slots, so everyone asking for more than the equal share was set to that share: ${p.target}.`);
    } else if (req.type === "max") {
      L.push(`You asked for ${asked}; the equal share for that group came to ${level ?? p.target}${p.target > (level ?? p.target) ? ", and you received one of the few extra weekends left over" : ""}.`);
    } else {
      L.push(`You asked for ${asked}.`);
    }
    const fromOS = p.assigned.filter((x) => x.rank && x.how === "on-service").length;
    const fromR = p.assigned.filter((x) => x.rank && x.how !== "on-service").length;
    const unr = p.assigned.filter((x) => !x.rank).length;
    L.push(`You ranked ${p.ranked} weekend${p.ranked === 1 ? "" : "s"} and received ${p.got}: ` +
      [fromOS && `${fromOS} through on-service priority`, fromR && `${fromR} from your other rankings`, unr && `${unr} you didn't rank`].filter(Boolean).join(", ") + ".");
    L.push("", "YOUR WEEKENDS");
    for (const x of p.assigned) {
      const bits = [];
      if (x.rank) bits.push(`your #${x.rank} choice`);
      else bits.push("not on your list; assigned to bring you up to your number");
      if (x.rank && x.how === "on-service") bits.push("on-service priority");
      if (x.holiday) bits.push(`${x.holiday} holiday`);
      L.push(`• ${lbl(x.date, x.service)} – ${bits.join(", ")}`);
    }
    const missed = p.choices.filter((c) => c.outcome !== "got" && c.outcome !== "notNeeded");
    const notNeeded = p.choices.filter((c) => c.outcome === "notNeeded");
    if (missed.length) {
      L.push("", "RANKED CHOICES YOU DIDN'T GET");
      for (const c of missed) L.push(`• #${c.rank} ${lbl(c.date, c.service)} – ${c.reason}`);
    }
    if (notNeeded.length) {
      const a = notNeeded[0].rank, b = notNeeded[notNeeded.length - 1].rank;
      L.push("", a === b ? `Your choice #${a} wasn't needed once you reached your number.` : `Your choices #${a}–#${b} weren't needed once you reached your number.`);
    }
    if (unr) L.push("", "If you'd prefer different weekends in place of the ones you didn't rank, let me know and I'll see what swaps are possible.");
  }
  L.push("", "Thanks,", signature);
  return L.join("\n");
}

// ---------- HTML email version (Outlook-friendly: tables + bgcolor, inline styles) ----------
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const EC = { priority: "#1e7d46", own: "#5cc285", unranked: "#e89b0c", short: "#b91c1c", track: "#eef2f6", ink: "#1e293b", soft: "#64748b", line: "#e2e8f0", brand: "#1a5632" };

/**
 * Rich HTML version of personalSummary, for pasting into Outlook.
 * Built only from tables, bgcolor cells and spacer rows: Outlook drops CSS margins,
 * inline-block and paragraph spacing when pasted.
 * @param scale  bar length in weekends (largest number in the group), so bars are comparable
 */
export function personalEmailHtml(p, weekends, { greeting, level, signature = "Jegen", scale } = {}) {
  const wk = Object.fromEntries(weekends.map((w) => [w.date, w]));
  const lbl = (d, s) => `${weekendLabel(wk[d])} (${s})`;
  const F = "font-family:Calibri,Arial,sans-serif;";
  const txt = (html, { size = 11, color = EC.ink, bold = false } = {}) =>
    `<span style="${F}font-size:${size}pt;color:${color};${bold ? "font-weight:bold;" : ""}">${html}</span>`;
  const row = (inner) => `<tr><td style="${F}padding:0">${inner}</td></tr>`;
  const space = (h = 12) => `<tr><td height="${h}" style="height:${h}px;font-size:1px;line-height:1px">&nbsp;</td></tr>`;
  const sw = (c, w = 12, h = 12) => `<td width="${w}" height="${h}" bgcolor="${c}" style="width:${w}px;height:${h}px;background:${c};font-size:1px;line-height:1px">&nbsp;</td>`;
  const gapTd = (w) => `<td width="${w}" style="width:${w}px;font-size:1px">&nbsp;</td>`;
  const heading = (t) => row(txt(t, { size: 12, color: EC.brand, bold: true }));

  const out = [`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">`];
  out.push(row(txt(`Hi ${esc(greeting)},`)), space(10));
  out.push(row(txt("Here's how your 2027 weekend preferences were handled.")), space(10));
  const req = p.request;
  if (!req || p.target === 0) {
    out.push(row(txt("You didn't ask for any weekends, so none were assigned to you.")), space(14));
  } else {
    const asked = req.type === "max" ? '"as many as possible"' : `${req.n} weekend${req.n === 1 ? "" : "s"}`;
    let line = `You asked for <b>${asked}</b>.`;
    if (req.type === "number" && req.n > p.target) line = `You asked for <b>${asked}</b>. More weekends were requested than there are slots, so everyone asking for more than the equal share was set to that share: <b>${p.target}</b>.`;
    else if (req.type === "max") line = `You asked for <b>${asked}</b>; the equal share for that group came to <b>${level ?? p.target}</b>${p.target > (level ?? p.target) ? ", and you received one of the few extra weekends left over" : ""}.`;
    out.push(row(txt(line)), space(14));

    const fromOS = p.assigned.filter((x) => x.rank && x.how === "on-service").length;
    const fromR = p.assigned.filter((x) => x.rank && x.how !== "on-service").length;
    const unr = p.assigned.filter((x) => !x.rank).length;
    const short = Math.max(0, p.target - p.got);

    // Summary line
    out.push(heading("Summary"), space(6));
    out.push(row(txt(`You ranked <b>${p.ranked}</b> weekend${p.ranked === 1 ? "" : "s"} and received <b>${p.got} of ${p.target}</b>.`)), space(8));

    // Bar
    const BAR = 420;
    const S = Math.max(scale || 0, p.target, p.got, 1);
    const px = (n) => Math.max(6, Math.round((n / S) * BAR));
    const segs = [[fromOS, EC.priority], [fromR, EC.own], [unr, EC.unranked], [short, EC.short]].filter(([n]) => n > 0);
    const used = segs.reduce((a, [n]) => a + px(n) + 3, 0);
    const bar = [`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>`];
    segs.forEach(([n, c], i) => { bar.push(sw(c, px(n), 18)); if (i < segs.length - 1) bar.push(gapTd(3)); });
    if (BAR - used > 0) { bar.push(gapTd(3)); bar.push(sw(EC.track, BAR - used, 18)); }
    bar.push(`</tr></table>`);
    out.push(row(bar.join("")), space(8));

    // Legend: one row per category, with counts
    const legendRows = [
      [EC.priority, `${fromOS} through on-service priority (weekends you ranked in your own service month)`, fromOS],
      [EC.own, `${fromR} from your other rankings`, fromR],
      [EC.unranked, `${unr} not on your list (assigned to bring you up to your number)`, unr],
      [EC.short, `${short} short of your number`, short],
    ].filter((x) => x[2] > 0);
    const leg = [`<table role="presentation" cellpadding="0" cellspacing="0" border="0">`];
    legendRows.forEach(([c, t], i) => {
      leg.push(`<tr>${sw(c)}${gapTd(8)}<td style="${F}padding:0">${txt(t, { size: 10 })}</td></tr>`);
      if (i < legendRows.length - 1) leg.push(`<tr><td colspan="3" height="4" style="height:4px;font-size:1px;line-height:1px">&nbsp;</td></tr>`);
    });
    leg.push(`</table>`);
    out.push(row(leg.join("")), space(18));

    const th = (t) => `<td style="${F}padding:4px 10px 4px 0;border-bottom:1px solid #94a3b8">${txt(t, { size: 10, color: EC.soft, bold: true })}</td>`;
    const td = (html, nowrap = false) => `<td ${nowrap ? "nowrap " : ""}style="${F}padding:4px 10px 4px 0;border-bottom:1px solid ${EC.line};vertical-align:top">${html}</td>`;

    // Your weekends
    out.push(heading("Your weekends"), space(6));
    const t1 = [`<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td width="12"></td>${gapTd(8)}${th("Weekend")}${th("How you got it")}</tr>`];
    for (const x of p.assigned) {
      const c = !x.rank ? EC.unranked : x.how === "on-service" ? EC.priority : EC.own;
      const how = (x.rank ? `Your #${x.rank} choice${x.how === "on-service" ? " (on-service priority)" : ""}` : "Not on your list; assigned to bring you up to your number") + (x.holiday ? ` · ${esc(x.holiday)} holiday` : "");
      t1.push(`<tr>${sw(c)}${gapTd(8)}${td(txt(`<b>${esc(lbl(x.date, x.service))}</b>`), true)}${td(txt(how))}</tr>`);
    }
    t1.push(`</table>`);
    out.push(row(t1.join("")), space(18));

    // Missed choices
    const missed = p.choices.filter((c) => c.outcome !== "got" && c.outcome !== "notNeeded");
    const notNeeded = p.choices.filter((c) => c.outcome === "notNeeded");
    if (missed.length) {
      out.push(heading("Ranked choices you didn't get"), space(6));
      const t2 = [`<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>${th("Your rank")}${th("Weekend")}${th("Why")}</tr>`];
      for (const c of missed) {
        const why = c.reason.charAt(0).toUpperCase() + c.reason.slice(1);
        t2.push(`<tr>${td(txt(`#${c.rank}`), true)}${td(txt(esc(lbl(c.date, c.service))), true)}${td(txt(esc(why)))}</tr>`);
      }
      t2.push(`</table>`);
      out.push(row(t2.join("")), space(14));
    }
    if (notNeeded.length) {
      const a = notNeeded[0].rank, b = notNeeded[notNeeded.length - 1].rank;
      out.push(row(txt(`${a === b ? `Your choice #${a} wasn't needed` : `Your choices #${a}–#${b} weren't needed`} once you reached your number.`, { color: EC.soft })), space(14));
    }
    if (unr) out.push(row(txt("If you'd prefer different weekends in place of the ones you didn't rank, let me know and I'll see what swaps are possible.")), space(14));
  }
  out.push(row(txt("Thanks,")), row(txt(esc(signature))));
  out.push(`</table>`);
  return out.join("");
}
