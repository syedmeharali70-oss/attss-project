import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Reproduces the exact IDOR scenario from the security audit:
// FACULTY user's own facultyId is 17. A malicious/careless caller (still a
// legitimately authenticated FACULTY session) tries to read or write
// facultyId 25's availability by simply changing the query parameter.
// Before the fix, GET/POST/PUT/DELETE trusted facultyId straight from the
// client with no ownership check.

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    faculty: { findUnique: vi.fn() },
    facultyAvailability: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    timeSlot: { findUnique: vi.fn() },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));

import { GET, DELETE } from '@/app/api/faculty-availability/route';

const OWN_FACULTY_ID = 17;
const FOREIGN_FACULTY_ID = 25;
const FACULTY_USER_ID = 101;

function facultyRequest(
  url: string,
  opts: { role: 'ADMIN' | 'FACULTY'; method?: string },
): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'), {
    method: opts.method ?? 'GET',
    headers: {
      'x-user-role': opts.role,
      'x-user-id': String(FACULTY_USER_ID),
    },
  });
}

describe('faculty-availability IDOR fix', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Every FACULTY-role test resolves to the same caller → own facultyId.
    mockPrisma.faculty.findUnique.mockResolvedValue({ facultyId: OWN_FACULTY_ID });
    mockPrisma.facultyAvailability.findMany.mockResolvedValue([]);
  });

  describe('GET (read path)', () => {
    it('rejects a FACULTY caller requesting a different facultyId (403)', async () => {
      const req = facultyRequest(
        `/api/faculty-availability?facultyId=${FOREIGN_FACULTY_ID}`,
        { role: 'FACULTY' },
      );

      const res = await GET(req);
      const body = await res.json();

      expect(res.status).toBe(403);
      expect(body.success).toBe(false);
      // Must reject before ever querying the target faculty's data.
      expect(mockPrisma.facultyAvailability.findMany).not.toHaveBeenCalled();
    });

    it('allows a FACULTY caller requesting their own facultyId (200)', async () => {
      const req = facultyRequest(
        `/api/faculty-availability?facultyId=${OWN_FACULTY_ID}`,
        { role: 'FACULTY' },
      );

      const res = await GET(req);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(mockPrisma.facultyAvailability.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ facultyId: OWN_FACULTY_ID }) }),
      );
    });

    it('scopes an unfiltered FACULTY request to their own facultyId, not everyone\'s', async () => {
      const req = facultyRequest('/api/faculty-availability', { role: 'FACULTY' });

      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(mockPrisma.facultyAvailability.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ facultyId: OWN_FACULTY_ID }) }),
      );
    });

    it('leaves ADMIN unrestricted — can query any facultyId without an ownership lookup', async () => {
      const req = facultyRequest(
        `/api/faculty-availability?facultyId=${FOREIGN_FACULTY_ID}`,
        { role: 'ADMIN' },
      );

      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(mockPrisma.facultyAvailability.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ facultyId: FOREIGN_FACULTY_ID }) }),
      );
      // ADMIN short-circuits before any ownership resolution.
      expect(mockPrisma.faculty.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('DELETE (write path)', () => {
    it('rejects a FACULTY caller deleting a different facultyId\'s record (403)', async () => {
      const req = facultyRequest(
        `/api/faculty-availability?facultyId=${FOREIGN_FACULTY_ID}&slotId=3`,
        { role: 'FACULTY', method: 'DELETE' },
      );

      const res = await DELETE(req);
      const body = await res.json();

      expect(res.status).toBe(403);
      expect(body.success).toBe(false);
      // Must reject before even checking whether the target record exists.
      expect(mockPrisma.facultyAvailability.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.facultyAvailability.delete).not.toHaveBeenCalled();
    });

    it('allows a FACULTY caller deleting their own record (200)', async () => {
      mockPrisma.facultyAvailability.findUnique.mockResolvedValue({
        facultyId: OWN_FACULTY_ID,
        slotId: 3,
        availabilityType: 'available',
      });
      mockPrisma.facultyAvailability.delete.mockResolvedValue({});

      const req = facultyRequest(
        `/api/faculty-availability?facultyId=${OWN_FACULTY_ID}&slotId=3`,
        { role: 'FACULTY', method: 'DELETE' },
      );

      const res = await DELETE(req);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(mockPrisma.facultyAvailability.delete).toHaveBeenCalledWith({
        where: { facultyId_slotId: { facultyId: OWN_FACULTY_ID, slotId: 3 } },
      });
    });
  });
});
