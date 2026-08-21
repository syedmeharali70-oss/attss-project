import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";

// `process.env.JWT_SECRET!` would silently coerce a missing value to the
// literal string "undefined" once passed through TextEncoder — a fixed,
// guessable signing key that lets anyone forge a valid session token.
// Fail loudly at module load instead of ever accepting a weak/absent secret.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error(
    "JWT_SECRET environment variable is missing or shorter than 32 characters. " +
      "Set a long, random JWT_SECRET before starting the app."
  );
}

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