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