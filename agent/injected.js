// MAIN-world script: installs the shared page runtime. It uses no extension APIs.

import { createPageRuntime } from "../shared/webmcp/index.js";

const FLAG = Symbol.for("ai-neev-kit.agent.page-runtime");

if (!window[FLAG]) {
  window[FLAG] = true;
  createPageRuntime({ window, document }).install();
}
