/**
 * Optional Zero-Knowledge client-side encryption (PBKDF2-SHA256 + AES-GCM-256)
 * using the standard Web Crypto API. When a Pro user enables a sync passphrase,
 * State is encrypted in the browser before leaving for /api/sync, so the server
 * only ever sees opaque ciphertext.
 */

const ITERATIONS = 120_000;
const PREFIX = "cc-e2ee-v1:";

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function isEncryptedPayload(payload: string): boolean {
  return payload.startsWith(PREFIX);
}

export async function encryptPayload(plaintext: string, passphrase: string): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const enc = new TextEncoder();
  const ct = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, enc.encode(plaintext));
  return `${PREFIX}${toB64(salt)}.${toB64(iv)}.${toB64(new Uint8Array(ct))}`;
}

export async function decryptPayload(envelope: string, passphrase: string): Promise<string> {
  if (!envelope.startsWith(PREFIX)) throw new Error("NOT_ENCRYPTED");
  const parts = envelope.slice(PREFIX.length).split(".");
  if (parts.length !== 3) throw new Error("MALFORMED_CIPHERTEXT");
  const salt = fromB64(parts[0]);
  const iv = fromB64(parts[1]);
  const ct = fromB64(parts[2]);
  const key = await deriveKey(passphrase, salt);
  const pt = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, ct as BufferSource);
  return new TextDecoder().decode(pt);
}
