// Compares x.y.z versions: for the mods' self-update (./mods-update.js) and, as the copy
// scripts/versions.mjs, for the filing of errors. Free of herdr and Node.

// [major, minor, patch] of an x.y.z version (a leading v and any prerelease or build ignored), or
// null when it is not one.
function partsOf(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(version ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export const isVersion = (version) => partsOf(version) !== null;

// -1, 0 or 1 as a is older, the same as or newer than b. A version that is not x.y.z sorts below
// every one that is.
export function compareVersions(a, b) {
  const pa = partsOf(a);
  const pb = partsOf(b);
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}
