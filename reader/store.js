// The reader's settings store: its own vault and its own defaults.

import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

export const READER_DEFAULTS = Object.freeze({ includeSelection: true, decisionRouting: false, ontologyEnabled: false });

export function createReaderVault() {
  // requirePersistentKey: if the browser cannot store the master key, keys are not saved at all, because a key
  // held only in memory would encrypt secrets that nothing can read again.
  return createVault({ dbName: "ai_neev_kit_reader", storeName: "keys", keyId: "master", prefix: "enc:v1:", requirePersistentKey: true });
}

export function createReaderStore(options = {}) {
  return createSettingsStore({ app: "reader", encryption: options.encryption ?? createReaderVault(), defaults: READER_DEFAULTS, ...options });
}
