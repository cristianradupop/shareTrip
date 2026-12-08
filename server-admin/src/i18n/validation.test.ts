import { describe, expect, it } from "vitest";
import {
  BIRTH_DATE_TOO_OLD,
  UNDER_AGE,
  ID_CHECK_MESSAGES,
  CONFIRM_PASSWORD_REQUIRED,
  PASSWORDS_DIFFER,
  PASSWORD_RESET_DONE,
  RESET_LINK_INVALID,
  RESET_REQUEST_SENT,
  changePasswordSchema,
  contactSchema,
  forgotPasswordSchema,
  loginSchema,
  profileSchema,
  resetPasswordFormSchema,
  signUpFormSchema,
} from "server-app/shared";
import en from "./messages/en.json";
import { VALIDATION_KEYS, validationKey } from "./validation";

function lookup(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

const messagesOf = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues.map((i) => i.message) ?? [];

const validSignUp = {
  username: "alex.popescu",
  password: "Demo-Pass-123!",
  confirmPassword: "Demo-Pass-123!",
  firstName: "Alex",
  lastName: "Popescu",
  email: "alex@demo.test",
  phone: "+40721000111",
  address: "Str. Exemplu 1, Cluj",
  birthDate: "1995-04-12",
  gender: "male",
};

const yearsAgo = (n: number) => `${new Date().getUTCFullYear() - n}-01-01`;

// A syntactically valid address of 311 characters (64-char local part, distinct 60-char labels), so only max(254) fails.
const longEmail = `${"a".repeat(64)}@${["b", "c", "d", "e"].map((c) => c.repeat(60)).join(".")}.ro`;

// Every way an auth form can currently fail validation.
const badInputs: [string, string[]][] = [
  ["login empty", messagesOf(loginSchema.safeParse({ identifier: "", password: "" }))],
  ["login missing", messagesOf(loginSchema.safeParse({}))],
  ["forgot empty", messagesOf(forgotPasswordSchema.safeParse({ email: "" }))],
  ["forgot not an email", messagesOf(forgotPasswordSchema.safeParse({ email: "not-an-email" }))],
  ["forgot missing", messagesOf(forgotPasswordSchema.safeParse({}))],
  ["reset empty", messagesOf(resetPasswordFormSchema.safeParse({ newPassword: "", confirmPassword: "" }))],
  ["reset missing", messagesOf(resetPasswordFormSchema.safeParse({}))],
  ...(["Aa1", "lowercase-only-1", "UPPERCASE-ONLY-1", "No-Digits-Here-Ever"] as const).map(
    (p): [string, string[]] => [`reset weak ${p}`, messagesOf(resetPasswordFormSchema.safeParse({ newPassword: p, confirmPassword: p }))],
  ),
  ["reset mismatch", messagesOf(resetPasswordFormSchema.safeParse({ newPassword: "New-Pass-456", confirmPassword: "Other-Pass-789" }))],
  ["signup empty", messagesOf(signUpFormSchema.safeParse({}))],
  ["signup blanks", messagesOf(signUpFormSchema.safeParse(Object.fromEntries(Object.keys(validSignUp).map((k) => [k, ""]))))],
  ["signup mismatch", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, confirmPassword: "Different-Pass-1" }))],
  ["signup weak password", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, password: "abc", confirmPassword: "abc" }))],
  ["signup bad email", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, email: "nope" }))],
  ["signup bad phone", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, phone: "40712345678" }))],
  ["signup bad username", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, username: "a" }))],
  ["signup bad gender", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, gender: "x" }))],
  ["signup bad birth date", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, birthDate: "not-a-date" }))],
  ["signup under age", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, birthDate: "2999-01-01" }))],
  ["signup under 18", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, birthDate: yearsAgo(17) }))],
  ["signup over 120", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, birthDate: yearsAgo(121) }))],
  ["signup too long email", messagesOf(signUpFormSchema.safeParse({ ...validSignUp, email: longEmail }))],
  ["forgot too long email", messagesOf(forgotPasswordSchema.safeParse({ email: longEmail }))],
  ["contact empty", messagesOf(contactSchema.safeParse({}))],
  ["contact blanks", messagesOf(contactSchema.safeParse({ name: "", email: "", topic: "", message: "" }))],
  ["contact too long", messagesOf(contactSchema.safeParse({ name: "n".repeat(81), email: longEmail, topic: "general", message: "m".repeat(2001) }))],
  ["contact short message", messagesOf(contactSchema.safeParse({ name: "Alex", email: "a@b.ro", topic: "general", message: "short" }))],
  ["profile bio too long", messagesOf(profileSchema.safeParse({ bio: "a".repeat(501) }))],
  ["profile unknown travel style", messagesOf(profileSchema.safeParse({ travelStyles: ["pirate"] }))],
  ["change password empty", messagesOf(changePasswordSchema.safeParse({ currentPassword: "", newPassword: "", confirmPassword: "" }))],
  [
    "change password same",
    messagesOf(changePasswordSchema.safeParse({ currentPassword: "Same-Pass-123", newPassword: "Same-Pass-123", confirmPassword: "Same-Pass-123" })),
  ],
];

describe("VALIDATION_KEYS", () => {
  it.each(badInputs)("every message from %s maps to an existing en key", (_label, messages) => {
    expect(messages.length).toBeGreaterThan(0);
    for (const m of messages) {
      const key = VALIDATION_KEYS[m];
      expect(key, `no key for "${m}"`).toBeDefined();
      expect(typeof lookup(en, key), `${key} missing in en.json`).toBe("string");
    }
  });

  it.each([
    ["PASSWORDS_DIFFER", PASSWORDS_DIFFER],
    ["CONFIRM_PASSWORD_REQUIRED", CONFIRM_PASSWORD_REQUIRED],
    ["RESET_LINK_INVALID", RESET_LINK_INVALID],
    ["RESET_REQUEST_SENT", RESET_REQUEST_SENT],
    ["PASSWORD_RESET_DONE", PASSWORD_RESET_DONE],
  ])("%s maps to an existing en key", (_name, message) => {
    const key = VALIDATION_KEYS[message];
    expect(key, `no key for "${message}"`).toBeDefined();
    expect(typeof lookup(en, key)).toBe("string");
  });

  it("maps the two age messages to their own keys", () => {
    expect(VALIDATION_KEYS[UNDER_AGE]).toBe("validation.underAge");
    expect(VALIDATION_KEYS[BIRTH_DATE_TOO_OLD]).toBe("validation.birthDateTooOld");
    expect(typeof lookup(en, "auth.signup.birthDateHint")).toBe("string");
  });

  it("only points at validation.* keys that exist in en.json", () => {
    for (const key of Object.values(VALIDATION_KEYS)) {
      expect(key.startsWith("validation.")).toBe(true);
      expect(typeof lookup(en, key), key).toBe("string");
    }
  });
});

describe("validationKey", () => {
  it("returns the key for a known message", () => {
    expect(validationKey(PASSWORDS_DIFFER)).toBe(VALIDATION_KEYS[PASSWORDS_DIFFER]);
  });

  it("returns undefined for undefined or empty input", () => {
    expect(validationKey(undefined)).toBeUndefined();
    expect(validationKey("")).toBeUndefined();
  });

  it("returns undefined for an unknown message so the caller keeps it unchanged", () => {
    expect(validationKey("Some server message nobody mapped")).toBeUndefined();
  });
});

describe("ID check messages", () => {
  it.each(Object.keys(ID_CHECK_MESSAGES))("auth.idCheck.%s exists in en.json", (code) => {
    expect(typeof lookup(en, `auth.idCheck.${code}`)).toBe("string");
  });
});
