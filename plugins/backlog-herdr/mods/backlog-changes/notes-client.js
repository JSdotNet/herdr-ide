// The one call backlog-changes makes that backlog.js (backlog-queue's client, byte for byte) has
// no verb for: POST /change-notes, the listener's route for a note on a changed line, under the
// same Herdr mods grant and token (plugins/backlog-herdr/README.md, "A mod's grant on Backlog's
// listener"). It answers the saved note: { repository, repositoryAlias, chapterPath, line, side,
// note: { id, blockIndex, body, … } }.

import { BacklogClient } from "./backlog.js";

const TOKEN_MS = 12 * 60_000;

export class NotesClient extends BacklogClient {
  async postNote(note, retried = false) {
    if (!this.headers || Date.now() - this.tokenAt > TOKEN_MS) await this.token();
    const reply = await fetch(`http://127.0.0.1:${this.app.port}/change-notes`, {
      method: "POST",
      headers: { ...this.headers, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(note),
    });
    if (reply.status === 401 && !retried) {
      this.headers = null;
      return this.postNote(note, true);
    }
    const text = await reply.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    if (reply.status === 403) throw new Error("The Herdr mods grant may not leave notes: is the Backlog app up to date?");
    if (reply.status === 404 && !body?.error) throw new Error("This Backlog app has no note route yet: update it.");
    if (!reply.ok) throw new Error(body?.error ?? `Backlog answered ${reply.status}.`);
    return body;
  }
}
