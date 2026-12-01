// The agent's settings store: its own vault and its own defaults.

import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

// confirmToolCalls is kept because docs/PLAN.md lists it, but nothing reads it and no setting controls it.
// A page tool that can change the page always asks first (see guard.js). Do not read it as an off switch.
export const AGENT_DEFAULTS = Object.freeze({ confirmToolCalls: true, includeCrossOriginTools: false });

export function createAgentVault() {
  return createVault({ dbName: "ai_neev_kit_agent", storeName: "keys", keyId: "master", prefix: "enc:v1:" });
}

export function createAgentStore(options = {}) {
  return createSettingsStore({ encryption: options.encryption ?? createAgentVault(), defaults: AGENT_DEFAULTS, ...options });
}
