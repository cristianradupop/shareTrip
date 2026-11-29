import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// nodemailer is mocked: no transport is ever created for real, nothing touches the network.
const mail = vi.hoisted(() => ({
  sendMail: vi.fn(async () => ({ messageId: "x" })),
  createTransport: vi.fn(),
}));
vi.mock("nodemailer", () => {
  mail.createTransport.mockImplementation(() => ({ sendMail: mail.sendMail }));
  return { default: { createTransport: mail.createTransport }, createTransport: mail.createTransport };
});
vi.mock("server-only", () => ({}));

const { mailConfigured, sendMail } = await import("./mailer");

beforeEach(() => {
  mail.sendMail.mockClear();
  mail.createTransport.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("mailConfigured", () => {
  it("is false without SMTP_USER and SMTP_PASS, and creates no transport", () => {
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_PASS", "");
    expect(mailConfigured()).toBe(false);
    expect(mail.createTransport).not.toHaveBeenCalled();
  });

  it("is false with only one of the two", () => {
    vi.stubEnv("SMTP_USER", "me@gmail.test");
    vi.stubEnv("SMTP_PASS", "");
    expect(mailConfigured()).toBe(false);
  });

  it("is true with both", () => {
    vi.stubEnv("SMTP_USER", "me@gmail.test");
    vi.stubEnv("SMTP_PASS", "abcd efgh ijkl mnop");
    expect(mailConfigured()).toBe(true);
  });
});

describe("sendMail", () => {
  it("sends through Gmail SMTP on 465 with the app password stripped of spaces and the TripTogether sender", async () => {
    vi.stubEnv("SMTP_USER", "me@gmail.test");
    vi.stubEnv("SMTP_PASS", "abcd efgh ijkl mnop");
    await sendMail({ to: "to@x.test", subject: "S", text: "T", html: "<p>H</p>" });
    expect(mail.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: "me@gmail.test", pass: "abcdefghijklmnop" },
      }),
    );
    expect(mail.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"TripTogether" <me@gmail.test>',
        to: "to@x.test",
        subject: "S",
        text: "T",
        html: "<p>H</p>",
      }),
    );
  });
});
