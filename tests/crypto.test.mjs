import test from "node:test";
import assert from "node:assert/strict";
import { createVault } from "../shared/data/crypto.js";

const make = (name = "t") => createVault({ dbName: `test_${name}_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });

test("round trip", async () => {
  const v = make();
  const enc = await v.encryptString("sk-secret-123");
  assert.ok(v.isEncrypted(enc));
  assert.match(enc, /^enc:v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
  assert.equal(await v.decryptString(enc), "sk-secret-123");
});

test("empty string stays empty", async () => {
  const v = make();
  assert.equal(await v.encryptString(""), "");
  assert.equal(await v.decryptString(""), "");
});

test("unique IVs per value", async () => {
  const v = make();
  const a = await v.encryptString("same");
  const b = await v.encryptString("same");
  assert.notEqual(a, b);
  assert.notEqual(a.split(":")[2], b.split(":")[2]);
});

test("IV is 12 bytes", async () => {
  const v = make();
  const enc = await v.encryptString("x");
  assert.equal(Buffer.from(enc.split(":")[2], "base64").length, 12);
});

test("master key is non-extractable AES-GCM 256", async () => {
  const key = await make().getMasterKey();
  assert.equal(key.extractable, false);
  assert.equal(key.algorithm.name, "AES-GCM");
  assert.equal(key.algorithm.length, 256);
});

test("tampered value returns empty string and warning omits ciphertext", async () => {
  const v = make();
  const enc = await v.encryptString("secret");
  const parts = enc.split(":");
  const raw = Buffer.from(parts[3], "base64");
  raw[0] ^= 0xff;
  const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${raw.toString("base64")}`;
  const warnings = [];
  const orig = console.warn;
  console.warn = (...a) => warnings.push(a.join(" "));
  try {
    assert.equal(await v.decryptString(tampered), "");
    assert.equal(await v.decryptString("enc:v1:garbage"), "");
  } finally {
    console.warn = orig;
  }
  assert.equal(warnings.length, 2);
  for (const w of warnings) {
    assert.ok(!w.includes(parts[3]));
    assert.ok(!w.includes(tampered));
  }
});

test("a different vault cannot decrypt", async () => {
  const a = make("a");
  const b = make("b");
  const enc = await a.encryptString("secret");
  const orig = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await b.decryptString(enc), "");
  } finally {
    console.warn = orig;
  }
});

test("plain text passes through decrypt; isEncrypted is false", async () => {
  const v = make();
  assert.equal(v.isEncrypted("plain"), false);
  assert.equal(await v.decryptString("plain"), "plain");
});

test("same vault ids share the in-memory key when IndexedDB is unavailable", async () => {
  const opts = { dbName: "shared_mem_db", storeName: "keys", keyId: "k", prefix: "enc:v1:" };
  const v1 = createVault(opts);
  const v2 = createVault(opts);
  assert.equal(await v2.decryptString(await v1.encryptString("hello")), "hello");
});
