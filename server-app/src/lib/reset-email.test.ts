import { describe, expect, it } from "vitest";
import { buildResetEmail } from "./reset-email";

const URL_ = "https://app.example/reset-password?token=" + "A".repeat(43);

describe("buildResetEmail", () => {
  it("has a subject", () => {
    expect(buildResetEmail({ name: "Alex", url: URL_ }).subject).toMatch(/password/i);
  });

  it("greets the user by name and carries the plain link, in text and html", () => {
    const { text, html } = buildResetEmail({ name: "Alex", url: URL_ });
    expect(text).toContain("Alex");
    expect(text).toContain(URL_);
    expect(html).toContain("Alex");
    expect(html).toContain(`href="${URL_}"`);
    expect(html.split(URL_).length - 1).toBeGreaterThanOrEqual(2); // button href and the visible link
  });

  it("has a Reset password button in the html", () => {
    expect(buildResetEmail({ name: "Alex", url: URL_ }).html).toContain("Reset password");
  });

  it("says the link expires in 1 hour and what to do if unasked", () => {
    const { text, html } = buildResetEmail({ name: "Alex", url: URL_ });
    for (const body of [text, html]) {
      expect(body).toContain("The link expires in 1 hour");
      expect(body).toContain("If you didn't ask for this, ignore this email");
    }
  });

  it("escapes the name in the html but not in the text", () => {
    const name = `<script>alert("x")</script> & Co`;
    const { text, html } = buildResetEmail({ name, url: URL_ });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp;");
    expect(text).toContain(name);
  });
});
