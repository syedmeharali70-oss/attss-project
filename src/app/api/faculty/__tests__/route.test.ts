import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Regression coverage for the privilege-escalation bug found during the
// pilot-readiness audit: POST/PUT/DELETE on this route had ZERO role check
// beyond middleware's shared ADMIN+FACULTY gate (needed because GET is
// legitimately shared for the directory listing) — meaning any authenticated
// FACULTY account could create, edit, or delete other faculty members'
// records, including toggling isActive. This route previously had no test
// coverage at all, which is exactly how the bug went unnoticed.

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user:       { findUnique: vi.fn() },
    faculty:    { findUnique: vi.fn(), findFirst: vi.fn() },
    department: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));

import { POST, PUT, DELETE } from '@/app/api/faculty/route';

function makeRequest(
  url: string,
  opts: { role: string; method: string; body?: unknown },
): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'), {
    method: opts.method,
    headers: {
      'x-user-role': opts.role,
      'x-user-id': '1',
      'content-type': 'application/json',
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

const VALID_CREATE_BODY = {
  email: 'new.faculty@smiu.edu.pk',
  password: 'Password123',
  employeeCode: 'EMP-999',
  fullName: 'Test Faculty',
};

describe('/api/faculty write authorization (POST/PUT/DELETE = ADMIN only)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('FACULTY role is rejected before any business logic runs', () => {
    it('POST -> 403, never touches the database', async () => {
      const req = makeRequest('/api/faculty', {
        role: 'FACULTY', method: 'POST', body: VALID_CREATE_BODY,
      });

      const res = await POST(req);
      const body = await res.json();

      expect(res.status).toBe(403);
      expect(body.success).toBe(false);
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('PUT -> 403, never touches the database (a FACULTY user could not toggle isActive)', async () => {
      const req = makeRequest('/api/faculty?id=1', {
        role: 'FACULTY', method: 'PUT', body: { isActive: false },
      });

      const res = await PUT(req);
      const body = await res.json();

      expect(res.status).toBe(403);
      expect(body.success).toBe(false);
      expect(mockPrisma.faculty.findUnique).not.toHaveBeenCalled();
    });

    it('DELETE -> 403, never touches the database', async () => {
      const req = makeRequest('/api/faculty?id=1', { role: 'FACULTY', method: 'DELETE' });

      const res = await DELETE(req);
      const body = await res.json();

      expect(res.status).toBe(403);
      expect(body.success).toBe(false);
      expect(mockPrisma.faculty.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('ADMIN role passes the auth gate and reaches business logic', () => {
    it('POST succeeds', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null); // email not taken
      mockPrisma.faculty.findUnique
        .mockResolvedValueOnce(null) // employeeCode not taken
        .mockResolvedValueOnce({ facultyId: 1, fullName: 'Test Faculty' }); // post-create re-fetch

      const fakeTx = {
        user:                   { create: vi.fn().mockResolvedValue({ userId: 1 }) },
        faculty:                { create: vi.fn().mockResolvedValue({ facultyId: 1 }) },
        facultyWorkloadPolicy:  { create: vi.fn().mockResolvedValue({}) },
        facultyDepartment:      { create: vi.fn() },
      };
      mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof fakeTx) => unknown) => cb(fakeTx));

      const req = makeRequest('/api/faculty', {
        role: 'ADMIN', method: 'POST', body: VALID_CREATE_BODY,
      });
      const res = await POST(req);
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.success).toBe(true);
      expect(fakeTx.user.create).toHaveBeenCalled();
      expect(fakeTx.faculty.create).toHaveBeenCalled();
    });

    it('PUT succeeds', async () => {
      const existing = { facultyId: 1, userId: 10, employeeCode: 'EMP-001', facultyType: 'permanent' };
      mockPrisma.faculty.findUnique
        .mockResolvedValueOnce(existing) // existence check
        .mockResolvedValueOnce({ ...existing, fullName: 'Updated Name' }); // post-update re-fetch

      const fakeTx = {
        faculty: { update: vi.fn().mockResolvedValue({}) },
        user:    { update: vi.fn().mockResolvedValue({}) },
      };
      mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof fakeTx) => unknown) => cb(fakeTx));

      const req = makeRequest('/api/faculty?id=1', {
        role: 'ADMIN', method: 'PUT', body: { fullName: 'Updated Name' },
      });
      const res = await PUT(req);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(fakeTx.faculty.update).toHaveBeenCalled();
    });

    it('DELETE succeeds', async () => {
      const existing = {
        facultyId: 1,
        userId:    10,
        _count: { timetableEntries: 0, sectionCourseAssignments: 0, hodOfDepartments: 0 },
      };
      mockPrisma.faculty.findUnique.mockResolvedValueOnce(existing);

      const fakeTx = {
        facultyAvailability:    { deleteMany: vi.fn() },
        facultyCourseExpertise: { deleteMany: vi.fn() },
        facultyDepartment:      { deleteMany: vi.fn() },
        facultyWorkloadPolicy:  { deleteMany: vi.fn() },
        faculty:                { delete: vi.fn() },
        user:                   { update: vi.fn() },
      };
      mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof fakeTx) => unknown) => cb(fakeTx));

      const req = makeRequest('/api/faculty?id=1', { role: 'ADMIN', method: 'DELETE' });
      const res = await DELETE(req);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(fakeTx.faculty.delete).toHaveBeenCalled();
    });
  });
});
