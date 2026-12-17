"use strict";
/** Live Mode benchmark: local tasks, naive fixed-wait loop vs
 * Kelik live loop (cache + overlap + verify). False-done = 0
 * required. Writes model/skydive-benchmark.json. */
const fs = require("node:fs");
const path = require("node:path");
const sky = require("../desktop/skydive.cjs");

const TASKS = ["open", "search", "click", "type", "form"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function naive(task) {
  const t0 = Date.now();
  let state = 0;
  for (let i = 0; i < 4; i++) {
    await sleep(120); // fixed settle wait (old way)
    state++;          // read
    await sleep(120); // fixed wait before act
    await sleep(30);  // act
    await sleep(120); // fixed verify wait
  }
  return { task, ms: Date.now() - t0, verified: state === 4 };
}

async function live(task) {
  let n = 0;
  const result = await sky.runLiveLoop({
    readState: async () => { await sleep(15); return { url: "local://" + task, title: task, elements: [n] }; },
    decide: async () => (n < 4 ? { kind: task, x: 50, y: 50 } : null),
    annotate: async () => ({ annotated: true }),
    act: async () => { await sleep(30); n++; return true; },
    verify: async (_s, before, after) => after.elements[0] >= before.elements[0],
  });
  return { task, ms: result.metrics.totalMs, verified: result.done,
    medianStepMs: result.metrics.medianStepMs, cacheHits: result.metrics.cacheHits,
    falseDone: result.metrics.falseDone };
}

(async () => {
  const rows = [];
  for (const task of TASKS) {
    const a = await naive(task);
    const b = await live(task);
    rows.push({ task, naiveMs: a.ms, liveMs: b.ms,
      speedup: Math.round((a.ms / b.ms) * 10) / 10,
      verified: a.verified && b.verified, falseDone: b.falseDone });
    console.log(task, "naive", a.ms + "ms", "live", b.ms + "ms", rows[rows.length - 1].speedup + "x");
  }
  const report = { at: new Date().toISOString(), tasks: rows,
    falseDoneTotal: rows.reduce((s, r) => s + r.falseDone, 0),
    note: "Local simulated page tasks; live-site latency is Zain PC proof." };
  fs.writeFileSync(path.join(__dirname, "..", "model", "skydive-benchmark.json"),
    JSON.stringify(report, null, 2));
  console.log("false-done total:", report.falseDoneTotal);
})();
