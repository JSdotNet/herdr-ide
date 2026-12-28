// A page a session published with the claude.ai artifacts connector instead of the `Artifact` tool:
// `mcp__claude-artifacts__publish_files` and the connector's other tools that make or change one.

const PAGE_URL = /^https:\/\/claude\.ai\/(?:code\/)?artifact\/[A-Za-z0-9-]+$/;
const PUBLISHES = new Set(["publish_files", "publish_version", "edit_version", "create_from_type"]);

export function isConnectorPublish(name) {
  const parts = String(name ?? "").split("__");
  return parts[0] === "mcp" && parts.length > 2 && PUBLISHES.has(parts.at(-1));
}

// The answer is one line of JSON, with prose for the model in the lines after it.
function answerOf(text) {
  for (const line of String(text ?? "").split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    try { return JSON.parse(line); } catch { /* prose that starts with a brace */ }
  }
  return null;
}

// { url, title, file } of the page a call published, or null when it is no publish or its answer
// names none. `file` is the local index.html the page came from; undefined when the call sent other
// files only, so an earlier one still holds; null when the page now differs from any local file.
export function connectorPublish(name, input, text) {
  if (!isConnectorPublish(name)) return null;
  const answer = answerOf(text);
  if (typeof answer?.url !== "string" || !PAGE_URL.test(answer.url)) return null;
  const title = answer.title || input?.title;
  const tool = String(name).split("__").pop();
  let file = null;
  if (tool === "publish_files") {
    const files = Array.isArray(input?.files) ? input.files : [];
    const path = files.find((f) => f?.as === "index.html")?.path;
    file = typeof path === "string" && path ? path : undefined;
  } else if (tool === "edit_version" && input?.path && input.path !== "index.html") file = undefined;
  return { url: answer.url, title: title ? String(title) : null, file };
}
