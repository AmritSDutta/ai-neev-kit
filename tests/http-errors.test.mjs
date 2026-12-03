import test from "node:test";
import assert from "node:assert/strict";
import { httpErrorMessage, httpError, providerReason, unreachableMessage, ERROR_DETAIL_CHARS } from "../shared/web/http.js";

const GEMINI_503 = JSON.stringify({
  error: {
    code: 503,
    message: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
    status: "UNAVAILABLE",
  },
}, null, 2);

test("a busy Gemini reads as one plain sentence with the provider's own reason, and no JSON", () => {
  assert.equal(
    httpErrorMessage("Gemini", 503, GEMINI_503),
    "Gemini is busy or unavailable right now (HTTP 503). This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
  );
});

test("each common code has plain words, and a setup code also says what to check in Settings", () => {
  const rows = [
    [400, "P rejected the request (HTTP 400)."],
    [401, "P rejected the API key (HTTP 401). Check the key in Settings."],
    [403, "P refused access (HTTP 403). Check the key and its permissions in Settings."],
    [404, "P could not find the model or address (HTTP 404). Check the model name and address in Settings."],
    [408, "P timed out (HTTP 408). Try again."],
    [413, "P found the request too large (HTTP 413)."],
    [429, "P reached its rate limit or quota (HTTP 429). Wait a moment and try again."],
    [500, "P had an error on its side (HTTP 500). Try again."],
    [502, "P had an error on its side (HTTP 502). Try again."],
    [503, "P is busy or unavailable right now (HTTP 503). Try again in a moment."],
    [504, "P timed out (HTTP 504). Try again."],
    [418, "P returned an error (HTTP 418)."],
  ];
  for (const [status, want] of rows) assert.equal(httpErrorMessage("P", status, ""), want, String(status));
  assert.equal(httpErrorMessage("P", 401, '{"error":{"message":"API key not valid"}}'), "P rejected the API key (HTTP 401). API key not valid. Check the key in Settings.");
  assert.equal(httpErrorMessage("P", 500, '{"error":{"message":"Internal"}}'), "P had an error on its side (HTTP 500). Internal.", "a provider reason replaces a generic hint");
});

test("the provider's reason is read from the usual shapes", () => {
  assert.equal(providerReason(JSON.stringify({ error: { message: "a  b\n c" } })), "a b c.");
  assert.equal(providerReason('{"error": "Invalid key"}'), "Invalid key.");
  assert.equal(providerReason('{"message": "Not found!"}'), "Not found!");
  assert.equal(providerReason('{"detail": "Unauthorized"}'), "Unauthorized.");
  assert.equal(providerReason('{"title": "No Definitions Found"}'), "No Definitions Found.");
  assert.equal(providerReason('{"error_description": "expired"}'), "expired.");
  assert.equal(providerReason('[{"error": {"message": "in a list"}}]'), "in a list.");
  assert.equal(providerReason('"just a string"'), "just a string.");
  assert.equal(providerReason("plain text reason"), "plain text reason.");
});

test("HTML pages, empty bodies, and JSON without a reason add nothing", () => {
  for (const body of ["", "   ", undefined, null, "<!DOCTYPE html><html><body>502 Bad Gateway</body></html>", "<html>", '{"code": 5}', "[]", "42", '{"detail": [{"loc": 1}]}']) {
    assert.equal(providerReason(body), "", String(body));
  }
  assert.equal(httpErrorMessage("Gemini", 502, "<html><body>Bad gateway</body></html>"), "Gemini had an error on its side (HTTP 502). Try again.");
});

test("a long reason is cut at a word with an ellipsis, and there is never a stray space before a colon", () => {
  const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
  const reason = providerReason(JSON.stringify({ error: { message: long } }));
  assert.ok(reason.length <= ERROR_DETAIL_CHARS, reason.length);
  assert.match(reason, /word\d+…$/);
  for (const status of [400, 401, 429, 503, 599]) assert.doesNotMatch(httpErrorMessage("Gemini", status, GEMINI_503), / :|\s{2}/);
});

test("the error keeps the status and the body for callers that need them", () => {
  const err = httpError("P", 400, '{"error":"bad"}');
  assert.equal(err.status, 400);
  assert.equal(err.body, '{"error":"bad"}');
  assert.equal(err.message, "P rejected the request (HTTP 400). bad.");
});

test("a request that cannot be sent names the provider and says to check the connection", () => {
  assert.equal(unreachableMessage("Gemini", "Failed to fetch"), "Could not reach Gemini: Failed to fetch. Check the connection and try again.");
  assert.equal(unreachableMessage("Tavily", "  network\n down. "), "Could not reach Tavily: network down. Check the connection and try again.");
  assert.equal(unreachableMessage("P", ""), "Could not reach P. Check the connection and try again.");
});
