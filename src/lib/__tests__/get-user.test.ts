import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    faculty: { findUnique: vi.fn() },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));

import { getOwnFacultyId } from '@/lib/get-user';

function requestWithHeaders(headers: Record<string, string>): Request {
  return new Request('http://localhost/api/faculty-availability', { headers });
}

describe('getOwnFacultyId', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('resolves the facultyId linked to the authenticated user', async () => {
    mockPrisma.faculty.findUnique.mockResolvedValue({ facultyId: 17 });

    const result = await getOwnFacultyId(requestWithHeaders({ 'x-user-id': '101' }));

    expect(result).toBe(17);
    expect(mockPrisma.faculty.findUnique).toHaveBeenCalledWith({
      where: { userId: 101 },
      select: { facultyId: true },
    });
  });

  it('returns null when the x-user-id header is missing', async () => {
    const result = await getOwnFacultyId(requestWithHeaders({}));

    expect(result).toBeNull();
    expect(mockPrisma.faculty.findUnique).not.toHaveBeenCalled();
  });

  it('returns null when x-user-id is not a valid number', async () => {
    const result = await getOwnFacultyId(requestWithHeaders({ 'x-user-id': 'not-a-number' }));

    expect(result).toBeNull();
    expect(mockPrisma.faculty.findUnique).not.toHaveBeenCalled();
  });

  it('returns null when the user has no linked Faculty record (e.g. an ADMIN account)', async () => {
    mockPrisma.faculty.findUnique.mockResolvedValue(null);

    const result = await getOwnFacultyId(requestWithHeaders({ 'x-user-id': '999' }));

    expect(result).toBeNull();
  });
});
