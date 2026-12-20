import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, isValidSessionToken } from "./session";

export async function isLoggedIn() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return isValidSessionToken(token);
}

/** Call at the top of anything that shows or changes private data. */
export async function requireLogin() {
  if (!(await isLoggedIn())) redirect("/login");
}
