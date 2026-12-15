"use strict";
/**
 * Browser control handover (Zain, 2026-12-15):
 * "jab control mere pass hoga browser kuch nhi karega jab usko
 * control dunga to wo waheen sy waps shuru karega."
 *
 * One owner at a time. While the USER owns Kelik Browser, Kelik
 * must not read, click, type or navigate in it: browser actions
 * wait (pause) instead of running. When the user gives control
 * back, the waiting action resumes on the SAME page/state —
 * nothing is reloaded, reopened or reset. If the user keeps
 * control past the wait limit, the action stops honestly with a
 * paused message; the page stays exactly as the user left it,
 * so "continue" picks up from there.
 */
const PAUSED_MESSAGE =
  "You have control of the browser, so Kelik is paused and did nothing there. " +
  "Press \"Give control to Kelik\" in the browser bar and Kelik will continue from this same page.";

function cleanSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return null;
  const url = typeof snapshot.url === "string" ? snapshot.url.slice(0, 2000) : "";
  const title = typeof snapshot.title === "string" ? snapshot.title.slice(0, 300) : "";
  const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
  if (!url && !title) return null;
  return { url, title, scrollX: num(snapshot.scrollX), scrollY: num(snapshot.scrollY) };
}

function createBrowserControl() {
  let owner = "kelik"; // "kelik" | "user"
  let generation = 0;
  let pausedSnapshot = null;
  let resumedSnapshot = null;
  let pausedAt = 0;
  const waiters = new Set();
  const listeners = new Set();

  const state = () => ({
    owner,
    userHasControl: owner === "user",
    generation,
    pausedSnapshot,
    resumedSnapshot,
    samePage: Boolean(
      pausedSnapshot && resumedSnapshot &&
      pausedSnapshot.url && pausedSnapshot.url === resumedSnapshot.url),
    pausedAt: pausedAt || null,
  });
  const emit = () => {
    const s = state();
    for (const fn of [...listeners]) { try { fn(s); } catch {} }
    return s;
  };

  return {
    state,
    owner: () => owner,
    userHasControl: () => owner === "user",
    generation: () => generation,
    onChange(fn) {
      if (typeof fn === "function") listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** User takes control: Kelik pauses in the browser. */
    takeControl(snapshot) {
      if (owner !== "user") {
        owner = "user";
        generation += 1;
        pausedAt = Date.now();
        resumedSnapshot = null;
      }
      pausedSnapshot = cleanSnapshot(snapshot) || pausedSnapshot;
      return emit();
    },
    /** User gives control back: waiting actions resume as-is. */
    giveControl(snapshot) {
      if (owner !== "kelik") {
        owner = "kelik";
        generation += 1;
        pausedAt = 0;
      }
      resumedSnapshot = cleanSnapshot(snapshot) || resumedSnapshot;
      const s = emit();
      for (const wake of [...waiters]) wake(true);
      waiters.clear();
      return s;
    },
    /**
     * Resolve true once Kelik owns the browser again (immediately
     * if it already does); false if the user still has control
     * after timeoutMs. Never steals control back.
     */
    waitForKelik(timeoutMs = 45000) {
      if (owner === "kelik") return Promise.resolve(true);
      return new Promise((resolve) => {
        let done = false;
        const finish = (value) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          waiters.delete(finish);
          resolve(value);
        };
        const timer = setTimeout(() => finish(false), Math.max(0, timeoutMs));
        if (typeof timer.unref === "function") timer.unref();
        waiters.add(finish);
      });
    },
    /**
     * Run a browser action under the handover gate. If control is
     * taken mid-action and the action reports it did not complete
     * (false), wait for control to come back and retry ONCE on
     * the same page — the element is re-found, nothing reloads.
     */
    async run(fn, timeoutMs = 45000) {
      if (!(await this.waitForKelik(timeoutMs))) {
        const err = new Error(PAUSED_MESSAGE);
        err.code = "KELIK_BROWSER_PAUSED";
        throw err;
      }
      const before = generation;
      const result = await fn();
      if (result === false && generation !== before && owner === "user") {
        if (!(await this.waitForKelik(timeoutMs))) {
          const err = new Error(PAUSED_MESSAGE);
          err.code = "KELIK_BROWSER_PAUSED";
          throw err;
        }
        return fn();
      }
      return result;
    },
  };
}

module.exports = { createBrowserControl, PAUSED_MESSAGE };
