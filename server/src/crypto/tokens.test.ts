import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptToken, encryptToken } from './tokens.js';

describe('AES-256-GCM token encryption', () => {
  const keyHex = crypto.randomBytes(32).toString('hex');

  it('roundtrips plaintext tokens accurately', () => {
    const secret = 'ya29.a0AfH6SM-example-oauth-token';
    const encrypted = encryptToken(secret, keyHex);
    expect(encrypted).not.toContain(secret);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptToken(encrypted, keyHex)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptToken('refresh-token-123', keyHex);
    const [iv, tag, data] = encrypted.split(':');
    const tampered = `${iv}:${tag}:${data!.slice(0, -2)}00`;
    expect(() => decryptToken(tampered, keyHex)).toThrow();
  });

  it('rejects invalid key length', () => {
    expect(() => encryptToken('abc', 'short')).toThrow();
  });
});
