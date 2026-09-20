// src/lib/encryption.ts
//
// Application-level field encryption for sensitive patient data at rest
// (AES-256-GCM). Used for columns like date of birth and home address -
// a plain database backup or a leaked DB credential should not hand
// over readable PII.
//
// Each encrypted value stores [12-byte IV][16-byte auth tag][ciphertext],
// base64-encoded, so every value gets its own random IV (required for
// GCM - reusing an IV with the same key breaks its security guarantees)
// while still being a single string that fits in one VARCHAR column.

import crypto from 'crypto';
import { env } from '../config/env';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (!cachedKey) {
    cachedKey = Buffer.from(env.ENCRYPTION_KEY, 'base64');
  }
  return cachedKey;
}

/** Encrypts a plaintext string for storage. */
export function encryptField(plaintext: string): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString('base64');
}

/** Reverses encryptField. Throws if the value was tampered with or the key is wrong. */
export function decryptField(stored: string): string {
  const raw = Buffer.from(stored, 'base64');
  const iv = raw.subarray(0, IV_LENGTH);
  const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

/** Convenience wrapper for optional/nullable fields like `address`. */
export function encryptOptionalField(plaintext: string | null | undefined): string | null | undefined {
  if (plaintext === null || plaintext === undefined || plaintext === '') return plaintext;
  return encryptField(plaintext);
}

export function decryptOptionalField(stored: string | null | undefined): string | null | undefined {
  if (stored === null || stored === undefined || stored === '') return stored;
  return decryptField(stored);
}
