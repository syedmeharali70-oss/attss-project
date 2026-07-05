import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";

const JWT_SECRET = process.env.JWT_SECRET!;

const secret = new TextEncoder().encode(JWT_SECRET);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hashedPassword: string
): Promise<boolean> {
  return bcrypt.compare(password, hashedPassword);
}

export async function generateToken(
  userId: number,
  role: string
): Promise<string> {
  return await new SignJWT({
    userId,
    role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(secret);
}

export async function verifyToken(
  token: string
): Promise<{ userId: number; role: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secret);

    return {
      userId: Number(payload.userId),
      role: String(payload.role),
    };
  } catch {
    return null;
  }
}

// ------------------------------

export function createErrorResponse(
  message: string,
  status: number = 400
) {
  return {
    success: false,
    message,
    status,
  };
}

export function createSuccessResponse(
  data: any,
  message = "Success"
) {
  return {
    success: true,
    message,
    data,
  };
}