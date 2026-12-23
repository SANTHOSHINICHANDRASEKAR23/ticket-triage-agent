
import { cookies } from "next/headers";
import { randomUUID } from "crypto";

const COOKIE_NAME = "visitor_id";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getVisitorId(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(COOKIE_NAME)?.value;

  return value && UUID_PATTERN.test(value) ? value : null;
}

export async function getOrCreateVisitorId(): Promise<string> {
  const existing = await getVisitorId();

  if (existing) {
    return existing;
  }

  const id = randomUUID();
  const store = await cookies();

  store.set(COOKIE_NAME, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return id;
}
