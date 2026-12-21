import React, { useMemo, useState } from "react";
import { findSwaps } from "./swapFinder.js";
import { weekendLabel } from "./fairness.js";
import { addressName } from "./config.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MK = MONTHS.map((_, i) => String(i + 1).padStart(2, "0"));
const C = { ink: "#1e293b", soft: "#64748b", line: "#e2e8f0", green: "#1a5632", amber: "#b45309" };

const nth = (n) => (n ? `#${n}` : null);

function emailDraft(s, lbl, signature = "Jegen") {
  const [a, ...others] = s.moves;
  const names = s.moves.map((m) => addressName(m.name));
  const hi = names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const from = (m) => s.moves.find((x) => x.gives.date === m.gets.date && x.gives.service === m.gets.service);
  const lines = s.moves.map((m) => `• ${addressName(m.name)} takes ${lbl(m.gets)}${m.getsRank ? `, which was your #${m.getsRank} choice` : ""} (currently ${addressName(from(m).name)}'s)`);
  const allRanked = s.moves.every((m) => m.getsRank);
  const ask = !allRanked
    ? `${addressName(others[0].name)}, ${lbl(others[0].gets)} was your #${others[0].getsRank} choice. Would you both be able to swap?`
    : others.length === 1
      ? "I found a swap where you'd each get a weekend you had asked for. Would you both be able to swap?"
      : "I found a three-way swap where each of you would get a weekend you had asked for. Would you all be able to swap?";
  return [
    `Hi ${hi},`,
    "",
    `${addressName(a.name)} would like to swap ${lbl(a.gives)}, which wasn't on their list. ${ask}`,
    "",
    ...lines,
    "",
    "Thanks for considering,",
    signature,
  ].join("\n");
}

/**
 * @param forced     [{ name, date, service }] weekends people were given that they didn't rank
 * @param onApply    (moves) => void
 * @param emails     { name: email }
 */
export default function SwapFinder({ weekends, schedule, how, rankings, forced, emails, onApply, onClose }) {
  const wk = useMemo(() => Object.fromEntries(weekends.map((w) => [w.date, w])), [weekends]);
  const lbl = (slot) => `${weekendLabel(wk[slot.date])} (${slot.service})`;
  const allHeld = useMemo(() => {
    const out = [];
    for (const w of weekends) for (const s of ["RNI", "COA"]) { const n = schedule[w.date]?.[s]; if (n) out.push({ name: n, date: w.date, service: s }); }
    return out.sort((a, b) => a.name.localeCompare(b.name) || a.date.localeCompare(b.date));
  }, [weekends, schedule]);

  const [pick, setPick] = useState(() => (forced[0] ? `${forced[0].date}|${forced[0].service}` : ""));
  const [showAll, setShowAll] = useState(false);
  const [avoid, setAvoid] = useState(() => (forced[0] ? [forced[0].date.slice(5, 7)] : []));
  const [draft, setDraft] = useState(null);   // { to, subject, body }

  const choose = (v) => { setPick(v); setDraft(null); if (v) setAvoid([v.slice(5, 7)]); };
  const give = pick ? { date: pick.split("|")[0], service: pick.split("|")[1] } : null;
  const res = useMemo(() => (give ? findSwaps({ weekends, schedule, how, rankings, give, avoidMonths: avoid }) : null),
    [give?.date, give?.service, avoid.join(","), schedule, how, rankings]); // eslint-disable-line react-hooks/exhaustive-deps
  const A = res?.requester;
  const toggleMonth = (m) => setAvoid((v) => (v.includes(m) ? v.filter((x) => x !== m) : [...v, m]));

  const openDraft = (s) => setDraft({
    to: s.moves.map((m) => emails[m.name]).filter(Boolean).join("; "),
    subject: "Possible 2027 weekend swap",
    body: emailDraft(s, lbl),
  });
  const openOutlook = () => {
    const to = draft.to.split(/[;,]\s*/).filter(Boolean).join(";");
    window.location.href = `mailto:${to}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;
  };
  const copyDraft = async () => {
    try { await navigator.clipboard.writeText(draft.body); alert("Copied."); } catch { window.prompt("Copy this email:", draft.body); }
  };
  const apply = (s) => {
    const desc = s.moves.map((m) => `${m.name} takes ${lbl(m.gets)}`).join("\n");
    if (!window.confirm(`Apply this swap to the schedule?\n\n${desc}\n\nOnly do this once everyone has agreed. Remember to click Save afterwards.`)) return;
    onApply(s.moves);
    setDraft(null);
    setPick("");
  };

  const Move = ({ m }) => (
    <div style={{ fontSize: 13, lineHeight: 1.5 }}>
      <b>{m.name}</b> gives up {lbl(m.gives)}
      {m.givesRank ? <span style={{ color: C.soft }}> (their {nth(m.givesRank)}{m.givesHow === "on-service" ? ", on-service priority" : ""})</span>
        : <span style={{ color: C.amber }}> (not on their list)</span>}
      {" → takes "}<b>{lbl(m.gets)}</b>
      {m.getsRank ? <span style={{ color: C.green }}> (their {nth(m.getsRank)} choice)</span> : <span style={{ color: C.amber }}> (not on their list)</span>}
      {m.givesHow === "on-service" && m.givesRank && <span style={{ marginLeft: 6, fontSize: 11, color: C.amber, border: `1px solid ${C.amber}`, borderRadius: 999, padding: "0 6px" }}>gives up an on-service weekend</span>}
    </div>
  );

  const Suggestion = ({ s, i }) => (
    <div style={{ border: `1px solid ${C.line}`, borderRadius: 10, padding: "10px 12px", background: "#fff", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontSize: 11, color: C.soft, fontWeight: 600 }}>OPTION {i + 1} · {s.moves.length === 2 ? "two-way swap" : "three-way swap"}</div>
      {s.moves.map((m) => <Move key={m.name} m={m} />)}
      <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
        <button className="btn btn-green" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => openDraft(s)}>Draft email</button>
        <button className="btn" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => apply(s)}>Apply swap</button>
      </div>
    </div>
  );

  return (
    <div className="modal-overlay" style={{ zIndex: 210 }}>
      <div className="modal" style={{ width: "min(980px, 96vw)", maxHeight: "92vh", overflow: "auto", color: C.ink }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <h3 style={{ margin: 0 }}>🔁 Swap finder</h3>
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        <p style={{ fontSize: 13, color: C.soft, margin: "0 0 12px" }}>
          Pick the weekend someone wants to give up. The finder looks for attendings who ranked that weekend and hold a weekend the requester ranked,
          then for three-way trades. Everyone in a suggestion gets a weekend they ranked. It only suggests who to ask; check with them before applying.
        </p>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Weekend to give up</label>
          <select className="qa-select" value={pick} onChange={(e) => choose(e.target.value)} style={{ minWidth: 260 }}>
            <option value="">Choose…</option>
            {!showAll && forced.length > 0 && <optgroup label="Weekends not on their list">
              {forced.map((f) => <option key={`${f.date}|${f.service}`} value={`${f.date}|${f.service}`}>{f.name} — {lbl(f)}</option>)}
            </optgroup>}
            {showAll && <optgroup label="All assigned weekends">
              {allHeld.map((f) => <option key={`${f.date}|${f.service}`} value={`${f.date}|${f.service}`}>{f.name} — {lbl(f)}</option>)}
            </optgroup>}
          </select>
          <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}>
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show all weekends
          </label>
        </div>

        {A && (
          <div style={{ fontSize: 13, marginBottom: 12 }}>
            <div style={{ marginBottom: 6 }}>Don't give <b>{A}</b> a weekend in <span style={{ color: C.soft }}>(e.g. a vacation month)</span>:</div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {MK.map((m, i) => (
                <button key={m} onClick={() => toggleMonth(m)} className="btn"
                  style={{ padding: "3px 9px", fontSize: 12, background: avoid.includes(m) ? "#fde68a" : undefined, borderColor: avoid.includes(m) ? "#d97706" : undefined, fontWeight: avoid.includes(m) ? 700 : 400 }}>
                  {MONTHS[i]}
                </button>
              ))}
            </div>
          </div>
        )}

        {draft && (
          <div style={{ border: `2px solid ${C.green}`, borderRadius: 10, padding: 12, marginBottom: 14, background: "#f6faf7" }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Email draft</div>
            <label style={{ fontSize: 12, color: C.soft }}>To</label>
            <input className="qa-select" style={{ width: "100%", marginBottom: 6 }} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
            <label style={{ fontSize: 12, color: C.soft }}>Subject</label>
            <input className="qa-select" style={{ width: "100%", marginBottom: 6 }} value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
            <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              style={{ width: "100%", minHeight: 230, fontFamily: "inherit", fontSize: 13, padding: 8, borderRadius: 8, border: `1px solid ${C.line}`, boxSizing: "border-box" }} />
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <button className="btn btn-green" onClick={openOutlook}>Open in Outlook</button>
              <button className="btn" onClick={copyDraft}>Copy</button>
              <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </div>
        )}

        {res && A && (
          <>
            <div style={{ fontSize: 13, color: C.soft, marginBottom: 8 }}>
              {res.rankedBy.length
                ? <>{lbl(give)} was ranked by: <b style={{ color: C.ink }}>{res.rankedBy.join(", ")}</b>.</>
                : <>Nobody else ranked {lbl(give)}, so no trade can be found from the rankings. An email to the group asking for a volunteer is the fallback.</>}
            </div>
            {res.twoWay.length > 0 && <h4 style={{ margin: "10px 0 6px" }}>Two-way swaps ({res.twoWay.length})</h4>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))", gap: 8 }}>
              {res.twoWay.map((s, i) => <Suggestion key={i} s={s} i={i} />)}
            </div>
            {res.threeWay.length > 0 && <h4 style={{ margin: "16px 0 6px" }}>Three-way swaps ({res.threeWay.length})</h4>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))", gap: 8 }}>
              {res.threeWay.map((s, i) => <Suggestion key={i} s={s} i={res.twoWay.length + i} />)}
            </div>
            {res.relaxed.length > 0 && <>
              <h4 style={{ margin: "16px 0 2px" }}>Other options ({res.relaxed.length})</h4>
              <div style={{ fontSize: 12, color: C.soft, marginBottom: 6 }}>
                The other attending ranked {lbl(give)}; the weekend {A} would get in return wasn't on {A}'s list, but is outside the excluded months. Worth offering if {A} just wants to be rid of this one.
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))", gap: 8 }}>
                {res.relaxed.map((s, i) => <Suggestion key={i} s={s} i={res.twoWay.length + res.threeWay.length + i} />)}
              </div>
            </>}
            {res.rankers.length > 0 && (
              <details style={{ marginTop: 14, fontSize: 13 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>Everyone who ranked {lbl(give)} ({res.rankers.length})</summary>
                <ul style={{ margin: "6px 0 0 18px", padding: 0, lineHeight: 1.6 }}>
                  {res.rankers.map((r) => (
                    <li key={r.name}><b>{r.name}</b> (their #{r.rank}) — {r.reason
                      ? <span style={{ color: C.amber }}>no trade: {r.reason}</span>
                      : <span style={{ color: C.green }}>{[r.twoWay && `${r.twoWay} two-way`, r.threeWay && `${r.threeWay} three-way`, r.relaxed && `${r.relaxed} other`].filter(Boolean).join(", ")} option(s)</span>}</li>
                  ))}
                </ul>
              </details>
            )}
            {res.rankedBy.length > 0 && !res.twoWay.length && !res.threeWay.length && !res.relaxed.length && (
              <div style={{ fontSize: 13, color: C.amber }}>
                No trade works where everyone gets a weekend they ranked{avoid.length ? " outside the months you excluded" : ""}. Try un-selecting a month, or ask the people above directly.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
