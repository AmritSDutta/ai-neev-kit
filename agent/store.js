// The agent's settings store: its own vault and its own defaults.

import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

export const AGENT_DEFAULTS = Object.freeze({ confirmToolCalls: true, includeCrossOriginTools: false });

export function createAgentVault() {
  // requirePersistentKey: if the browser cannot store the master key, keys are not saved at all, because a key
  // held only in memory would encrypt secrets that nothing can read again.
  return createVault({ dbName: "ai_neev_kit_agent", storeName: "keys", keyId: "master", prefix: "enc:v1:", requirePersistentKey: true });
}

export function createAgentStore(options = {}) {
  return createSettingsStore({ encryption: options.encryption ?? createAgentVault(), defaults: AGENT_DEFAULTS, ...options });
}
