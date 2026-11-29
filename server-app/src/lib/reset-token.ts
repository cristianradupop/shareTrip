import { createHash, randomBytes } from "node:crypto";

export const RESET_TOKEN_TTL_MS = 3_600_000;

/** 32 random bytes as base64url (43 chars). Only its hash is stored. */
export function newResetToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function resetIdentifier(hash: string): string {
  return `password-reset:${hash}`;
}

/** The base is the origin of BETTER_AUTH_URL, never the request Host. */
export function resetLink(token: string): string {
  const base = new URL(process.env.BETTER_AUTH_URL ?? "").origin;
  return `${base}/reset-password?token=${token}`;
}
