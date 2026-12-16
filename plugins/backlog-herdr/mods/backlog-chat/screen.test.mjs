// node --test plugins/backlog-herdr/mods/backlog-chat/screen.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanScreen, promptGone, pickMono, MONO_FACES, widestLine, screenChanged, modeFrom, modeName, launchMode, modeChoices, modeLabel, turnOver, screenHeight, SCREEN_PAD } from "./screen.js";

// Terminal t1d, 2026-12-08: Claude died on a permission prompt, pwsh drew its prompt over the
// box, and the mouse and focus reports Claude had turned on were typed into it.
const LEFT = [
  " Bash command",
  " Read plugin version and list assets",
  " Do you want to proceed?",
  " ❯ 1. Yes",
  " jobsc   ~    [I[555;148;44M[555;148;43M[555;147;43M",
].join("\n");

const ASKING = [
  " Bash command",
  " Do you want to proceed?",
  " ❯ 1. Yes",
  "   2. Yes, and don't ask again for this command",
  "   3. No",
  "",
  " Esc to cancel · Tab to amend",
].join("\n");

test("leaked mouse and focus reports are cut from the screen", () => {
  assert.equal(cleanScreen(" jobsc ~ [I[555;148;44M[555;148;43M\x1b[<35;10;4M\x1b[O"), " jobsc ~ ");
  assert.equal(cleanScreen("a \x1b[31mred\x1b[0m word"), "a red word");
});

test("text that only looks like a report stays", () => {
  assert.equal(cleanScreen("see [I] and [1;2] here"), "see [I] and [1;2] here");
});

test("a prompt Claude still shows is not gone", () => {
  assert.equal(promptGone(ASKING), false);
});

test("a prompt a shell drew over is gone", () => {
  assert.equal(promptGone(LEFT), true);
  assert.equal(promptGone(" Do you want to proceed?\n ❯ 1. Yes\nPS C:\\Users\\me> "), true);
});

test("a prompt still drawing (its options, no footer yet) is not gone", () => {
  assert.equal(promptGone(" Do you want to proceed?\n ❯ 1. Yes\n   2. No"), false);
});

test("no screen is not a gone prompt", () => {
  assert.equal(promptGone(""), false);
  assert.equal(promptGone(null), false);
});

// The user's screenshot 2026-12-09: Fira Code not installed, so the screen card fell back to a
// proportional face and its columns no longer lined up.
test("the first installed monospace face is picked, in the order given", () => {
  assert.equal(pickMono(["Arial", "Consolas", "Cascadia Mono"], "Fira Code"), "Cascadia Mono");
  assert.equal(pickMono(["Consolas", "Courier New"], "Fira Code"), "Consolas");
  assert.equal(pickMono(["Fira Code", "Consolas"], "Fira Code"), "Fira Code");
});

test("Backlog's own face leads, and is the answer when none is installed", () => {
  assert.equal(MONO_FACES[0], "Fira Code");
  assert.equal(pickMono(["Arial", "Segoe UI"], "Fira Code"), "Fira Code");
  assert.equal(pickMono(null, "Fira Code"), "Fira Code");
});

test("the widest line counts characters, not UTF-16 units, and ignores a trailing CR", () => {
  assert.equal(widestLine(" a\n  bcd\r\n e"), 5);
  assert.equal(widestLine("❯ 1. Yes\n│ x │ \u{1F600}"), 8);
  assert.equal(widestLine(""), 0);
  assert.equal(widestLine(null), 0);
});

// Claude's prompt box, between two rules, and its footer under the second: the mode line, when
// the mode is not the default.
const RULE = "─".repeat(60);
const prompt = (footer, history = []) => [...history, RULE, "❯ ", RULE, ...footer].join("\n");

test("each footer's mode line names its mode", () => {
  assert.equal(modeFrom(prompt(["  ⏵⏵ accept edits on (shift+tab to cycle)"])), "acceptEdits");
  assert.equal(modeFrom(prompt(["  ⏸ plan mode on (shift+tab to cycle)"])), "plan");
  assert.equal(modeFrom(prompt(["  ⏵⏵ auto mode on (shift+tab to cycle)"])), "auto");
  assert.equal(modeFrom(prompt(["  ⏵⏵ bypass permissions on (shift+tab to cycle)"])), "bypassPermissions");
});

test("dontAsk's footer, unconfirmed, is matched loosely", () => {
  assert.equal(modeFrom(prompt(["  ⏵⏵ don't ask on (shift+tab to cycle)"])), "dontAsk");
  assert.equal(modeFrom(prompt(["  ⏵⏵ dont ask mode on"])), "dontAsk");
});

test("a footer with no mode line is the default mode, manual", () => {
  assert.equal(modeFrom(prompt(["  ? for shortcuts"])), "manual");
  assert.equal(modeFrom(prompt([])), "manual");
  assert.equal(modeFrom(`${prompt(["  ? for shortcuts", "", ""])}\r\n\r\n`), "manual");
});

test("a mode line in the history above the prompt box is not the current mode", () => {
  const history = ["● Done. The footer read", "  ⏵⏵ accept edits on (shift+tab to cycle)", "  ⏸ plan mode on", ""];
  assert.equal(modeFrom(prompt(["  ? for shortcuts"], history)), "manual");
  assert.equal(modeFrom(prompt(["  ⏵⏵ auto mode on (shift+tab to cycle)"], history)), "auto");
});

test("a prompt box that holds several lines still has its footer read", () => {
  assert.equal(modeFrom([RULE, "❯ first line", "  second line", RULE, "  ⏸ plan mode on (shift+tab to cycle)"].join("\n")), "plan");
});

test("a screen without Claude's prompt box, or with a box of Claude's open, says nothing", () => {
  assert.equal(modeFrom(""), null);
  assert.equal(modeFrom(null), null);
  assert.equal(modeFrom("PS C:\\Users\\me> "), null);
  assert.equal(modeFrom(`${RULE}\n Bash command\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n\n Esc to cancel · Tab to amend`), null);
  assert.equal(modeFrom(prompt([" Esc to cancel"])), null);
});

test("leaked escape sequences don't hide the mode line", () => {
  assert.equal(modeFrom(prompt(["  \x1b[35m⏸ plan mode on\x1b[0m (shift+tab to cycle)"])), "plan");
});

test("a transcript's or a command line's mode name is the chat's", () => {
  assert.equal(modeName("default"), "manual");
  assert.equal(modeName("manual"), "manual");
  assert.equal(modeName("acceptEdits"), "acceptEdits");
  assert.equal(modeName("bypassPermissions"), "bypassPermissions");
  assert.equal(modeName("whatever"), null);
  assert.equal(modeName(undefined), null);
});

test("the launch mode is read off Claude's command line", () => {
  assert.equal(launchMode('"C:\\bin\\claude.exe" --permission-mode acceptEdits --model opus'), "acceptEdits");
  assert.equal(launchMode("claude --permission-mode=plan"), "plan");
  assert.equal(launchMode('claude --permission-mode "dontAsk"'), "dontAsk");
  assert.equal(launchMode("claude --permission-mode default"), "manual");
  assert.equal(launchMode("claude --dangerously-skip-permissions"), "bypassPermissions");
  assert.equal(launchMode("claude --model opus"), null);
  assert.equal(launchMode(null), null);
});

test("the mode chip offers the shift+tab cycle's modes, never bypassPermissions", () => {
  assert.deepEqual(modeChoices("acceptEdits").map((c) => [c.mode, c.pickable]),
    [["manual", true], ["acceptEdits", false], ["plan", true], ["auto", true]]);
  assert.ok(!modeChoices("bypassPermissions").some((c) => c.mode === "bypassPermissions" && c.pickable));
  assert.ok(!modeChoices("manual").some((c) => c.mode === "bypassPermissions" || c.mode === "dontAsk"));
  assert.deepEqual(modeChoices(null).map((c) => c.mode), ["manual", "acceptEdits", "plan", "auto"]);
});

test("dontAsk shows while it is the mode, with why it can't be picked again", () => {
  const rows = modeChoices("dontAsk");
  const dontAsk = rows.find((c) => c.mode === "dontAsk");
  assert.equal(dontAsk.pickable, false);
  assert.match(dontAsk.reason, /launch/i);
  assert.deepEqual(rows.filter((c) => c.pickable).map((c) => c.mode), ["manual", "acceptEdits", "plan", "auto"]);
});

test("only dontAsk's row says the cycle can't come back to it", () => {
  const dontAsk = modeChoices("dontAsk").find((c) => c.mode === "dontAsk");
  const bypass = modeChoices("bypassPermissions").find((c) => c.mode === "bypassPermissions");
  assert.match(dontAsk.reason, /can't come back/);
  assert.match(bypass.reason, /never offers/);
  assert.doesNotMatch(bypass.reason, /can't come back/);
});

test("the chip's mode names are New session's", async () => {
  const sessions = await import("../backlog-sessions/sessions.js");
  for (const mode of sessions.PERMISSION_MODES) assert.equal(modeLabel(mode), sessions.modeLabel(mode));
  assert.equal(modeLabel(null), "Mode");
});

// The user's screenshot 2026-12-15: a long `gh pr create` prompt opened at its top and the card
// ended at "Do you want to proceed?", its options below the fold. The card is pinned to its
// bottom each time the screen changes, and only then, so a re-read of the same prompt leaves
// a reader who scrolled up where they are.
test("the screen card is pinned to its bottom when the screen changes, and only then", () => {
  assert.equal(screenChanged(null, ASKING), true);
  assert.equal(screenChanged(LEFT, ASKING), true);
  assert.equal(screenChanged(ASKING, ASKING), false);
  assert.equal(screenChanged(ASKING, null), false);
  assert.equal(screenChanged(ASKING, ""), false);
});

// Terminal t2d, 2026-12-16: the orchestrator's turn ended at 21:24 while its Monitor kept running,
// and herdr still called it working five minutes later.
const RULE_LINE = "─".repeat(60);
const screenWith = (above) => [
  "● backlog-herdr@0.34.0: self-paced.",
  "",
  ...above,
  "",
  RULE_LINE,
  "❯ ",
  RULE_LINE,
  "  ⏵⏵ auto mode on · 2 background tasks · ↓ to manage",
].join("\n");

test("a turn reads as over once the last spinner line is the one Claude leaves when it is done", () => {
  assert.equal(turnOver(screenWith([
    "✻ Worked for 50s · done 9:24 PM · 1 monitor still running",
    "",
    "∷ Autocompact is on auto, near 400k, for your 1M models · /autocompact to change",
  ])), true);
  assert.equal(turnOver(screenWith(["✻ Cooked for 1m 12s"])), true);
});

test("a turn still running, or a screen that says neither, is not read as over", () => {
  assert.equal(turnOver(screenWith(["✻ Worked for 50s · done 9:24 PM", "", "> next tick", "", "✶ Herding… (esc to interrupt · 4s · ↓ 120 tokens)"])), false);
  assert.equal(turnOver(screenWith(["✢ Thinking…"])), false);
  assert.equal(turnOver(screenWith(["Some reply text."])), false);
  assert.equal(turnOver(""), false);
  // A box of Claude's own: its footer under the last rule, never the prompt.
  assert.equal(turnOver(`${screenWith(["✻ Worked for 50s"])}\n Do you want to proceed?\n ❯ 1. Yes\n Esc to cancel`), false);
});

test("a reply's bullet that reads like a finished spinner is no turn over", () => {
  assert.equal(turnOver(screenWith(["* Waited for 3 seconds before retrying"])), false);
});

test("screenHeight fits a short screen and caps a long one at the room the chat leaves", () => {
  assert.equal(screenHeight(3, 15, 400), 3 * 15 + 2 * SCREEN_PAD + 1);
  assert.equal(screenHeight(60, 15, 400), 400);
  assert.equal(screenHeight(0, 15, 400), 2 * SCREEN_PAD + 1);
});
