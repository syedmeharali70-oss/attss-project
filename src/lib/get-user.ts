import { prisma } from './prisma';

export async function getCurrentUser(request: Request) {
  const userId = request.headers.get('x-user-id');

  if (!userId) return null;

  const parsedId = parseInt(userId, 10);
  if (Number.isNaN(parsedId)) return null;

  const user = await prisma.user.findUnique({
    where: { userId: parsedId },
    select: {
      userId: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  });

  return user;
}

/**
 * Resolves the caller's own facultyId from the authenticated request's
 * x-user-id header. Used to scope FACULTY-role requests to their own
 * records on resources (e.g. faculty-availability) where the caller must
 * not be able to read or write another faculty member's data by simply
 * passing a different facultyId.
 *
 * Returns null if the header is missing/invalid or no Faculty record is
 * linked to that user (e.g. the caller is an ADMIN with no Faculty row).
 */
export async function getOwnFacultyId(request: Request): Promise<number | null> {
  const userIdHeader = request.headers.get('x-user-id');
  if (!userIdHeader) return null;

  const userId = parseInt(userIdHeader, 10);
  if (Number.isNaN(userId)) return null;

  const faculty = await prisma.faculty.findUnique({
    where: { userId },
    select: { facultyId: true },
  });

  return faculty?.facultyId ?? null;
}