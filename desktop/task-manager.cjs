"use strict";
/**
 * Parallel tasks, separate tabs (Zain 2026-12-16): "esko ek
 * task do to continue rakhta hai... dosra kam do to wo karega
 * lekin pichly ko nhi chorta, usi tab k andr jo pehle kiya
 * usko karta hai phr new waly ko shuru hojata hai, loop bana
 * raha hai" — then clarified: both tasks run PARALLEL in
 * separate Kelik tabs, independent cancel/status, mirror tab
 * strip switches between them, no interference.
 *
 * Root cause of the loop: every task shared ONE Kelik tab and
 * had no identity, so a second command's steps interleaved
 * with the first task's persistent retry in the same tab and
 * the old work was redone before the new.
 *
 * Rule now: each command is its own task (id + AbortSignal).
 * Tasks run in parallel, each bound to its own fresh Kelik
 * tab (extension taskTabs map; old tabs untouched, same orange
 * "Kelik" group). Cancelling/stopping one never touches the
 * other. Persistent retry applies only within its own task.
 * A task that times out is cancelled so it cannot keep
 * retrying in the background.
 */
function createTaskManager() {
  let seq = 0;
  const active = new Map(); // id -> task

  function cancelledResult(task, message) {
    return {
      ok: false,
      cancelled: true,
      taskId: task ? task.id : null,
      message: message || "Ye kaam rok diya hai — doosra kaam apni tab mein chalta rahega.",
      verification: { verified: false, evidence: "task cancelled by Stop/timeout; other parallel tasks untouched" },
    };
  }

  function begin(label, chatId, key, clientId) {
    seq += 1;
    const controller = new AbortController();
    const task = {
      id: seq,
      // Per-chat identity: Stop and the duplicate guard act on
      // this chat's task, never another chat's running work.
      chatId: chatId || null,
      key: key || "",
      clientId: clientId || null,
      label: String(label || "").slice(0, 120),
      controller,
      signal: controller.signal,
      startedAt: Date.now(),
      cancelReason: "",
      cancelled: () => controller.signal.aborted,
      result: (message) => cancelledResult(task, message),
    };
    active.set(task.id, task);
    return task;
  }

  function cancel(id, reason) {
    const task = active.get(id);
    if (!task || task.controller.signal.aborted) return null;
    task.cancelReason = reason || "stop";
    try { task.controller.abort(new Error(reason || "stopped by user")); } catch {}
    return task;
  }

  /** Stop button: cancels the most recent running task only
   * (of the given chat, when one is named). */
  function cancelCurrent(reason, chatId) {
    const ids = [...active.keys()].filter((id) => {
      const t = active.get(id);
      return !t.controller.signal.aborted && (!chatId || t.chatId === chatId);
    });
    if (!ids.length) return null;
    return cancel(Math.max(...ids), reason || "stop");
  }

  /** A spoken/typed "stop" cancels every OTHER running task. */
  function cancelOthers(exceptId, reason) {
    const stopped = [];
    for (const t of [...active.values()]) {
      if (t.id !== exceptId && !t.controller.signal.aborted) {
        const c = cancel(t.id, reason || "stop");
        if (c) stopped.push(c);
      }
    }
    return stopped;
  }

  /** Same chat + same command already running (duplicate guard).
   * A timed-out-but-still-settling task counts too: it stays
   * registered until its background work actually ends, so a
   * repeat cannot run the same action twice. */
  function findRunning(chatId, key) {
    if (!key) return null;
    for (const t of active.values()) {
      if (t.key === key && (t.chatId || null) === (chatId || null)) return t;
    }
    return null;
  }

  function cancelByClientId(clientId, reason) {
    if (!clientId) return null;
    for (const t of active.values()) {
      if (t.clientId === clientId && !t.controller.signal.aborted) return cancel(t.id, reason || "stop");
    }
    return null;
  }

  function finish(task) {
    if (task) active.delete(task.id);
  }

  function status() {
    return [...active.values()].map((t) => ({
      id: t.id, label: t.label, chatId: t.chatId, clientId: t.clientId, startedAt: t.startedAt,
      cancelled: t.controller.signal.aborted, cancelReason: t.cancelReason || undefined,
    }));
  }

  return {
    begin,
    cancel,
    cancelCurrent,
    cancelByClientId,
    cancelOthers,
    findRunning,
    finish,
    status,
    current: (chatId) => {
      const ids = [...active.keys()].filter((id) =>
        !chatId || active.get(id).chatId === chatId);
      return ids.length ? active.get(Math.max(...ids)) : null;
    },
    get: (id) => active.get(id) || null,
    cancelledResult,
  };
}

/** True when an execution result is a cancellation (never retry it). */
function isCancelled(result) {
  return Boolean(result && result.cancelled);
}

module.exports = { createTaskManager, isCancelled };
