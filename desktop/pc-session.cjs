"use strict";
/**
 * Persistent PC control session (Zain 2026-12-18): "ek kam kar
 * k access chor deta hai pc ka" — after one task Kelik dropped
 * PC access (pill hid, session gone, next command started cold).
 *
 * Rule now: one control session lives across tasks. Finishing a
 * task returns the session to READY, never OFF — the pill stays
 * up ("Ready · Type a command", Type bar usable) and the next
 * command runs in the same session. Commands sent while a task
 * runs queue in order (one mouse/keyboard) instead of being lost
 * or interleaving; Stop cancels only that task and the queue
 * continues. User takeover pauses the session with the queue
 * held; giving control back resumes it. A dropped connection
 * goes to RECONNECTING (pill says so), queued work waits, and
 * reconnecting resumes the queue — a running task is never
 * re-run after a reconnect (it may already have acted). The
 * session ends only when explicitly ended.
 */
function createPcSession(options = {}) {
  const check = typeof options.check === "function" ? options.check : async () => true;
  const sleep = typeof options.sleep === "function"
    ? options.sleep : (ms) => new Promise((r) => setTimeout(r, ms));
  const reconnectDelayMs = Number.isFinite(options.reconnectDelayMs)
    ? Math.max(0, options.reconnectDelayMs) : 1500;
  const maxReconnectAttempts = Number.isFinite(options.maxReconnectAttempts)
    ? Math.max(1, options.maxReconnectAttempts) : 20;
  const onStatus = typeof options.onStatus === "function" ? options.onStatus : null;

  let state = "off"; // off | ready | working | paused | reconnecting
  let sessionId = null;
  let startedAt = 0;
  let tasksDone = 0;
  let reconnects = 0;
  let lastError = "";
  let seq = 0;
  let running = null;
  const queue = [];

  function status() {
    return {
      state,
      sessionId,
      startedAt: startedAt || null,
      tasksDone,
      reconnects,
      lastError: lastError || undefined,
      running: running
        ? { id: running.id, label: running.label, clientTaskId: running.clientTaskId }
        : null,
      queued: queue.map((t) => ({ id: t.id, label: t.label, clientTaskId: t.clientTaskId })),
      queueLength: queue.length,
    };
  }
  function emit() {
    if (onStatus) { try { onStatus(status(), pillState()); } catch {} }
  }
  function pillState() {
    if (state === "off") return { mode: "idle", step: "" };
    if (state === "reconnecting") {
      return { mode: "paused", step: "Reconnecting…",
        taskId: running ? running.id : null,
        clientTaskId: running ? running.clientTaskId : null };
    }
    if (state === "paused") {
      return { mode: "paused", step: "You have control",
        taskId: running ? running.id : null,
        clientTaskId: running ? running.clientTaskId : null };
    }
    if (state === "working" && running) {
      const extra = queue.length ? ` · ${queue.length} queued` : "";
      return { mode: "working", step: `${running.label}${extra}`.slice(0, 44),
        taskId: running.id, clientTaskId: running.clientTaskId };
    }
    // ready: access held between tasks — pill stays, Type works.
    return { mode: "ready",
      step: queue.length ? `${queue.length} queued` : "Type a command" };
  }
  function ensureSession() {
    if (state === "off") {
      seq += 0; // session ids share the task sequence space
      sessionId = `pc-${Date.now().toString(36)}`;
      startedAt = Date.now();
      state = "ready";
    }
  }
  async function pump() {
    if (running || state === "off" || state === "paused" || state === "reconnecting") return;
    const next = queue.shift();
    if (!next) {
      if (state === "working") state = "ready";
      emit();
      return;
    }
    running = next;
    state = "working";
    emit();
    try {
      const result = await next.run({
        signal: next.controller.signal,
        sessionId,
        taskId: next.id,
      });
      next.resolve(result);
    } catch (error) {
      next.reject(error);
    } finally {
      tasksDone += 1;
      running = null;
      // The fix: a finished task returns to READY (or the next
      // queued task) — access is never dropped between tasks.
      if (state === "working") state = queue.length ? "working" : "ready";
      emit();
      pump();
    }
  }
  /** Queue a PC task in this session; starts the session if off. */
  function enqueue(label, run, opts = {}) {
    ensureSession();
    seq += 1;
    const task = {
      id: seq,
      label: String(label || "Working").slice(0, 60),
      clientTaskId: opts.clientTaskId || null,
      run,
      controller: new AbortController(),
      resolve: null,
      reject: null,
    };
    const promise = new Promise((resolve, reject) => {
      task.resolve = resolve;
      task.reject = reject;
    });
    queue.push(task);
    emit();
    pump();
    return promise;
  }
  /** Stop only that task (queued: removed; running: aborted).
   * The session and the rest of the queue survive. */
  function stopTask(ref = {}) {
    const match = (t) => (ref.clientTaskId && t.clientTaskId === ref.clientTaskId)
      || (ref.taskId != null && t.id === ref.taskId);
    const qi = queue.findIndex(match);
    if (qi >= 0) {
      const [task] = queue.splice(qi, 1);
      task.resolve({ ok: false, cancelled: true,
        message: "Ye kaam rok diya hai — baqi queue chalta rahega." });
      emit();
      return task;
    }
    if (running && match(running)) {
      try { running.controller.abort(new Error("stopped by user")); } catch {}
      return running;
    }
    return null;
  }
  /** User took control: hold the queue, drop nothing. */
  function takeover() {
    if (state !== "off" && state !== "reconnecting") state = "paused";
    emit();
    return status();
  }
  /** Control back: resume the same session and queue. */
  function giveBack() {
    if (state === "paused") state = running ? "working" : "ready";
    emit();
    pump();
    return status();
  }
  /**
   * Connection dropped: reconnect with backoff, queue held.
   * Resolves true once reconnected (queue resumes), false when
   * attempts run out — then the session stays paused honestly,
   * queued work still held, never silently discarded.
   */
  async function connectionLost(reason) {
    if (state === "off" || state === "reconnecting") return state !== "off";
    lastError = String(reason || "connection lost").slice(0, 160);
    state = "reconnecting";
    emit();
    for (let attempt = 1; attempt <= maxReconnectAttempts; attempt += 1) {
      await sleep(reconnectDelayMs * attempt);
      let ok = false;
      try { ok = Boolean(await check()); } catch { ok = false; }
      if (state === "off") return false;
      if (ok) {
        reconnects += 1;
        lastError = "";
        state = running ? "working" : "ready";
        emit();
        pump();
        return true;
      }
    }
    state = "paused";
    emit();
    return false;
  }
  /** Explicit end only — finishing a task never calls this. */
  function endSession() {
    state = "off";
    sessionId = null;
    startedAt = 0;
    while (queue.length) {
      queue.shift().resolve({ ok: false, cancelled: true,
        message: "PC session band kar diya hai." });
    }
    emit();
    return status();
  }
  return {
    /** Open/hold the session without queueing work (chat tasks
     * run through the task manager; the session holds access
     * and the pill between them). */
    ensure() { ensureSession(); emit(); return status(); },
    enqueue,
    stopTask,
    takeover,
    giveBack,
    connectionLost,
    endSession,
    status,
    pillState,
    state: () => state,
  };
}

module.exports = { createPcSession };
