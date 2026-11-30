// Helpers for trying the reader's selection toggle. They only select text; they do not change the article.
(function () {
  "use strict";

  var status = document.getElementById("selection-status");

  function show() {
    var text = String(window.getSelection() || "").trim();
    status.textContent = text ? "Selected " + text.length + " characters." : "Nothing selected.";
  }

  document.getElementById("select-quote").addEventListener("click", function () {
    var quote = document.querySelector(".pull-quote");
    var range = document.createRange();
    range.selectNodeContents(quote);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    show();
  });

  document.getElementById("clear-selection").addEventListener("click", function () {
    window.getSelection().removeAllRanges();
    show();
  });

  document.addEventListener("selectionchange", show);
})();
