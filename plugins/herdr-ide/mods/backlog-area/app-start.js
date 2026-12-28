// This app start, for flags in shared(), which herdr persists across restarts: a flag that holds
// this start rather than `true` is set again by the next one. herdr runs a mod's module once for
// every copy, so both are one value per app start.

// When it began, in ms: ./tool-tabs.js TOOLS_STARTED holds it.
export const STARTED_AT = Date.now();
// Its token: ./menu-modes.js startReset and main.js's APPLIED compare it.
export const START = `${STARTED_AT}-${Math.random()}`;
