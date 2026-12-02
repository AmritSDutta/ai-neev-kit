// How many of a graph's relations to show. Every relation has a level, from 1 (the two topics share a sentence) to 4 (they only
// share a section). The page shows the relations at or below the chosen level, and remembers the choice on this device.
// Pure apart from the storage object passed in, so it runs in Node.

export const LINK_LEVELS = Object.freeze([
  { level: 1, label: "Same sentence" },
  { level: 2, label: "Plus same paragraph" },
  { level: 3, label: "Plus neighbouring paragraphs" },
  { level: 4, label: "Plus same section" },
]);
export const DEFAULT_LEVEL = 3;
export const STORAGE_KEY = "ontologyLinkLevel";

/** A stored or typed value as a level from 1 to 4. Anything else is the default. */
export function readLevel(raw) {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^[1-4]$/.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 4 ? n : DEFAULT_LEVEL;
}

const levelOf = (relation) => relation.level ?? 1; // a version 1 relation has no level, and counts as level 1

/** The relations shown at `level`: those at that level or stronger. */
export const visibleRelations = (relations, level) => relations.filter((r) => levelOf(r) <= level);

/** How many relations the chosen level hides. */
export const hiddenCount = (relations, level) => relations.length - visibleRelations(relations, level).length;

/** The remembered level, or the default when nothing is stored or the browser refuses storage. */
export function loadLevel(storage) {
  try {
    return readLevel(storage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_LEVEL;
  }
}

/** Remembers the level. Returns false when the browser refuses; the page then simply forgets it next time. */
export function saveLevel(storage, level) {
  try {
    storage.setItem(STORAGE_KEY, String(readLevel(level)));
    return true;
  } catch {
    return false;
  }
}
