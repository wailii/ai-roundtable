import type { Request } from "express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";

const DEV_USER_BASE = {
  id: 1,
  openId: "dev-local-user",
  email: "dev@localhost",
  name: "Local Preview",
  loginMethod: "dev",
  role: "admin" as const,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

export function isDevAuthBypassed() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.DEV_AUTH_BYPASS !== "false"
  );
}

export function getDevUser(): User {
  const now = new Date();
  return {
    ...DEV_USER_BASE,
    updatedAt: now,
    lastSignedIn: now,
  };
}

export async function authenticateRequestOrDev(
  req: Request
): Promise<User | null> {
  try {
    return await sdk.authenticateRequest(req);
  } catch {
    return isDevAuthBypassed() ? getDevUser() : null;
  }
}
