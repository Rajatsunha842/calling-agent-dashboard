"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken, isAuthConfigured } from "./session";

export type LoginState = { error?: string } | undefined;

// Slow down password guessing: a few tries per address, then a wait.
const MAX_TRIES = 8;
const WINDOW_MS = 15 * 60 * 1000;
const tries = new Map<string, { count: number; resetAt: number }>();

function sameText(a: string, b: string) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function safeNextPath(value: FormDataEntryValue | null) {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!isAuthConfigured()) {
    return {
      error:
        "The dashboard password is not set up yet. Add DASHBOARD_PASSWORD and SESSION_SECRET to the .env file (see the README), then restart.",
    };
  }

  const headerList = await headers();
  const address = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const record = tries.get(address);
  if (record && record.resetAt > now && record.count >= MAX_TRIES) {
    const minutes = Math.ceil((record.resetAt - now) / 60000);
    return { error: `Too many wrong tries. Please wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.` };
  }

  const password = formData.get("password");
  if (typeof password !== "string" || !sameText(password, process.env.DASHBOARD_PASSWORD!)) {
    const current = record && record.resetAt > now ? record : { count: 0, resetAt: now + WINDOW_MS };
    current.count += 1;
    tries.set(address, current);
    return { error: "That password is not correct." };
  }
  tries.delete(address);

  const secure = headerList.get("x-forwarded-proto") === "https";
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  redirect(safeNextPath(formData.get("next")));
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
