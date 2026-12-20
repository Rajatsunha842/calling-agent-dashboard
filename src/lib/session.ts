import { SignJWT, jwtVerify } from "jose";

/**
 * Login session: a signed token kept in an httpOnly cookie. The browser cannot
 * read or change it, and it holds no personal data.
 */
export const SESSION_COOKIE = "dashboard_session";
export const SESSION_DAYS = 7;

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return new TextEncoder().encode(secret);
}

export function isAuthConfigured() {
  return Boolean(secretKey() && process.env.DASHBOARD_PASSWORD);
}

export async function createSessionToken() {
  const key = secretKey();
  if (!key) throw new Error("SESSION_SECRET is not set");
  return new SignJWT({ role: "team" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key);
}

export async function isValidSessionToken(token: string | undefined) {
  const key = secretKey();
  if (!key || !token) return false;
  try {
    await jwtVerify(token, key, { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}
