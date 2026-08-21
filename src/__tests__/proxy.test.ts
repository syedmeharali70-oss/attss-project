import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: { findUnique: vi.fn() },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));

import {
  resolveRouteAccess,
  isPublicApiRoute,
  routeAccess,
  publicRoutes,
  isAccountActive,
} from '../proxy';

// Regression coverage for the security-audit fixes to proxy.ts (formerly
// middleware.ts — renamed to get the Node.js runtime, see the file-level
// comment in proxy.ts for why). Three distinct bug classes are covered:
//
//   1. Missing entries — 7 admin-only resources had NO routeAccess entry at
//      all, so any authenticated user (including STUDENT) could hit their
//      full CRUD API.
//   2. Boundary-shadowing — the old matcher used a plain
//      pathname.startsWith(route) with no path-segment boundary, so e.g.
//      '/api/timetable-entries' (should be ADMIN-only) was silently
//      matched by the earlier, broader '/api/timetable' entry
//      (ADMIN+FACULTY+STUDENT) before its own entry was ever reached.
//   3. isActive deactivation gap — a deactivated account's still-valid JWT
//      kept authenticating successfully because nothing re-checked
//      User.isActive after login. isAccountActive() closes that gap.
//
// These tests exist specifically to catch any of the three regressing
// again — someone deleting an entry, reintroducing an unbounded
// startsWith() match, or removing the isActive re-check.

describe('resolveRouteAccess — previously-missing entries (bug class 1)', () => {
  const previouslyMissing: Array<[string, string[]]> = [
    ['/api/academic-terms', ['ADMIN']],
    ['/api/course-prerequisites', ['ADMIN']],
    ['/api/course-session-rules', ['ADMIN']],
    ['/api/curriculum-courses', ['ADMIN']],
    ['/api/section-course-assignments', ['ADMIN']],
    ['/api/soft-constraint-configs', ['ADMIN']],
    ['/api/faculty-course-expertise', ['ADMIN']],
  ];

  it.each(previouslyMissing)('%s resolves to %j, not "any authenticated user"', (path, expected) => {
    expect(resolveRouteAccess(path)).toEqual(expected);
  });

  it.each(previouslyMissing)('%s is still restricted on a nested sub-path', (path) => {
    expect(resolveRouteAccess(`${path}/123`)).toEqual(['ADMIN']);
  });
});

describe('resolveRouteAccess — boundary-shadowing fix (bug class 2)', () => {
  it('does not let /api/timetable-entries inherit the broader /api/timetable role list', () => {
    expect(resolveRouteAccess('/api/timetable-entries')).toEqual(['ADMIN']);
    expect(resolveRouteAccess('/api/timetable-entries')).not.toEqual(
      expect.arrayContaining(['FACULTY']),
    );
  });

  it('does not let /api/timetable-entries/swap inherit the broader role list either', () => {
    expect(resolveRouteAccess('/api/timetable-entries/swap')).toEqual(['ADMIN']);
  });

  it('does not let /api/timetable-staging inherit the broader /api/timetable role list', () => {
    expect(resolveRouteAccess('/api/timetable-staging')).toEqual(['ADMIN']);
  });

  it('does not let /api/timetable-versions inherit the broader /api/timetable role list', () => {
    expect(resolveRouteAccess('/api/timetable-versions')).toEqual(['ADMIN']);
  });

  it('does not let /api/timetable-versions/:id/rollback inherit the broader role list', () => {
    expect(resolveRouteAccess('/api/timetable-versions/7/rollback')).toEqual(['ADMIN']);
  });

  it('does not let /api/faculty-course-expertise inherit the /api/faculty (ADMIN+FACULTY) list', () => {
    expect(resolveRouteAccess('/api/faculty-course-expertise')).toEqual(['ADMIN']);
  });

  it('still lets the genuinely shared /api/timetable resource resolve to all three roles', () => {
    expect(resolveRouteAccess('/api/timetable')).toEqual(
      expect.arrayContaining(['ADMIN', 'FACULTY', 'STUDENT']),
    );
  });

  it('still lets /api/faculty (the actual intended resource) resolve to ADMIN+FACULTY', () => {
    expect(resolveRouteAccess('/api/faculty')).toEqual(['ADMIN', 'FACULTY']);
    expect(resolveRouteAccess('/api/faculty/me')).toEqual(['ADMIN', 'FACULTY']);
  });
});

describe('resolveRouteAccess — unmatched paths', () => {
  it('returns undefined for a path with no routeAccess entry', () => {
    expect(resolveRouteAccess('/api/some-future-resource')).toBeUndefined();
  });
});

describe('the routeAccess map itself', () => {
  it('has no accidental duplicate-looking keys with different casing/trailing slash', () => {
    const keys = Object.keys(routeAccess);
    const normalized = keys.map((k) => k.toLowerCase().replace(/\/+$/, ''));
    expect(new Set(normalized).size).toBe(keys.length);
  });

  it('every entry lists at least one role', () => {
    for (const [route, roles] of Object.entries(routeAccess)) {
      expect(roles.length, `${route} has an empty role list`).toBeGreaterThan(0);
    }
  });
});

describe('isPublicApiRoute — dead/leaked-entry fixes', () => {
  it('no longer exposes /api/test-db without authentication', () => {
    expect(isPublicApiRoute('/api/test-db')).toBe(false);
  });

  it('no longer lists the dead /api/seed entry', () => {
    expect(publicRoutes).not.toContain('/api/seed');
    expect(isPublicApiRoute('/api/seed')).toBe(false);
  });

  it('still allows the real public auth routes through', () => {
    expect(isPublicApiRoute('/api/auth/login')).toBe(true);
    expect(isPublicApiRoute('/api/auth/logout')).toBe(true);
    expect(isPublicApiRoute('/api/auth/register')).toBe(true);
  });
});

describe('isAccountActive — deactivation gap fix (bug class 3)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns true for an active user', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ isActive: true });
    await expect(isAccountActive(1)).resolves.toBe(true);
  });

  it('returns false for a deactivated user — the exact bug this closes', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ isActive: false });
    await expect(isAccountActive(1)).resolves.toBe(false);
  });

  it('returns false for a user that no longer exists (deleted account)', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    await expect(isAccountActive(999)).resolves.toBe(false);
  });

  it('looks up by the exact userId passed in, selecting only isActive', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ isActive: true });
    await isAccountActive(42);
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where:  { userId: 42 },
      select: { isActive: true },
    });
  });
});
