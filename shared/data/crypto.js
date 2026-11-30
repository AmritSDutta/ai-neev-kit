// AES-GCM-256 vault. The master key is non-extractable and persisted in IndexedDB.
// If IndexedDB is unavailable, a module-level in-memory key is used instead.

const DEFAULT_PREFIX = "enc:v1:";
const memoryKeys = new Map();

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromBase64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDb(idb, dbName, storeName) {
  return new Promise((resolve, reject) => {
    const req = idb.open(dbName, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(storeName)) req.result.createObjectStore(storeName);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });
}

function generateKey() {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export function createVault({ dbName, storeName = "keys", keyId = "master", prefix = DEFAULT_PREFIX } = {}) {
  if (!dbName) throw new Error("createVault requires dbName");
  const memoryId = `${dbName}/${storeName}/${keyId}`;
  let keyPromise = null;

  async function loadFromIndexedDb() {
    const idb = globalThis.indexedDB;
    if (!idb) return null;
    const db = await openDb(idb, dbName, storeName);
    try {
      const existing = await idbRequest(db.transaction(storeName, "readonly").objectStore(storeName).get(keyId));
      if (existing) return existing;
      const key = await generateKey();
      await idbRequest(db.transaction(storeName, "readwrite").objectStore(storeName).put(key, keyId));
      return key;
    } finally {
      db.close();
    }
  }

  async function resolveKey() {
    try {
      const key = await loadFromIndexedDb();
      if (key) return key;
    } catch {
      // fall through to the in-memory key
    }
    if (!memoryKeys.has(memoryId)) memoryKeys.set(memoryId, await generateKey());
    return memoryKeys.get(memoryId);
  }

  function getMasterKey() {
    if (!keyPromise) {
      keyPromise = resolveKey().catch((err) => {
        keyPromise = null;
        throw err;
      });
    }
    return keyPromise;
  }

  function isEncrypted(value) {
    return typeof value === "string" && value.startsWith(prefix);
  }

  async function encryptString(plain) {
    if (typeof plain !== "string" || plain === "") return "";
    const key = await getMasterKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(plain);
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
    return `${prefix}${toBase64(iv)}:${toBase64(cipher)}`;
  }

  async function decryptString(value) {
    if (typeof value !== "string" || value === "") return "";
    if (!isEncrypted(value)) return value; // legacy plain text passes through
    try {
      const [ivText, cipherText, ...extra] = value.slice(prefix.length).split(":");
      if (!ivText || !cipherText || extra.length) throw new Error("malformed value");
      const iv = fromBase64(ivText);
      if (iv.length !== 12) throw new Error("bad iv length");
      const key = await getMasterKey();
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, fromBase64(cipherText));
      return new TextDecoder().decode(plain);
    } catch (err) {
      console.warn(`[vault:${dbName}] could not decrypt a stored value (${err?.name || "Error"}).`);
      return "";
    }
  }

  return { encryptString, decryptString, isEncrypted, getMasterKey };
}
