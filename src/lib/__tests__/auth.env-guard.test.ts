import { describe, it, expect, afterEach, vi } from 'vitest';

// Regression coverage for the fix to the `process.env.JWT_SECRET!`
// non-null-assertion bug: a missing JWT_SECRET used to be silently coerced
// to the literal string "undefined" by TextEncoder, becoming a fixed,
// guessable signing key. src/lib/auth.ts now throws at module load instead.
//
// Each test resets Vitest's module registry and re-imports '@/lib/auth'
// fresh, because the missing/short-secret check runs once at module
// evaluation time — a module that already loaded successfully won't
// re-run the guard just because process.env changes afterward.

describe('JWT_SECRET startup guard', () => {
  const ORIGINAL_SECRET = process.env.JWT_SECRET;

  afterEach(() => {
    if (ORIGINAL_SECRET === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = ORIGINAL_SECRET;
    }
    vi.resetModules();
  });

  it('throws at import time when JWT_SECRET is missing', async () => {
    vi.resetModules();
    delete process.env.JWT_SECRET;

    await expect(import('@/lib/auth')).rejects.toThrow(/JWT_SECRET/);
  });

  it('throws at import time when JWT_SECRET is shorter than 32 characters', async () => {
    vi.resetModules();
    process.env.JWT_SECRET = 'short-secret';

    await expect(import('@/lib/auth')).rejects.toThrow(/32 characters/);
  });

  it('does NOT throw when JWT_SECRET is exactly 32 characters', async () => {
    vi.resetModules();
    process.env.JWT_SECRET = 'x'.repeat(32);

    const mod = await import('@/lib/auth');
    expect(mod.generateToken).toBeTypeOf('function');
  });

  it('does NOT throw when JWT_SECRET is well over 32 characters', async () => {
    vi.resetModules();
    process.env.JWT_SECRET = 'x'.repeat(64);

    const mod = await import('@/lib/auth');
    expect(mod.generateToken).toBeTypeOf('function');
  });
});
