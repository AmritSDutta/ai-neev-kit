// The agent's settings store: its own vault and its own defaults.

import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

export const AGENT_DEFAULTS = Object.freeze({ confirmToolCalls: true, includeCrossOriginTools: false });

export function createAgentVault() {
  return createVault({ dbName: "ai_neev_kit_agent", storeName: "keys", keyId: "master", prefix: "enc:v1:" });
}

export function createAgentStore(options = {}) {
  return createSettingsStore({ encryption: options.encryption ?? createAgentVault(), defaults: AGENT_DEFAULTS, ...options });
}
