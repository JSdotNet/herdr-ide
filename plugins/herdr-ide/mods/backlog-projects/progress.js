// A plan's progress bar, shared by the Projects and Queue mods. A mod imports only from its own
// folder, so backlog-queue carries a copy of this file, held equal by tests/shared-copies.test.mjs.

// A plan's progress as the plan-based task list marks it: done (green), in a session (yellow),
// ready (teal), out of every entry the plan holds that is not archived. From the plan's entries
// when they are known — the plan file's statuses (`in-progress`) in Projects, Backlog's get_plan_items'
// (`in_progress`) in the Queue — else from the sub-sessions herdr shows.
export function progressOf({ entries = null, sessions = [] } = {}) {
  if (Array.isArray(entries)) {
    const live = entries.filter((e) => e?.status !== "archived");
    const count = (s) => live.filter((e) => e.status === s).length;
    return { total: live.length, done: count("done"), inSession: count("in-progress") + count("in_progress"), ready: count("ready"), from: "entries" };
  }
  const total = sessions.length;
  // Only a finished terminal is a finished entry: herdr's `done` is a turn ended unseen.
  const done = sessions.filter((s) => s.state === "ended").length;
  return { total, done, inSession: total - done, ready: 0, from: "sessions" };
}

// The bar's segments, as fractions of its width, in the task list's order.
export function segmentsOf(progress) {
  const total = progress?.total ?? 0;
  if (!total) return [];
  return [
    { mark: "done", part: progress.done / total },
    { mark: "inSession", part: progress.inSession / total },
    { mark: "ready", part: progress.ready / total },
  ].filter((s) => s.part > 0);
}
