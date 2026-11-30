// The reader's settings store: its own vault and its own defaults.

import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

export const READER_DEFAULTS = Object.freeze({ includeSelection: true, decisionRouting: false });

export function createReaderVault() {
  return createVault({ dbName: "ai_neev_kit_reader", storeName: "keys", keyId: "master", prefix: "enc:v1:" });
}

export function createReaderStore(options = {}) {
  return createSettingsStore({ encryption: options.encryption ?? createReaderVault(), defaults: READER_DEFAULTS, ...options });
}
