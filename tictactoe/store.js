// The app's settings store: the shared store, saving under `tictactoe_` names with its own vault.
//
// createSettingsStore only accepts the storage names in shared/data/storage-names.js. So it is given the name "reader", and
// the storage adapters below rename every name on the way to and from extension storage. Only `tictactoe_*` names reach
// storage, and the extension's storage is private to it, so the "reader" name never meets the Reader's data.

import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

export const STORAGE_NAME = "tictactoe";
const SHARED_NAME = "reader"; // what createSettingsStore accepts; never stored

export const TICTACTOE_DEFAULTS = Object.freeze({ theme: "kiro", opponent: "local" });

const rename = (name, from, to) => (typeof name === "string" && name.startsWith(`${from}_`) ? `${to}_${name.slice(from.length + 1)}` : name);
const toOwn = (name) => rename(name, SHARED_NAME, STORAGE_NAME);
const toShared = (name) => rename(name, STORAGE_NAME, SHARED_NAME);
const renameKeys = (object, fn) => Object.fromEntries(Object.entries(object ?? {}).map(([k, v]) => [fn(k), v]));

/** A storage area that reads and writes `tictactoe_<x>` for the shared store's `reader_<x>`. */
export function createNameMappedStorage(area = () => globalThis["chrome"]?.storage?.local) {
  const real = () => {
    const a = typeof area === "function" ? area() : area;
    if (!a) throw new Error("No storage area available.");
    return a;
  };
  return {
    async get(keys) {
      return renameKeys(await real().get(keys.map(toOwn)), toShared);
    },
    async set(values) {
      return real().set(renameKeys(values, toOwn));
    },
  };
}

/** A change source whose listeners see `reader_<x>` for each changed `tictactoe_<x>`. */
export function createNameMappedChanges(source = () => globalThis["chrome"]?.storage?.onChanged) {
  const real = () => (typeof source === "function" ? source() : source);
  const wrappers = new Map();
  return {
    addListener(fn) {
      const wrapper = (changes, areaName) => fn(renameKeys(changes, toShared), areaName);
      wrappers.set(fn, wrapper);
      real()?.addListener(wrapper);
    },
    removeListener(fn) {
      const wrapper = wrappers.get(fn);
      if (!wrapper) return;
      wrappers.delete(fn);
      real()?.removeListener(wrapper);
    },
  };
}

export function createTicTacToeVault() {
  // requirePersistentKey: a key held only in memory would encrypt secrets that nothing can read again.
  return createVault({ dbName: "ai_neev_kit_tictactoe", storeName: "keys", keyId: "master", prefix: "enc:v1:", requirePersistentKey: true });
}

export function createTicTacToeStore(options = {}) {
  const { area, source, encryption, ...rest } = options;
  return createSettingsStore({
    app: SHARED_NAME,
    encryption: encryption ?? createTicTacToeVault(),
    defaults: TICTACTOE_DEFAULTS,
    storage: createNameMappedStorage(area),
    changeSource: createNameMappedChanges(source),
    ...rest,
  });
}
