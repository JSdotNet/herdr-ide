// The time limit on one call to Backlog's listener, for backlog.js beside it. herdr's fetch has no
// limit of its own and takes no abort signal, so a late answer is dropped, not cancelled.

export const ANSWER_MS = 30_000;

// The tools that change nothing. After a time-out nobody knows whether any other call arrived, so
// it is not sent again and the person is told to look first.
const READS = /^(list|get|read)_/;

export class NoAnswer extends Error {
  constructor(name, ms) {
    const late = `Backlog did not answer ${name} within ${Math.round(ms / 1000)} seconds.`;
    super(READS.test(name) ? late : `${late} It may have arrived: look in the Backlog app before you try again.`);
    this.name = "NoAnswer";
  }
}

// What `request` answers, or NoAnswer once `ms` has passed by `sleep`.
export function inTime(name, request, sleep, ms = ANSWER_MS) {
  return Promise.race([request, sleep(ms).then(() => { throw new NoAnswer(name, ms); })]);
}
