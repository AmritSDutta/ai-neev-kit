// Connects the sample tools to the agent demo page. Everything shown comes from the page's own state.
(function () {
  "use strict";

  var demo = window.aiNeevDemo;
  var state = { counter: 0, notes: [], theme: "light", markup: false };

  var counterEl = document.getElementById("counter");
  var notesEl = document.getElementById("notes");
  var themeEl = document.getElementById("theme-name");
  var logEl = document.getElementById("call-log");
  var statusEl = document.getElementById("api-status");

  function render() {
    counterEl.textContent = String(state.counter);
    themeEl.textContent = state.theme;
    document.documentElement.setAttribute("data-theme", state.theme);
    var items = state.notes.length
      ? state.notes.map(function (n) {
          var li = document.createElement("li");
          li.textContent = n.text + " (" + n.createdAt + ")";
          return li;
        })
      : [Object.assign(document.createElement("li"), { textContent: "No notes yet." })];
    notesEl.replaceChildren.apply(notesEl, items);
  }

  function log(name, args) {
    var li = document.createElement("li");
    li.textContent = new Date().toLocaleTimeString() + "  " + name + "  " + JSON.stringify(args);
    logEl.insertBefore(li, logEl.firstChild);
    while (logEl.children.length > 50) logEl.removeChild(logEl.lastChild);
  }

  var page = {
    info: function () {
      return {
        title: document.title,
        url: location.href,
        theme: state.theme,
        counter: state.counter,
        noteCount: state.notes.length,
      };
    },
    notes: function () { return state.notes.map(function (n) { return { text: n.text, createdAt: n.createdAt }; }); },
    addNote: function (text) {
      state.notes.push({ text: text, createdAt: new Date().toISOString() });
      render();
      return state.notes.length;
    },
    setTheme: function (theme) { state.theme = theme; render(); },
    increment: function (amount) { state.counter += amount; render(); return state.counter; },
    log: log,
  };

  var names = demo.registerSampleTools(demo.modelContext, page, {
    getDescriptionSuffix: function () {
      // Lets you check that a page's markup in a tool description is shown as text, not run.
      return state.markup ? ' <b>bold?</b> <img src=x onerror="alert(1)">' : "";
    },
  });

  statusEl.textContent = (demo.isPolyfill ? "Using the built-in polyfill (" + demo.mode + " mode). " : "Using the browser's modelContext. ") + names.length + " tools registered: " + names.join(", ") + ".";

  document.getElementById("markup-toggle").addEventListener("change", function (event) {
    state.markup = event.target.checked;
    // The description is read fresh on every getTools() call. Announce the change so the extension re-reads it.
    if (typeof demo.modelContext.notifyToolChange === "function") demo.modelContext.notifyToolChange();
  });

  document.getElementById("manual-increment").addEventListener("click", function () { page.increment(1); });
  document.getElementById("manual-reset").addEventListener("click", function () { state.counter = 0; state.notes = []; state.theme = "light"; render(); });

  render();
})();
