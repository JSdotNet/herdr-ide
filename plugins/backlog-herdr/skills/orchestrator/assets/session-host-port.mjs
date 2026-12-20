// The session-host port of local ADR 0094 §4: the five operations a dispatcher acts on sessions
// through, whatever host runs them. Each host is an adapter that implements them with its own
// commands, in its own plugin; this module names no host. Kept free of Node imports, like the
// other shared logic, so a sandbox that loads relative files only can drive it.
//
// An adapter is an object with five async methods:
//
//   start({ cwd, brief, title, background })  → a handle for the session it started in a new
//                                                worktree of `cwd`, with `brief` as its whole prompt
//   sessionId(handle)                          → the id the host gave that session, a string
//   list()                                     → [{ id, name, prNumber?, archived?, repository? }] —
//                                                the sessions the host holds, archived ones included
//                                                where it keeps any; `repository`, owner/name, where
//                                                the host knows the one a session works in
//   state(id)                                  → "working" | "waiting" | "idle"
//   deliver(id, message, { dialog })           → sends one message to one session, starting a turn
//                                                when it is idle (local ADR 0094 §9); with dialog,
//                                                the session is mid-turn on the question dialog it
//                                                asked, which deliver ends first; throws, or
//                                                answers { delivered: false, reason }, when it cannot
//
// An adapter may also implement one optional operation; a dispatcher asks for it only through
// canCleanUp, so a host without it still dispatches:
//
//   cleanUp(id)                                → removes what one session it started left behind
//                                                once its tab ended: the resources labelled
//                                                WORKTREE_LABEL=<its worktree>, the worktree and
//                                                the tab; answers { outcome: "cleaned" | "skipped"
//                                                | "partial", reason?, removed? } and never removes
//                                                a worktree with uncommitted changes
//
// The port takes the clone folder, the fixed brief, a session id and a message built only from a
// stored question and its accepted answer — never entry text — so the trust rule of ADR 0094 §1
// holds whatever host is behind it.

export const OPERATIONS = Object.freeze(["start", "sessionId", "list", "state", "deliver"]);

export const OPTIONAL_OPERATIONS = Object.freeze(["cleanUp"]);

// What a start hands the session so the containers, volumes and networks its runs create name the
// worktree that owns them: the environment variable holding the worktree's path, and the Docker
// label a compose file, a devcontainer or an Aspire AppHost sets from it. Clean Up removes only
// resources carrying that label with that path.
export const WORKTREE_ENV = "BACKLOG_WORKTREE";
export const WORKTREE_LABEL = "backlog.worktree";

// Whether the host implements the optional Clean Up.
export function canCleanUp(host) {
    return typeof host?.cleanUp === "function";
}

export const STATES = Object.freeze(["working", "waiting", "idle"]);

// The host, checked: every operation is a function. Throws naming what is missing, so an adapter
// that cannot answer all five never dispatches (ADR 0094 §4, Consequences).
export function sessionHost(host) {
    const missing = OPERATIONS.filter((operation) => typeof host?.[operation] !== "function");
    if (missing.length > 0) throw new TypeError(`The session host does not implement ${missing.join(", ")}.`);
    return host;
}

// One row of an adapter's list() in the port's shape. An adapter whose host names its fields
// otherwise — Claude Desktop's list_sessions says `title` and `isArchived`, and its `name` is a
// linked session's short handle, not its title — is read the same way: a `title` wins. A row
// that names no repository reads `repository` null: unknown, never another one.
export function portSession(row) {
    const repository = typeof row?.repository === "string" ? row.repository.trim() : "";
    return {
        id: row?.id ?? row?.sessionId ?? null,
        name: String(row?.title ?? row?.name ?? ""),
        prNumber: Number.isInteger(row?.prNumber) ? row.prNumber : null,
        archived: (row?.archived ?? row?.isArchived) === true,
        repository: repository || null,
    };
}

// The message a delivery sends: the stored question and the accepted answer, both verbatim.
export function deliveryMessage(question, answer) {
    return `You asked: ${question}. The answer from Backlog: ${answer}`;
}
