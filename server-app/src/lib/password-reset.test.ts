import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mail = vi.hoisted(() => ({
  mailConfigured: vi.fn(() => true),
  sendMail: vi.fn(async (_m: { to: string; subject: string; text: string; html: string }) => undefined),
}));
const data = vi.hoisted(() => ({
  findUserByEmail: vi.fn(async (_e: string): Promise<{ id: string; name: string; email: string } | null> => null),
  storeResetToken: vi.fn(async (_userId: string, _hash: string, _expiresAt: Date) => undefined),
  pruneExpiredResetTokens: vi.fn(async (_now: unknown) => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() }, createTransport: vi.fn() }));
vi.mock("@/lib/mailer", () => mail);
vi.mock("@/data/password-reset", () => data);

const { deliverResetLink } = await import("./password-reset");

const EMAIL = "jamie@example.test";
const USER = { id: "u-1", name: "Jamie Traveler", email: EMAIL };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const spies = () => ({
  log: vi.spyOn(console, "log").mockImplementation(() => undefined),
  info: vi.spyOn(console, "info").mockImplementation(() => undefined),
  warn: vi.spyOn(console, "warn").mockImplementation(() => undefined),
  error: vi.spyOn(console, "error").mockImplementation(() => undefined),
});
const logged = (s: ReturnType<typeof spies>) => Object.values(s).flatMap((spy) => spy.mock.calls);

beforeEach(() => {
  mail.mailConfigured.mockReset();
  mail.mailConfigured.mockReturnValue(true);
  mail.sendMail.mockReset();
  mail.sendMail.mockResolvedValue(undefined);
  for (const fn of Object.values(data)) fn.mockReset();
  data.findUserByEmail.mockResolvedValue(null);
  data.storeResetToken.mockResolvedValue(undefined);
  data.pruneExpiredResetTokens.mockResolvedValue(undefined);
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example/some/path");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("deliverResetLink", () => {
  it("without mail settings it logs exactly one line, with no address or token, and sends and stores nothing", async () => {
    mail.mailConfigured.mockReturnValue(false);
    data.findUserByEmail.mockResolvedValue(USER);
    const s = spies();
    await deliverResetLink(EMAIL);
    expect(logged(s)).toHaveLength(1);
    expect(JSON.stringify(logged(s))).not.toContain("jamie");
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(data.storeResetToken).not.toHaveBeenCalled();
  });

  it("without BETTER_AUTH_URL it counts as not configured", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "");
    data.findUserByEmail.mockResolvedValue(USER);
    spies();
    await deliverResetLink(EMAIL);
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(data.storeResetToken).not.toHaveBeenCalled();
  });

  it("for an unknown address it sends nothing and stores nothing", async () => {
    await deliverResetLink("nobody@example.test");
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(data.storeResetToken).not.toHaveBeenCalled();
  });

  it("for a known address it mails the link and stores only the SHA-256 of the token in that link, valid for 1 hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T10:00:00Z"));
    try {
      data.findUserByEmail.mockResolvedValue(USER);
      await deliverResetLink(EMAIL);

      expect(mail.sendMail).toHaveBeenCalledTimes(1);
      const sent = mail.sendMail.mock.calls[0][0];
      expect(sent.to).toBe(EMAIL);
      expect(sent.text).toContain("Jamie Traveler");
      const m = sent.text.match(/https:\/\/app\.example\/reset-password\?token=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/);
      expect(m).not.toBeNull();
      const token = m![1];
      expect(sent.html).toContain(token);

      expect(data.storeResetToken).toHaveBeenCalledTimes(1);
      const [userId, hash, expiresAt] = data.storeResetToken.mock.calls[0];
      expect(userId).toBe("u-1");
      expect(hash).toBe(sha(token));
      expect(hash).not.toBe(token);
      expect(expiresAt).toEqual(new Date("2026-03-01T11:00:00Z"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("looks the user up by the lowercased address", async () => {
    await deliverResetLink(EMAIL);
    expect(data.findUserByEmail).toHaveBeenCalledWith(EMAIL);
  });

  it("looks up a mixed-case address in lowercase", async () => {
    await deliverResetLink("Alex@Example.COM");
    expect(data.findUserByEmail).toHaveBeenCalledWith("alex@example.com");
  });

  it("when sending fails it does not throw and logs nothing secret", async () => {
    data.findUserByEmail.mockResolvedValue(USER);
    mail.sendMail.mockRejectedValue(new Error(`smtp refused ${EMAIL}`));
    const s = spies();
    await expect(deliverResetLink(EMAIL)).resolves.toBeUndefined();
    const out = JSON.stringify(logged(s));
    expect(out).not.toContain("jamie");
    expect(out).not.toMatch(/[A-Za-z0-9_-]{43}/);
  });
});
