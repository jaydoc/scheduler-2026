import { test } from "node:test";
import assert from "node:assert/strict";
import { findSwaps, applySwap } from "../src/swapFinder.js";

const W = (month, date) => ({ month, date, day: date.slice(8) });
const weekends = [W("01", "2027-01-09"), W("02", "2027-02-13"), W("08", "2027-08-07"), W("08", "2027-08-14"), W("03", "2027-03-06")];
const r = (date, service, rank) => ({ date, service, rank });

test("two-way swap: B ranked A's forced weekend, A ranked B's weekend", () => {
  const schedule = { "2027-08-14": { RNI: "A" }, "2027-02-13": { COA: "B" } };
  const rankings = { A: [r("2027-02-13", "COA", 1)], B: [r("2027-08-14", "RNI", 3), r("2027-02-13", "COA", 1)] };
  const res = findSwaps({ weekends, schedule, rankings, give: { date: "2027-08-14", service: "RNI" } });
  assert.equal(res.requester, "A");
  assert.equal(res.twoWay.length, 1);
  const next = applySwap(schedule, res.twoWay[0].moves);
  assert.equal(next["2027-08-14"].RNI, "B");
  assert.equal(next["2027-02-13"].COA, "A");
});

test("avoids the requester's vacation month", () => {
  const schedule = { "2027-08-14": { RNI: "A" }, "2027-08-07": { COA: "B" } };
  const rankings = { A: [r("2027-08-07", "COA", 1)], B: [r("2027-08-14", "RNI", 1)] };
  const res = findSwaps({ weekends, schedule, rankings, give: { date: "2027-08-14", service: "RNI" }, avoidMonths: ["08"] });
  assert.equal(res.twoWay.length, 0);
  const res2 = findSwaps({ weekends, schedule, rankings, give: { date: "2027-08-14", service: "RNI" }, avoidMonths: [] });
  assert.equal(res2.twoWay.length, 1);
});

test("never puts someone on both sides of one weekend", () => {
  const schedule = { "2027-08-14": { RNI: "A", COA: "B" }, "2027-02-13": { COA: "B" } };
  const rankings = { A: [r("2027-02-13", "COA", 1)], B: [r("2027-08-14", "RNI", 1)] };
  const res = findSwaps({ weekends, schedule, rankings, give: { date: "2027-08-14", service: "RNI" } });
  assert.equal(res.twoWay.length, 0);
});

test("three-way swap when no direct trade exists", () => {
  const schedule = { "2027-08-14": { RNI: "A" }, "2027-01-09": { RNI: "B" }, "2027-03-06": { COA: "C" } };
  const rankings = {
    A: [r("2027-03-06", "COA", 1)],
    B: [r("2027-08-14", "RNI", 1)],
    C: [r("2027-01-09", "RNI", 1)],
  };
  const res = findSwaps({ weekends, schedule, rankings, give: { date: "2027-08-14", service: "RNI" } });
  assert.equal(res.twoWay.length, 0);
  assert.equal(res.threeWay.length, 1);
  const next = applySwap(schedule, res.threeWay[0].moves);
  assert.deepEqual([next["2027-08-14"].RNI, next["2027-01-09"].RNI, next["2027-03-06"].COA], ["B", "C", "A"]);
});

test("relaxed: B ranked A's weekend; A gets one of B's weekends that A didn't rank", () => {
  const schedule = { "2027-08-14": { RNI: "A" }, "2027-02-13": { COA: "B" } };
  const rankings = { A: [], B: [r("2027-08-14", "RNI", 2), r("2027-02-13", "COA", 1)] };
  const res = findSwaps({ weekends, schedule, rankings, give: { date: "2027-08-14", service: "RNI" }, avoidMonths: ["08"] });
  assert.equal(res.twoWay.length, 0);
  assert.equal(res.relaxed.length, 1);
  assert.equal(res.rankers[0].name, "B");
  assert.equal(res.rankers[0].reason, null);
});
