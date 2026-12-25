// Backlog's MCP listener, reached under the "Herdr mods" grant (plugins/herdr-ide/README.md,
// "A mod's grant on Backlog's listener"). The grant id and the port are read from the app's
// settings.json; the bearer token comes from the headers helper the app installs beside it and is
// kept in this object only, never written anywhere.

import { exec, home, readTextFile } from "herdr";
import { inTime } from "./answer-in-time.js";

// The helper's token lives 15 minutes; a new one is fetched before that.
const TOKEN_MS = 12 * 60_000;

function localAppData() {
  try {
    const value = process?.env?.LOCALAPPDATA;
    if (value) return value.replace(/\\/g, "/");
  } catch {
    // No process environment: fall back to the Windows default below.
  }
  return `${home()}/AppData/Local`;
}

// The app's home folders, the installed build first: { folder, debug }.
const HOMES = () => [
  { folder: `${localAppData()}/Backlog`, debug: false },
  { folder: `${localAppData()}/Backlog.Debug`, debug: true },
];

export class BacklogClient {
  // `sleep` is the view's own, (ms) => cx.sleep(ms) with init's cx: a mod has no setTimeout.
  constructor(build, sleep) {
    if (typeof sleep !== "function") throw new TypeError("BacklogClient needs a sleep, or a call could wait for ever.");
    this.sleep = sleep;
    // "release", "debug", or null to take the first build whose settings carry the grant.
    this.build = build ?? null;
    this.app = null;
    this.headers = null;
    this.tokenAt = 0;
    this.seq = 0;
  }

  // The builds whose settings carry the grant: { folder, debug, grant, port }.
  async locate() {
    const homes = HOMES().filter((h) => this.build === null || h.debug === (this.build === "debug"));
    const found = [];
    for (const h of homes) {
      const text = await readTextFile(`${h.folder}/settings.json`).catch(() => null);
      if (!text) continue;
      let settings;
      try { settings = JSON.parse(text); } catch { continue; }
      const grant = settings?.mcpServer?.grants?.herdrMods;
      if (grant) found.push({ ...h, grant, port: settings?.mcpServer?.port ?? 5757 });
    }
    if (found.length === 0) throw new Error("No Herdr mods grant: start the Backlog app once, or check it was not revoked on the Agents card.");
    return found;
  }

  // A token from the first build whose helper gives one: a revoked grant's id stays in its
  // settings, so one build's refusal moves on to the next.
  async token() {
    const candidates = this.app ? [this.app] : await this.locate();
    let failure = null;
    for (const app of candidates) {
      const args = [`${app.folder}/hooks/backlog-mcp-headers.mjs`, "--grant", app.grant];
      if (app.debug) args.push("--debug");
      const out = await exec("node", args, { timeout: 20_000 }).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
      if (out.code === 0) {
        this.app = app;
        this.headers = JSON.parse(out.stdout);
        this.tokenAt = Date.now();
        return;
      }
      failure = (out.stderr || out.stdout).trim().split("\n", 1)[0];
    }
    this.app = null;
    throw new Error(`The token helper failed: ${failure}`);
  }

  // One tools/call; answers the tool's structured result.
  async call(name, args = {}, retried = false) {
    if (!this.headers || Date.now() - this.tokenAt > TOKEN_MS) await this.token();
    const reply = await inTime(name, this.post(name, args), this.sleep);
    if (reply.status === 401 && !retried) {
      this.headers = null;
      return this.call(name, args, true);
    }
    if (reply.status === 403) throw new Error(`The Herdr mods grant may not call ${name}.`);
    if (!reply.ok) throw new Error(`Backlog answered ${reply.status} to ${name}.`);
    const message = parseReply(reply.body);
    if (message.error) throw new Error(message.error.message ?? `${name} failed.`);
    const result = message.result ?? {};
    const text = (result.content ?? []).find((c) => c.type === "text")?.text;
    if (result.isError) throw new Error(text ?? `${name} failed.`);
    if (result.structuredContent) return result.structuredContent;
    return text ? JSON.parse(text) : null;
  }

  // One request and its whole answer: { status, ok, body }.
  async post(name, args) {
    const reply = await fetch(`http://127.0.0.1:${this.app.port}/mcp`, {
      method: "POST",
      headers: { ...this.headers, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++this.seq, method: "tools/call", params: { name, arguments: args } }),
    });
    return { status: reply.status, ok: reply.ok, body: await reply.text() };
  }

  // The listener moved (the app restarted): read settings again on the next call.
  forget() {
    this.app = null;
    this.headers = null;
  }
}

// A stateless reply is either plain JSON or one SSE event whose `data:` lines carry it.
export function parseReply(body) {
  const trimmed = body.trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  const data = trimmed.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart());
  if (data.length === 0) throw new Error("Backlog sent an empty reply.");
  return JSON.parse(data.join("\n"));
}
