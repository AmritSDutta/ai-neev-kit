// A small stand-in for document.modelContext, plus the six sample tools for the agent demo.
// It only installs itself when the browser does not already provide document.modelContext.
// Plain script, no modules, no build step.
(function () {
  "use strict";

  // Two shapes, chosen by the page URL:
  //   default      getTools() returns plain objects that carry their own execute function (the older shape).
  //   ?mode=chrome getTools() returns fresh Tool objects with getters only and no execute function, the way
  //                Chrome's Tool interface works. They run through modelContext.executeTool(tool, input), and only
  //                a Tool from the latest getTools() call is accepted.
  function wantsChromeMode() {
    try {
      return typeof window !== "undefined" && !!window.location && /(^|[?&])mode=chrome(&|$)/.test(String(window.location.search || ""));
    } catch (err) {
      return false;
    }
  }

  function createModelContext(chromeMode) {
    var registry = new Map();
    var target = new EventTarget();
    var latest = new Set(); // the Tool objects from the most recent getTools() call (chrome mode)

    function makeTool(tool) {
      var snapshot = { name: tool.name, description: tool.description, inputSchema: tool.inputSchema || null, annotations: tool.annotations || null };
      var origin = typeof location !== "undefined" && location.origin ? location.origin : "";
      var obj = {};
      var getters = {
        name: snapshot.name, title: null, description: snapshot.description, inputSchema: snapshot.inputSchema,
        outputSchema: null, annotations: snapshot.annotations, origin: origin, source: null,
      };
      Object.keys(getters).forEach(function (key) {
        Object.defineProperty(obj, key, { get: function () { return getters[key]; }, enumerable: false });
      });
      return obj;
    }

    var mc = {
      ontoolchange: null,
      addEventListener: function (type, listener, options) { target.addEventListener(type, listener, options); },
      removeEventListener: function (type, listener, options) { target.removeEventListener(type, listener, options); },
      // Same-origin tools only. The demo has no cross-origin tools, so options are accepted and ignored.
      getTools: function () {
        var tools = Array.from(registry.values());
        if (chromeMode) {
          latest = new Set(tools.map(makeTool));
          return Promise.resolve(Array.from(latest));
        }
        return Promise.resolve(tools.map(function (tool) {
          return {
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: tool.annotations,
            execute: tool.execute,
          };
        }));
      },
      // Takes a Tool object, never a name. In chrome mode it must come from the latest getTools() call.
      executeTool: function (tool, input) {
        try {
          if (!tool || typeof tool !== "object") throw new TypeError("Argument 1 is not a Tool object.");
          if (chromeMode && !latest.has(tool)) throw new Error("Unknown tool: it is not from the latest getTools() call.");
          var registered = registry.get(tool.name);
          if (!registered) throw new Error("Unknown tool: " + String(tool.name));
          return Promise.resolve(registered.execute(input));
        } catch (err) {
          return Promise.reject(err);
        }
      },
      registerTool: function (tool) {
        if (!tool || typeof tool.name !== "string" || typeof tool.execute !== "function") {
          throw new TypeError("A tool needs a name and an execute function.");
        }
        registry.set(tool.name, tool);
        notify();
        return function () { mc.unregisterTool(tool.name); };
      },
      unregisterTool: function (name) {
        if (registry.delete(name)) notify();
      },
      // Not part of any standard. The demo uses it to announce that a tool's description changed.
      notifyToolChange: function () { notify(); },
    };

    function notify() {
      var event = new Event("toolchange");
      if (typeof mc.ontoolchange === "function") {
        try { mc.ontoolchange(event); } catch (err) { /* a page handler must not break the demo */ }
      }
      target.dispatchEvent(event);
    }

    return mc;
  }

  var SAMPLE_CATALOG = [
    { id: "c-101", name: "Trail running shoes", category: "footwear", price: 89.0 },
    { id: "c-102", name: "Waterproof hiking boots", category: "footwear", price: 149.0 },
    { id: "c-103", name: "Merino base layer", category: "clothing", price: 64.5 },
    { id: "c-104", name: "Insulated water bottle", category: "gear", price: 27.0 },
    { id: "c-105", name: "Headlamp, 400 lumens", category: "gear", price: 39.9 },
    { id: "c-106", name: "Two-person tent", category: "shelter", price: 219.0 },
    { id: "c-107", name: "Down sleeping bag", category: "shelter", price: 189.0 },
    { id: "c-108", name: "Trekking poles", category: "gear", price: 54.0 },
    { id: "c-109", name: "Rain shell jacket", category: "clothing", price: 129.0 },
    { id: "c-110", name: "Wool hiking socks", category: "clothing", price: 18.0 },
    { id: "c-111", name: "Camp stove", category: "cooking", price: 45.0 },
    { id: "c-112", name: "Titanium cookset", category: "cooking", price: 72.0 },
  ];

  var READ_ONLY = { readOnlyHint: true, consequentialHint: false };
  var MUTATING = { readOnlyHint: false, consequentialHint: true };
  var THEMES = ["light", "dark", "contrast"];

  function toObject(args) {
    return args && typeof args === "object" && !Array.isArray(args) ? args : {};
  }

  /**
   * Registers the six sample tools. `page` connects them to the demo page:
   *   info() -> object, notes() -> array, addNote(text) -> count, setTheme(name), increment(amount) -> value,
   *   log(name, args)
   */
  function registerSampleTools(mc, page, options) {
    var extraDescription = (options && options.getDescriptionSuffix) || function () { return ""; };
    var tools = [
      {
        name: "get_page_info",
        get description() { return "Return the title, URL, theme, counter value, and note count of this demo page." + extraDescription(); },
        inputSchema: { type: "object", properties: {} },
        annotations: READ_ONLY,
        execute: function (args) { page.log("get_page_info", toObject(args)); return page.info(); },
      },
      {
        name: "list_notes",
        description: "List the notes stored on this page, newest last.",
        inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 50, description: "Most notes to return." } } },
        annotations: READ_ONLY,
        execute: function (args) {
          var a = toObject(args);
          page.log("list_notes", a);
          var limit = Number.isInteger(a.limit) ? Math.min(50, Math.max(1, a.limit)) : 50;
          return { notes: page.notes().slice(-limit) };
        },
      },
      {
        name: "search_catalog",
        description: "Search the sample outdoor-gear catalog by name or category.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Words to look for in the item name or category." },
            max_results: { type: "integer", minimum: 1, maximum: 10, description: "Most items to return. Default 5." },
          },
          required: ["query"],
        },
        annotations: READ_ONLY,
        execute: function (args) {
          var a = toObject(args);
          page.log("search_catalog", a);
          var query = typeof a.query === "string" ? a.query.trim().toLowerCase() : "";
          if (!query) throw new Error("query is required.");
          var max = Number.isInteger(a.max_results) ? Math.min(10, Math.max(1, a.max_results)) : 5;
          var words = query.split(/\s+/);
          var hits = SAMPLE_CATALOG.filter(function (item) {
            var text = (item.name + " " + item.category).toLowerCase();
            return words.every(function (w) { return text.indexOf(w) !== -1; });
          });
          return { query: query, total: hits.length, items: hits.slice(0, max) };
        },
      },
      {
        name: "append_note",
        description: "Add a note to this page. This changes the page.",
        inputSchema: {
          type: "object",
          properties: { text: { type: "string", minLength: 1, maxLength: 500, description: "The note text." } },
          required: ["text"],
        },
        annotations: MUTATING,
        execute: function (args) {
          var a = toObject(args);
          page.log("append_note", a);
          if (typeof a.text !== "string" || !a.text.trim()) throw new Error("text is required.");
          return { ok: true, noteCount: page.addNote(a.text.trim().slice(0, 500)) };
        },
      },
      {
        name: "set_theme",
        description: "Change the color theme of this page. This changes the page.",
        inputSchema: {
          type: "object",
          properties: { theme: { type: "string", enum: THEMES, description: "The theme to apply." } },
          required: ["theme"],
        },
        annotations: MUTATING,
        execute: function (args) {
          var a = toObject(args);
          page.log("set_theme", a);
          if (THEMES.indexOf(a.theme) === -1) throw new Error("theme must be one of: " + THEMES.join(", ") + ".");
          page.setTheme(a.theme);
          return { ok: true, theme: a.theme };
        },
      },
      {
        name: "increment_counter",
        description: "Add to the counter shown on this page. This changes the page.",
        inputSchema: {
          type: "object",
          properties: { amount: { type: "integer", minimum: 1, maximum: 100, description: "How much to add. Default 1." } },
        },
        annotations: MUTATING,
        execute: function (args) {
          var a = toObject(args);
          page.log("increment_counter", a);
          var amount = a.amount === undefined ? 1 : a.amount;
          if (!Number.isInteger(amount) || amount < 1 || amount > 100) throw new Error("amount must be a whole number from 1 to 100.");
          return { ok: true, counter: page.increment(amount) };
        },
      },
    ];
    tools.forEach(function (tool) { mc.registerTool(tool); });
    return tools.map(function (tool) { return tool.name; });
  }

  var existing = typeof document !== "undefined" ? document.modelContext : undefined;
  var chromeMode = wantsChromeMode();
  var modelContext = existing || createModelContext(chromeMode);
  if (!existing && typeof document !== "undefined") {
    try {
      Object.defineProperty(document, "modelContext", { value: modelContext, configurable: true });
    } catch (err) {
      document.modelContext = modelContext;
    }
  }

  var api = {
    modelContext: modelContext,
    registerSampleTools: registerSampleTools,
    SAMPLE_CATALOG: SAMPLE_CATALOG,
    isPolyfill: !existing,
    mode: existing ? "native" : chromeMode ? "chrome" : "default",
  };
  if (typeof window !== "undefined") window.aiNeevDemo = api;
})();
