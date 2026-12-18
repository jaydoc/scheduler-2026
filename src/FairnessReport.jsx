import React from "react";
import { anonLabels } from "./fairness.js";

// Inline styles only, so the same markup can be saved as a standalone HTML file.
const C = { green: "#1a5632", mid: "#5f9e74", gold: "#fdb913", gray: "#94a3b8", ink: "#1e293b", soft: "#64748b", line: "#e2e8f0" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (d) => { const [, m, dd] = d.split("-"); return `${MONTHS[+m - 1]} ${+dd}`; };
const reqLabel = (r) => (!r ? "did not submit" : r.type === "max" ? "as many as possible" : `${r.n}`);
const pct = (x) => `${Math.round(x * 100)}%`;

function Tile({ big, small, color = C.green }) {
  return (
    <div style={{ flex: "1 1 150px", background: "#f8fafc", border: `1px solid ${C.line}`, borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ fontSize: 24, fontWeight: 800, color }}>{big}</div>
      <div style={{ fontSize: 12, color: C.soft }}>{small}</div>
    </div>
  );
}

function Bar({ p, scale }) {
  const unit = 100 / scale;
  const unr = p.notRanked.length;
  const gap = Math.max(0, p.target - p.got);
  const seg = (n, bg, extra = {}) => n > 0 && <div style={{ width: `${n * unit}%`, background: bg, height: "100%", ...extra }} />;
  return (
    <div style={{ position: "relative", height: 16, background: "#f1f5f9", borderRadius: 4, overflow: "hidden", display: "flex" }}>
      {seg(p.onService, C.green)}
      {seg(p.ranked_, C.mid)}
      {seg(unr, C.gold)}
      {seg(gap, "transparent", { boxSizing: "border-box", border: `2px dashed ${C.gray}` })}
      {p.target > 0 && <div style={{ position: "absolute", left: `calc(${p.target * unit}% - 1px)`, top: 0, bottom: 0, width: 2, background: C.ink }} />}
    </div>
  );
}

function Legend() {
  const item = (bg, label, extra = {}) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, marginRight: 14 }}>
      <span style={{ width: 12, height: 12, background: bg, borderRadius: 2, display: "inline-block", ...extra }} />{label}
    </span>
  );
  return (
    <div style={{ fontSize: 12, color: C.soft, margin: "6px 0 10px" }}>
      {item(C.green, "Own choice, on-service priority")}
      {item(C.mid, "Own choice")}
      {item(C.gold, "Not ranked (filled a gap)")}
      {item("transparent", "Short of their number", { border: `2px dashed ${C.gray}`, boxSizing: "border-box" })}
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 2, height: 12, background: C.ink, display: "inline-block" }} />Their number</span>
    </div>
  );
}

function why(p, anon) {
  const parts = [];
  const l = p.lost;
  const lostTotal = l.onService + l.other + l.sameWeekend + l.holiday;
  if (p.got < p.target || p.notRanked.length) {
    parts.push(`Ranked ${p.ranked} weekend${p.ranked === 1 ? "" : "s"} for a number of ${p.target}.`);
  }
  if (lostTotal) {
    const bits = [];
    if (l.onService) bits.push(`${l.onService} to the attending on service that month`);
    if (l.other) bits.push(`${l.other} to someone who ranked it and had fewer weekends at that point`);
    if (l.holiday) bits.push(`${l.holiday} paid-holiday weekend${l.holiday === 1 ? "" : "s"} that went to someone else (holidays are spread out)`);
    if (l.sameWeekend) bits.push(`${l.sameWeekend} where they already had the other service that weekend`);
    const all = p.got < p.target || p.notRanked.length;
    parts.push(`${all ? "Their ranked weekends that went elsewhere" : "Higher-ranked choices that went elsewhere"}: ${bits.join("; ")}.`);
  }
  if (p.notRanked.length) {
    if (anon) parts.push(`${p.notRanked.length} unranked weekend${p.notRanked.length === 1 ? " was" : "s were"} assigned to bring them up to their number.`);
    else {
      const r = { shortfall: "to reach their number", leftover: "leftover", edited: "changed by hand" };
      parts.push(`Not ranked: ${p.notRanked.map((x) => `${fmt(x.date)} ${x.service} (${r[x.how] || x.how})`).join(", ")}.`);
    }
  }
  return parts.join(" ");
}

/**
 * @param analysis  result of analyzeFairness
 * @param anon      true = group version (no names, no scheduler-specific detail)
 * @param seed      lottery seed (named version only)
 */
export default function FairnessReport({ analysis, anon = false, seed, generated }) {
  const { people, summary: s } = analysis;
  const labels = anon ? anonLabels(people.map((p) => p.name), String(seed || "")) : null;
  const rows = people
    .filter((p) => p.submitted || p.got > 0)
    .map((p) => ({ ...p, label: anon ? labels[p.name] : p.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const notIn = people.filter((p) => !p.submitted && p.got === 0);
  const scale = Math.max(1, ...rows.map((p) => Math.max(p.target, p.got)));
  const flagText = { short: "got fewer than their number", unranked: "given weekends they didn't rank", lowTop: "got fewer of their top choices than most" };
  const flagged = rows.filter((p) => p.flags.length);

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif", color: C.ink }}>
      <h2 style={{ margin: "0 0 4px", color: C.green }}>2027 Weekend Allocation — {anon ? "How it turned out" : "Fairness report (scheduler)"}</h2>
      {generated && <div style={{ fontSize: 12, color: C.soft, marginBottom: 12 }}>{generated}{!anon && seed ? ` · lottery seed ${seed}` : ""}</div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "8px 0 16px" }}>
        <Tile big={`${s.filled} / ${s.slots}`} small="weekend slots filled" />
        <Tile big={pct(s.fromRanksPct)} small={`of assigned weekends were people's own choices (${s.fromRanks})`} />
        <Tile big={`${s.metNumber} / ${s.activeCount}`} small="people who got their full number" />
        <Tile big={s.allTopN ? pct(s.allTop / s.allTopN) : "—"} small="of everyone's top choices were met" />
        <Tile big={`${s.holidayMin}–${s.holidayMax}`} small="paid holiday weekends per person" color="#92400e" />
      </div>

      <div style={{ fontSize: 13, lineHeight: 1.5, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "10px 14px", marginBottom: 16 }}>
        <b>How weekends were assigned.</b> Everyone choosing "as many as possible" got the same share; anyone asking for a specific number got it, up to that share,
        and the few weekends left after the equal share were given out one per person. Attendings on RNI or COA service got priority for the weekends they ranked in that month.
        Everything else was assigned in turns from people's rankings, always going next to whoever had the smallest fraction of their number, so nobody's turn depended on when they submitted.
        Paid holiday weekends were spread as evenly as rankings allowed. Weekends nobody still needing one had ranked were used to fill gaps.
        {!anon && " The lottery seed only breaks ties; the same seed and submissions always give the same result."}
      </div>

      <h3 style={{ fontSize: 15, margin: "0 0 2px" }}>Each person</h3>
      <Legend />
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12 }}>
          <thead>
            <tr style={{ textAlign: "left", color: C.soft, borderBottom: `1px solid ${C.line}` }}>
              <th style={{ padding: "6px 6px 6px 0" }}>{anon ? "Attending" : "Name"}</th>
              <th style={{ padding: 6 }}>Asked for</th>
              <th style={{ padding: 6 }}>Number</th>
              <th style={{ padding: 6 }}>Ranked</th>
              <th style={{ padding: 6 }}>Got</th>
              <th style={{ padding: 6, minWidth: 180 }}>Weekends</th>
              <th style={{ padding: 6 }}>Top choices met</th>
              <th style={{ padding: 6 }}>Holidays</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <React.Fragment key={p.name}>
                <tr style={{ background: p.flags.length ? "#fffbeb" : "transparent" }}>
                  <td style={{ padding: "6px 6px 2px 0", fontWeight: 600, whiteSpace: "nowrap" }}>{p.label}</td>
                  <td style={{ padding: "6px 6px 2px" }}>{reqLabel(p.request)}</td>
                  <td style={{ padding: "6px 6px 2px" }}>{p.target}</td>
                  <td style={{ padding: "6px 6px 2px" }}>{p.ranked}</td>
                  <td style={{ padding: "6px 6px 2px", fontWeight: 700 }}>{p.got}</td>
                  <td style={{ padding: "6px 6px 2px" }}><Bar p={p} scale={scale} /></td>
                  <td style={{ padding: "6px 6px 2px" }}>{p.topN ? `${p.topHit} of top ${p.topN}` : "—"}</td>
                  <td style={{ padding: "6px 6px 2px" }}>{p.holidays}</td>
                </tr>
                {(p.flags.length > 0 || (!anon && why(p, anon))) && (
                  <tr style={{ background: p.flags.length ? "#fffbeb" : "transparent", borderBottom: `1px solid ${C.line}` }}>
                    <td colSpan={8} style={{ padding: "0 6px 6px 0", color: C.soft }}>
                      {p.flags.length > 0 && <b style={{ color: "#92400e" }}>{p.flags.map((f) => flagText[f]).join("; ")}. </b>}
                      {why(p, anon)}
                    </td>
                  </tr>
                )}
                {!(p.flags.length > 0 || (!anon && why(p, anon))) && <tr style={{ borderBottom: `1px solid ${C.line}` }}><td colSpan={8} /></tr>}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {notIn.length > 0 && (
        <div style={{ fontSize: 12, color: C.soft, marginTop: 8 }}>
          {anon ? `${notIn.length} attending${notIn.length === 1 ? "" : "s"} did not ask for weekends.` : `Did not submit (treated as 0): ${notIn.map((p) => p.name).join(", ")}.`}
        </div>
      )}

      <h3 style={{ fontSize: 15, margin: "18px 0 6px" }}>{anon ? "Was anyone disadvantaged?" : "Worth a look"}</h3>
      <div style={{ fontSize: 13, lineHeight: 1.5 }}>
        {flagged.length === 0
          ? "Everyone got their full number from their own rankings, and nobody's share of top choices stood out as low."
          : <>
              {flagged.length} {flagged.length === 1 ? "person is" : "people are"} highlighted above. In each case the reason is shown on their row.
              {" "}The usual cause is ranking fewer weekends than their number, so that once higher-ranked choices went to on-service attendings or to others, there was nothing left on their list.
              {!anon && " Before sending the schedule, consider swapping any of these by hand."}
            </>}
        <div style={{ fontSize: 12, color: C.soft, marginTop: 6 }}>
          "Top choices met" compares each person's top N ranked weekends (N = their number) with what they received.
          {" "}A row is highlighted if the person got fewer than their number, was given weekends they didn't rank, or got noticeably fewer top choices than most people.
        </div>
      </div>
    </div>
  );
}
