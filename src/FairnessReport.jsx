import React from "react";
import { anonLabels } from "./fairness.js";

// Inline styles only, so the same markup can be saved as a standalone HTML file.
// Bar palette validated (dataviz validator, light surface): no fails; counts are always
// printed as text beside the bar because the lighter two are under 3:1 contrast.
const C = {
  priority: "#1e7d46", own: "#5cc285", unranked: "#e89b0c",
  short: "#b91c1c", ink: "#1e293b", soft: "#64748b", line: "#e2e8f0", track: "#eef2f6",
  brand: "#1a5632", gold: "#fdb913",
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (d) => { const [, m, dd] = d.split("-"); return `${MONTHS[+m - 1]} ${+dd}`; };
const reqLabel = (r) => (!r ? "did not submit" : r.type === "max" ? "as many as possible" : `${r.n}`);
const pct = (x) => `${Math.round(x * 100)}%`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Tile({ big, small }) {
  return (
    <div style={{ flex: "1 1 0", minWidth: 0, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ fontSize: 24, fontWeight: 800, color: C.ink, lineHeight: 1.15 }}>{big}</div>
      <div style={{ fontSize: 12, color: C.soft, marginTop: 2 }}>{small}</div>
    </div>
  );
}

function Bar({ p, scale }) {
  const unr = p.notRanked.length;
  const gap = Math.max(0, p.target - p.got);
  const parts = [
    { n: p.onService, bg: C.priority, t: "on-service priority" },
    { n: p.ranked_, bg: C.own, t: "own choice" },
    { n: unr, bg: C.unranked, t: "not ranked" },
  ].filter((x) => x.n > 0);
  const w = (n) => `${(n / scale) * 100}%`;
  return (
    <div style={{ position: "relative", height: 14, display: "flex", gap: 2, background: C.track, borderRadius: 4 }}>
      {parts.map((x, i) => {
        const first = i === 0, last = i === parts.length - 1 && !gap;
        return (
          <div key={i} title={`${x.n} ${x.t}`} style={{
            width: w(x.n), background: x.bg, height: "100%",
            borderRadius: `${first ? 4 : 0}px ${last ? 4 : 0}px ${last ? 4 : 0}px ${first ? 4 : 0}px`,
          }} />
        );
      })}
      {gap > 0 && <div title={`${gap} short`} style={{ width: w(gap), height: "100%", boxSizing: "border-box", border: `2px dashed ${C.short}`, borderRadius: 4 }} />}
      {p.target > 0 && <div style={{ position: "absolute", left: `calc(${w(p.target)} - 1px)`, top: -3, bottom: -3, width: 2, background: C.ink }} title={`number: ${p.target}`} />}
    </div>
  );
}

function Legend() {
  const item = (bg, label, extra = {}) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginRight: 16 }}>
      <span style={{ width: 12, height: 12, background: bg, borderRadius: 3, display: "inline-block", ...extra }} />{label}
    </span>
  );
  return (
    <div style={{ fontSize: 12, color: C.soft, margin: "4px 0 6px", display: "flex", flexWrap: "wrap", rowGap: 6 }}>
      {item(C.priority, "Own choice · on-service priority")}
      {item(C.own, "Own choice")}
      {item(C.unranked, "Not ranked (filled a gap)")}
      {item("transparent", "Short of their number", { border: `2px dashed ${C.short}`, boxSizing: "border-box" })}
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 2, height: 14, background: C.ink, display: "inline-block" }} />Their number</span>
    </div>
  );
}

function reasons(p, anon) {
  const l = p.lost;
  const out = [];
  const bits = [];
  if (l.onService) bits.push(`${l.onService} to the attending on service that month`);
  if (l.other) bits.push(`${l.other} to someone who ranked it and was further from their number`);
  if (l.holiday) bits.push(`${plural(l.holiday, "paid-holiday weekend")} to someone else (holidays are spread out)`);
  if (l.sameWeekend) bits.push(`${l.sameWeekend} where they already had the other side that weekend`);
  if (bits.length) {
    const all = p.got < p.target || p.notRanked.length;
    out.push(`${all ? "Their ranked weekends that went elsewhere" : "Higher-ranked choices that went elsewhere"}: ${bits.join("; ")}.`);
  }
  if (p.notRanked.length) {
    if (anon) out.push(`${plural(p.notRanked.length, "unranked weekend")} assigned to bring them up to their number.`);
    else {
      const r = { shortfall: "to reach their number", leftover: "leftover", edited: "changed by hand" };
      out.push(`Not ranked: ${p.notRanked.map((x) => `${fmt(x.date)} ${x.service} (${r[x.how] || x.how})`).join(", ")}.`);
    }
  }
  return out;
}

function PersonCard({ p, scale, anon, accent, renderExtra }) {
  const unr = p.notRanked.length;
  const tags = [];
  if (p.flags.includes("short")) tags.push({ t: `${p.target - p.got} short`, c: C.short });
  if (p.flags.includes("lowTop")) tags.push({ t: "few top choices", c: "#7c3aed" });
  return (
    <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderLeft: `4px solid ${accent}`, borderRadius: 10, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 700, fontSize: 15 }}>{p.label}</span>
        {tags.map((x) => <span key={x.t} style={{ fontSize: 11, fontWeight: 600, color: x.c, border: `1px solid ${x.c}`, borderRadius: 999, padding: "0 7px" }}>{x.t}</span>)}
        <span style={{ marginLeft: "auto", fontSize: 13 }}><b style={{ fontSize: 18 }}>{p.got}</b><span style={{ color: C.soft }}> / {p.target}</span></span>
      </div>
      <div style={{ fontSize: 12, color: C.soft }}>
        Asked for <b style={{ color: C.ink }}>{reqLabel(p.request)}</b> · ranked <b style={{ color: C.ink }}>{p.ranked}</b> · top choices <b style={{ color: C.ink }}>{p.topN ? `${p.topHit} of ${p.topN}` : "—"}</b> · holidays <b style={{ color: C.ink }}>{p.holidays}</b>
      </div>
      <Bar p={p} scale={scale} />
      <div style={{ fontSize: 12, color: C.ink }}>
        {[p.onService && `${p.onService} on-service priority`, p.ranked_ && `${p.ranked_} own choice`, unr && `${unr} not ranked`].filter(Boolean).join(" · ") || "none assigned"}
      </div>
      {reasons(p, anon).map((t, i) => <div key={i} style={{ fontSize: 12, color: C.soft, lineHeight: 1.45 }}>{t}</div>)}
      {renderExtra && renderExtra(p)}
    </div>
  );
}

function Section({ title, note, accent, people, scale, anon, renderExtra, pdf }) {
  if (!people.length) return null;
  const card = (p) => <PersonCard key={p.name} p={p} scale={scale} anon={anon} accent={accent} renderExtra={renderExtra} />;
  // PDF: two cards per row, each row its own block so page breaks never cut a card.
  const rows = [];
  if (pdf) for (let i = 0; i < people.length; i += 2) rows.push(people.slice(i, i + 2));
  return (
    <section style={{ marginTop: 22 }}>
      <div data-pdf-block="" data-keep-next="" style={{ paddingBottom: pdf ? 10 : 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 999, background: accent, display: "inline-block" }} />
          <h3 style={{ fontSize: 16, margin: 0 }}>{title} <span style={{ color: C.soft, fontWeight: 500 }}>({people.length})</span></h3>
        </div>
        {note && <div style={{ fontSize: 12.5, color: C.soft, margin: pdf ? "0 0 0 20px" : "0 0 10px 20px", lineHeight: 1.45 }}>{note}</div>}
      </div>
      {pdf
        ? rows.map((r, i) => (
            <div key={i} data-pdf-block="" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, paddingBottom: 10, alignItems: "start" }}>{r.map(card)}</div>
          ))
        : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 10 }}>{people.map(card)}</div>}
    </section>
  );
}

/**
 * @param analysis     result of analyzeFairness
 * @param anon         true = group version (no names, no scheduler-specific detail)
 * @param renderExtra  optional (person) => node, shown at the bottom of each card (named version only)
 */
export default function FairnessReport({ analysis, anon = false, seed, generated, renderExtra, pdf = false, compact = false }) {
  const { people, summary: s } = analysis;
  const labels = anon ? anonLabels(people.map((p) => p.name), String(seed || "")) : null;
  const all = people.map((p) => ({ ...p, label: anon ? labels[p.name] : p.name })).sort((a, b) => a.label.localeCompare(b.label));
  const active = all.filter((p) => p.target > 0 || p.got > 0);
  const scale = Math.max(1, ...active.map((p) => Math.max(p.target, p.got)));
  const unrankedGroup = active.filter((p) => p.notRanked.some((x) => x.how !== "edited"));
  const shortGroup = active.filter((p) => !unrankedGroup.includes(p) && p.got < p.target);
  const okGroup = active.filter((p) => !unrankedGroup.includes(p) && !shortGroup.includes(p));
  const none = all.filter((p) => p.target === 0 && p.got === 0);
  const extra = anon ? undefined : renderExtra;

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif", color: C.ink }}>
      <div data-pdf-block="" style={{ background: C.brand, color: "#fff", borderRadius: 12, padding: "16px 18px", borderBottom: `4px solid ${C.gold}` }}>
        <div style={{ fontSize: 20, fontWeight: 800 }}>2027 Weekend Allocation — {anon ? "How it turned out" : "Fairness report"}</div>
        {generated && <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{generated}{!anon && seed ? ` · lottery seed ${seed}` : ""}</div>}
      </div>

      <div data-pdf-block="" style={{ display: "flex", flexWrap: compact ? "nowrap" : "wrap", gap: compact ? 8 : 10, margin: "14px 0" }}>
        <Tile big={`${s.filled} / ${s.slots}`} small="weekend slots filled" />
        <Tile big={pct(s.fromRanksPct)} small={`of weekends were people's own choices (${s.fromRanks})`} />
        <Tile big={`${s.metNumber} / ${s.activeCount}`} small="people who got their full number" />
        <Tile big={s.allTopN ? pct(s.allTop / s.allTopN) : "—"} small="of everyone's top choices met" />
        <Tile big={`${s.holidayMin}–${s.holidayMax}`} small="paid holiday weekends per person" />
      </div>

      <div data-pdf-block="" style={{ fontSize: 13, lineHeight: 1.55, background: "#f6faf7", border: "1px solid #d7eadd", borderRadius: 10, padding: "10px 14px" }}>
        <b>How weekends were assigned.</b> Everyone choosing "as many as possible" got the same share; anyone asking for a specific number got it, up to that share,
        and the few weekends left after the equal share were given out one per person. Attendings on RNI or COA service got priority for the weekends they ranked in that month.
        Everything else was assigned in turns from people's rankings, always going next to whoever was furthest from their number, so nobody's turn depended on when they submitted.
        Paid holiday weekends were spread as evenly as rankings allowed. Weekends that nobody still needing one had ranked were used to fill gaps.
        {!anon && " The lottery seed only breaks ties; the same seed and submissions always give the same result."}
      </div>

      {compact ? (
        <div data-pdf-block="" style={{ marginTop: 18 }}>
          <h3 style={{ fontSize: 16, margin: "0 0 2px" }}>Everyone at a glance</h3>
          <Legend />
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5 }}>
            <thead>
              <tr style={{ color: C.soft, textAlign: "left" }}>
                <th style={{ padding: "4px 8px 4px 0", fontWeight: 600 }}>Attending</th>
                <th style={{ padding: "4px 8px", fontWeight: 600 }}>Asked for</th>
                <th style={{ padding: "4px 8px", fontWeight: 600, width: "45%" }}>Weekends received</th>
                <th style={{ padding: "4px 8px", fontWeight: 600, textAlign: "right" }}>Got / number</th>
              </tr>
            </thead>
            <tbody>
              {active.map((p) => (
                <tr key={p.name} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td style={{ padding: "4px 8px 4px 0", whiteSpace: "nowrap", fontWeight: 600 }}>{p.label}</td>
                  <td style={{ padding: "4px 8px", color: C.soft }}>{reqLabel(p.request)}</td>
                  <td style={{ padding: "4px 8px" }}><Bar p={p} scale={scale} /></td>
                  <td style={{ padding: "4px 8px", textAlign: "right" }}><b>{p.got}</b> / {p.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(() => {
            const counts = {};
            unrankedGroup.forEach((p) => { const n = p.notRanked.length; counts[n] = (counts[n] || 0) + 1; });
            const parts = Object.entries(counts).sort((a, b) => +a[0] - +b[0]).map(([n, k]) => `${k} ${k === 1 ? "was" : "were"} given ${n} weekend${+n === 1 ? "" : "s"} not on their list`);
            return (
              <div style={{ fontSize: 12.5, color: C.ink, marginTop: 10, lineHeight: 1.5 }}>
                {unrankedGroup.length
                  ? <>Of {active.length} attendings who asked for weekends, {parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]}, because their rankings ran out before they reached their number. Each will receive a personal summary explaining why.</>
                  : <>Every attending received only weekends from their own rankings.</>}
                {none.length > 0 && <> {none.length} attending{none.length === 1 ? "" : "s"} did not ask for weekends.</>}
              </div>
            );
          })()}
        </div>
      ) : <div data-pdf-block="" style={{ marginTop: 16 }}><Legend /></div>}
      {!compact && <>

      <Section title={anon ? "Given weekends they didn't rank" : "Asked to consider weekends they didn't rank"} accent={C.unranked} people={unrankedGroup} scale={scale} anon={anon} renderExtra={extra} pdf={pdf}
        note="Their rankings ran out before they reached their number (mostly because choices in other people's service months went to the attending on service), so open weekends were used to bring them up to it." />
      <Section title="Short of their number" accent={C.short} people={shortGroup} scale={scale} anon={anon} renderExtra={extra} pdf={pdf}
        note="Not enough of their ranked weekends were available, and no open weekend could be used." />
      <Section title="Got their number from their own choices" accent={C.priority} people={okGroup} scale={scale} anon={anon} renderExtra={extra} pdf={pdf}
        note={"Every weekend these attendings received was one they ranked. \"Top choices\" shows how many of their top N (N = their number) they got; the rest came from further down their list."} />
      {none.length > 0 && (
        <section data-pdf-block="" style={{ marginTop: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 10, height: 10, borderRadius: 999, background: "#cbd5e1", display: "inline-block" }} />
            <h3 style={{ fontSize: 16, margin: 0 }}>Didn't ask for weekends <span style={{ color: C.soft, fontWeight: 500 }}>({none.length})</span></h3>
          </div>
          <div style={{ fontSize: 13, color: C.soft, margin: "4px 0 0 20px" }}>
            {anon ? "Asked for none or did not submit." : none.map((p) => `${p.name}${p.submitted ? " (asked for 0)" : " (did not submit)"}`).join(", ")}
          </div>
        </section>
      )}

      </>}
      {!compact && <div data-pdf-block="" style={{ fontSize: 12, color: C.soft, marginTop: 22, borderTop: `1px solid ${C.line}`, paddingTop: 10, lineHeight: 1.5 }}>
        "Top choices" compares each person's top N ranked weekends (N = their number) with what they received. On-service priority means many top choices
        in someone else's service month go to that attending first, so 40–60% is typical even when everything is working as intended.
      </div>}
    </div>
  );
}
