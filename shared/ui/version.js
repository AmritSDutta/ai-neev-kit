// The extension's version, shown in the footer line just before "Privacy & Terms". The "|" between them is drawn by CSS only
// while the version is there, so a page whose version could not be read shows just the link.
// The extension API is passed in as `ext`, because the shared code never calls the browser's extension API itself.

/** Writes `v<version>` into `node` (with textContent). Returns false, and leaves `node` empty, when the version cannot be read. */
export function showVersion({ ext, node }) {
  let version;
  try {
    version = ext?.runtime?.getManifest?.()?.version;
  } catch {
    version = undefined;
  }
  if (!node || typeof version !== "string" || !/^\d+(?:\.\d+){0,3}$/.test(version)) return false;
  node.textContent = `v${version}`;
  return true;
}
