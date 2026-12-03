import { beforeEach, describe, expect, it, vi } from "vitest";

const mail = vi.hoisted(() => ({
  configured: vi.fn(() => true),
  send: vi.fn(async (_m: { to: string; subject: string; text: string; html: string; replyTo?: string }) => undefined),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/mailer", () => ({ mailConfigured: mail.configured, sendMail: mail.send }));

const { buildContactEmail, notifyContactMessage } = await import("./contact-notify");

const MSG = { name: "Ana <b>Pop</b>", email: "ana@example.com", topic: "trips" as const, message: "Hi!\n<script>x</script>", website: "" };

beforeEach(() => {
  mail.configured.mockReset().mockReturnValue(true);
  mail.send.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("CONTACT_NOTIFY_EMAIL", "team@example.test");
});

describe("buildContactEmail", () => {
  it("puts only the topic label in the subject and escapes user text in the html", () => {
    const e = buildContactEmail(MSG);
    expect(e.subject).toBe("TripTogether contact: Trips & join requests");
    expect(e.text).toContain("Ana <b>Pop</b>");
    expect(e.text).toContain("ana@example.com");
    expect(e.html).toContain("Ana &lt;b&gt;Pop&lt;/b&gt;");
    expect(e.html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(e.html).not.toContain("<script>");
  });
});

describe("notifyContactMessage", () => {
  it("mails CONTACT_NOTIFY_EMAIL with Reply-To set to the sender", async () => {
    await notifyContactMessage(MSG);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send.mock.calls[0][0]).toMatchObject({ to: "team@example.test", replyTo: "ana@example.com" });
  });

  it("sends nothing without CONTACT_NOTIFY_EMAIL or without SMTP", async () => {
    vi.stubEnv("CONTACT_NOTIFY_EMAIL", " ");
    await notifyContactMessage(MSG);
    vi.stubEnv("CONTACT_NOTIFY_EMAIL", "team@example.test");
    mail.configured.mockReturnValue(false);
    await notifyContactMessage(MSG);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("never throws and logs no address or message text when sending fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mail.send.mockRejectedValue(new Error("smtp refused team@example.test for ana@example.com"));
    await expect(notifyContactMessage(MSG)).resolves.toBeUndefined();
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain("example");
    expect(logged).not.toContain("Hi!");
    log.mockRestore();
  });
});
