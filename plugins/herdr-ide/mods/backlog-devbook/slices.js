// Synchronous work in slices of at most SLICE_MS, the turn handed back between them: herdr stops a
// script turn that runs too long, and a stopped read never settles. `cx` is a task's own, whose sleep hands the turn back; without one the
// work runs whole.
const SLICE_MS = 10;
// A read still busy after this long was stopped mid-way: the next need for it starts again.
export const STUCK_MS = 120_000;

export async function inSlices(items, work, cx) {
  const out = [];
  // What ran before this in the same turn counts too, so the slices start on a fresh one.
  if (cx) await cx.sleep(0);
  let since = Date.now();
  for (const item of items) {
    if (cx && Date.now() - since > SLICE_MS) {
      await cx.sleep(0);
      since = Date.now();
    }
    out.push(work(item));
  }
  return out;
}
