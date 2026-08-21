import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  verifyToken,
} from '@/lib/auth';

// JWT_SECRET (32+ chars) is supplied globally via vitest.config.ts `test.env`
// so this module loads successfully. The missing/short-secret startup guard
// itself is covered separately in auth.env-guard.test.ts, which needs to
// mutate process.env and re-import the module in isolation.

describe('hashPassword / verifyPassword', () => {
  it('round-trips: a hashed password verifies against the original', async () => {
    const hash = await hashPassword('correct horse battery staple');
    await expect(verifyPassword('correct horse battery staple', hash)).resolves.toBe(true);
  });

  it('rejects an incorrect password against the stored hash', async () => {
    const hash = await hashPassword('correct horse battery staple');
    await expect(verifyPassword('wrong password', hash)).resolves.toBe(false);
  });

  it('never stores the password in plaintext', async () => {
    const hash = await hashPassword('correct horse battery staple');
    expect(hash).not.toBe('correct horse battery staple');
  });
});

describe('generateToken / verifyToken', () => {
  it('round-trips: a generated token verifies back to the same userId and role', async () => {
    const token = await generateToken(42, 'ADMIN');
    const decoded = await verifyToken(token);
    expect(decoded).toEqual({ userId: 42, role: 'ADMIN' });
  });

  it('rejects a garbage string that is not a JWT at all', async () => {
    await expect(verifyToken('not-a-jwt')).resolves.toBeNull();
  });

  it('rejects a tampered token (payload segment altered after signing)', async () => {
    const token = await generateToken(42, 'ADMIN');
    const [header, payload, signature] = token.split('.');

    // Flip one character in the payload segment — the signature no longer
    // matches, so this must fail verification even though the token is
    // still structurally a 3-part JWT.
    const tamperedChar = payload[0] === 'a' ? 'b' : 'a';
    const tamperedPayload = tamperedChar + payload.slice(1);
    const tamperedToken = `${header}.${tamperedPayload}.${signature}`;

    await expect(verifyToken(tamperedToken)).resolves.toBeNull();
  });

  it('rejects a token signed with a different secret', async () => {
    // A well-formed-looking token that simply wasn't signed by this app's
    // JWT_SECRET must still be rejected outright.
    const foreignToken =
      'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjEsInJvbGUiOiJBRE1JTiJ9.' +
      'cGxhY2Vob2xkZXItc2lnbmF0dXJl';
    await expect(verifyToken(foreignToken)).resolves.toBeNull();
  });
});
