import { beforeAll, describe, expect, it, vi } from "vitest";
import { birthDateBounds } from "@/lib/validators";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());

const BASE = "https://proj.supabase.co";
const BUCKET = "profile-photos";
type Before = (u: { image?: string | null; [k: string]: unknown }) => Promise<unknown>;
let before: Before;

beforeAll(async () => {
  vi.stubEnv("SUPABASE_URL", BASE);
  vi.stubEnv("SUPABASE_PHOTOS_BUCKET", BUCKET);
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret-123");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3001");
  const { auth } = await import("../../lib/auth");
  before = (auth.options as unknown as { databaseHooks: { user: { create: { before: Before } } } }).databaseHooks.user.create.before;
});

const GOOD = `${BASE}/storage/v1/object/public/${BUCKET}/a.jpg`;

describe("user.create.before photo hook", () => {
  it("accepts a URL inside the configured public bucket", async () => {
    await expect(before({ image: GOOD, gender: "female", birthDate: "1995-04-12" })).resolves.toBeTruthy();
  });

  it.each([
    ["another bucket", `${BASE}/storage/v1/object/public/other-bucket/a.jpg`],
    ["a non-public storage path", `${BASE}/storage/v1/object/sign/${BUCKET}/a.jpg`],
    ["a different host", `https://evil.test/storage/v1/object/public/${BUCKET}/a.jpg`],
    ["no image", ""],
  ])("rejects %s", async (_n, image) => {
    await expect(before({ image, gender: "male", birthDate: "1995-04-12" })).rejects.toThrow();
  });
});

describe("user.create.before gender rule", () => {
  it.each(["male", "female", "unspecified"])("accepts gender %s with a valid photo", async (gender) => {
    await expect(before({ image: GOOD, gender, birthDate: "1995-04-12" })).resolves.toBeTruthy();
  });

  it.each([
    ["a missing gender", undefined],
    ["an empty gender", ""],
    ["a null gender", null],
    ["'mixed' (trip-only value)", "mixed"],
    ["garbage", "robot"],
    ["a wrong-case value", "Male"],
  ])("rejects %s", async (_n, gender) => {
    await expect(before({ image: GOOD, gender, birthDate: "1995-04-12" })).rejects.toThrow(/gender/i);
  });
});

describe("user.create.before 18+ rule", () => {
  // Boundaries come from birthDateBounds (leap-day safe): 18 = youngest allowed, 17 = one day too young,
  // 120 = oldest allowed, 121 = one day too old; dayOffset shifts further.
  const ymd = (yearsAgo: number, dayOffset = 0) => {
    const { min, max } = birthDateBounds();
    const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
    return yearsAgo <= 18 ? shift(max, dayOffset + (yearsAgo < 18 ? 1 : 0)) : shift(min, dayOffset - (yearsAgo > 120 ? 1 : 0));
  };

  it("resolves for an adult and for an 18th birthday today", async () => {
    await expect(before({ image: GOOD, gender: "male", birthDate: "1995-04-12" })).resolves.toBeTruthy();
    await expect(before({ image: GOOD, gender: "male", birthDate: ymd(18) })).resolves.toBeTruthy();
  });

  it("rejects under 18 with the age message", async () => {
    await expect(before({ image: GOOD, gender: "male", birthDate: ymd(18, 1) })).rejects.toThrow(/at least 18/);
  });

  it("rejects over 120 years", async () => {
    await expect(before({ image: GOOD, gender: "male", birthDate: ymd(121) })).rejects.toThrow(/not valid/);
  });

  it.each([["missing", undefined], ["null", null], ["a number", 5]])("rejects %s birthDate", async (_n, birthDate) => {
    await expect(before({ image: GOOD, gender: "male", birthDate })).rejects.toThrow();
  });
});

describe("user.update.before gender rule", () => {
  type Update = (u: Record<string, unknown>) => Promise<unknown>;
  const updateBefore = () =>
    (auth_.options as unknown as { databaseHooks: { user: { update: { before: Update } } } }).databaseHooks.user.update.before;
  let auth_: { options: unknown };
  beforeAll(async () => {
    auth_ = (await import("../../lib/auth")).auth as unknown as { options: unknown };
  });

  it("passes when the gender key is absent", async () => {
    await expect(updateBefore()({ firstName: "Ana" })).resolves.toBeTruthy();
  });

  it.each(["male", "female", "unspecified"])("passes a valid gender %s", async (gender) => {
    await expect(updateBefore()({ gender })).resolves.toBeTruthy();
  });

  it.each(["mixed", "robot", ""])("rejects an invalid gender %j when the key is present", async (gender) => {
    await expect(updateBefore()({ gender })).rejects.toThrow();
  });
});
