import { describe, expect, it } from "vitest";
import { ageOn } from "./join-rules";
import {
  BIRTH_DATE_TOO_OLD,
  BIO_MAX,
  BIO_TOO_LONG,
  TRAVEL_STYLES,
  TRAVEL_STYLE_INVALID,
  MAX_AGE,
  MIN_AGE,
  UNDER_AGE,
  birthDateAgeError,
  birthDateBounds,
  keptOrAdultBirthDate,
  profileFormSchema,
  ACCOUNT_GENDERS,
  ACCOUNT_GENDER_OPTIONS,
  PHONE_FORMAT_MESSAGE,
  RETURN_BEFORE_DEPARTURE,
  isAccountGender,
  returnBeforeDeparture,
  adminCreateUserSchema,
  adminUserSchema,
  canEditTrip,
  changePasswordSchema,
  loginSchema,
  PASSWORD_RESET_DONE,
  RESET_LINK_INVALID,
  RESET_REQUEST_SENT,
  forgotPasswordSchema,
  resetPasswordFormSchema,
  resetPasswordSchema,
  resetTokenSchema,
  profileSchema,
  CONFIRM_PASSWORD_REQUIRED,
  signUpFormSchema,
  signUpSchema,
  tripSchema,
  ACCOMMODATION_TYPES,
  ROOM_TYPES,
  ACCOMMODATION_FACILITIES,
  ACCOMMODATION_LINK_INVALID,
  isHttpUrl,
  toAccommodationColumns,
} from "./validators";

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const validSignUp = {
  username: "alex.popescu",
  password: "Demo-Pass-123!",
  firstName: "Alex",
  lastName: "Popescu",
  email: "alex@demo.test",
  phone: "+40721000111",
  address: "Str. Exemplu 1, Cluj",
  birthDate: "1995-04-12",
  gender: "male",
};

const validTrip = {
  destinationCity: "Lisbon",
  destinationCountry: "Portugal",
  departureDate: iso(30),
  returnDate: iso(37),
  maxTravelers: "6",
  gender: "mixed",
  budgetEstimate: "800",
  currency: "EUR",
  transport: "plane",
  theme: "Surf, food and sunsets for a week.",
};

const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`) ?? [];

describe("signUpSchema", () => {
  it("accepts a valid account", () => {
    expect(signUpSchema.safeParse(validSignUp).success).toBe(true);
  });

  it.each([
    ["too short", "Aa1"],
    ["no uppercase", "lowercase-only-1"],
    ["no lowercase", "UPPERCASE-ONLY-1"],
    ["no digit", "No-Digits-Here-Ever"],
  ])("rejects a password that is %s", (_label, password) => {
    const r = signUpSchema.safeParse({ ...validSignUp, password });
    expect(r.success).toBe(false);
    expect(issues(r).some((m) => m.startsWith("password"))).toBe(true);
  });

  it("rejects a username with forbidden characters", () => {
    expect(signUpSchema.safeParse({ ...validSignUp, username: "bad name!" }).success).toBe(false);
  });

  it("rejects a birth date that is today or in the future", () => {
    expect(signUpSchema.safeParse({ ...validSignUp, birthDate: iso(0) }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...validSignUp, birthDate: iso(10) }).success).toBe(false);
  });

  it("trims names and rejects blank ones", () => {
    const ok = signUpSchema.safeParse({ ...validSignUp, firstName: "  Alex  " });
    expect(ok.success && ok.data.firstName).toBe("Alex");
    expect(signUpSchema.safeParse({ ...validSignUp, lastName: "   " }).success).toBe(false);
  });

  it("rejects an invalid email and phone", () => {
    expect(signUpSchema.safeParse({ ...validSignUp, email: "not-an-email" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...validSignUp, phone: "abc" }).success).toBe(false);
  });

  it.each(["male", "female", "unspecified"])("accepts gender %s", (gender) => {
    const r = signUpSchema.safeParse({ ...validSignUp, gender });
    expect(r.success && r.data.gender).toBe(gender);
  });

  it.each([["missing", undefined], ["empty", ""], ["mixed", "mixed"], ["garbage", "robot"], ["wrong case", "Male"]])(
    "rejects a %s gender",
    (_n, gender) => {
      const r = signUpSchema.safeParse({ ...validSignUp, gender });
      expect(r.success).toBe(false);
      expect(issues(r).some((m) => m.startsWith("gender"))).toBe(true);
    },
  );
});

describe("ACCOUNT_GENDERS", () => {
  it("is male, female and unspecified (no 'mixed')", () => {
    expect([...ACCOUNT_GENDERS]).toEqual(["male", "female", "unspecified"]);
  });

  it("has labelled options, 'Prefer not to say' for unspecified", () => {
    expect(ACCOUNT_GENDER_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ["male", "Male"],
      ["female", "Female"],
      ["unspecified", "Prefer not to say"],
    ]);
  });

  it("isAccountGender guards the three values only", () => {
    expect(["male", "female", "unspecified"].every(isAccountGender)).toBe(true);
    for (const g of ["mixed", "", "Male", null, undefined, 1]) expect(isAccountGender(g)).toBe(false);
  });
});

describe("profileSchema", () => {
  it.each(["male", "female", "unspecified"])("accepts { gender: %s }", (gender) => {
    expect(profileSchema.safeParse({ gender }).success).toBe(true);
  });

  it("accepts partial edits to the editable profile fields", () => {
    const result = profileSchema.safeParse({ firstName: " Alex ", address: "Cluj" });
    expect(result.success && result.data).toMatchObject({ firstName: "Alex", address: "Cluj" });
  });

  it("validates phone numbers and non-empty names", () => {
    expect(profileSchema.safeParse({ phone: "not a phone" }).success).toBe(false);
    expect(profileSchema.safeParse({ firstName: " " }).success).toBe(false);
  });

  it("rejects an empty edit and strips read-only account fields", () => {
    expect(profileSchema.safeParse({}).success).toBe(false);
    const result = profileSchema.safeParse({ firstName: "Alex", username: "changed", email: "changed@test.dev" });
    expect(result.success && result.data).toEqual({ firstName: "Alex" });
  });

  it.each([{}, { gender: "mixed" }, { gender: "" }, { gender: 1 }])("rejects %j", (body) => {
    expect(profileSchema.safeParse(body).success).toBe(false);
  });
});

describe("profileSchema bio and travel styles", () => {
  it("accepts a bio alone", () => {
    expect(profileSchema.safeParse({ bio: "x" }).success).toBe(true);
  });

  it("accepts an empty travelStyles list alone (clearing)", () => {
    expect(profileSchema.safeParse({ travelStyles: [] }).success).toBe(true);
  });

  it("exposes the fixed list of ten style keys", () => {
    expect([...TRAVEL_STYLES]).toEqual([
      "adventurer", "explorer", "relaxation", "spontaneous", "planner", "cultural", "foodie", "nature", "nightlife", "budget",
    ]);
    expect(BIO_MAX).toBe(500);
  });

  it("accepts exactly 500 characters and refuses 501 with BIO_TOO_LONG", () => {
    expect(profileSchema.safeParse({ bio: "a".repeat(500) }).success).toBe(true);
    const r = profileSchema.safeParse({ bio: "a".repeat(501) });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(BIO_TOO_LONG);
  });

  it("refuses an unknown style with TRAVEL_STYLE_INVALID", () => {
    const r = profileSchema.safeParse({ travelStyles: ["pirate"] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(TRAVEL_STYLE_INVALID);
  });

  it("accepts every known style", () => {
    expect(profileSchema.safeParse({ travelStyles: [...TRAVEL_STYLES] }).success).toBe(true);
  });
});

describe("adminUserSchema gender", () => {
  const body: Record<string, unknown> = { ...validSignUp, role: "user" };
  delete body.password;
  it("accepts male, female and unspecified", () => {
    expect(adminUserSchema.safeParse({ ...body, gender: "female" }).success).toBe(true);
    expect(adminUserSchema.safeParse({ ...body, gender: "unspecified" }).success).toBe(true);
  });
  it("requires a valid gender", () => {
    const noGender = { ...body };
    delete noGender.gender;
    expect(adminUserSchema.safeParse(noGender).success).toBe(false);
    expect(adminUserSchema.safeParse({ ...body, gender: "mixed" }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("requires identifier and password", () => {
    expect(loginSchema.safeParse({ identifier: "alex", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ identifier: "", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ identifier: "alex", password: "" }).success).toBe(false);
  });
});

describe("tripSchema", () => {
  it("accepts a valid trip and coerces numbers from form strings", () => {
    const r = tripSchema.safeParse(validTrip);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.maxTravelers).toBe(6);
      expect(r.data.budgetEstimate).toBe(800);
    }
  });

  it("accepts an empty return date (one-way / undecided)", () => {
    expect(tripSchema.safeParse({ ...validTrip, returnDate: "" }).success).toBe(true);
  });

  it("rejects a departure in the past", () => {
    expect(tripSchema.safeParse({ ...validTrip, departureDate: iso(-1), returnDate: "" }).success).toBe(false);
  });

  it("rejects a return date before departure, reported on returnDate", () => {
    const r = tripSchema.safeParse({ ...validTrip, returnDate: iso(20) });
    expect(r.success).toBe(false);
    expect(issues(r)).toContain(`returnDate: ${RETURN_BEFORE_DEPARTURE}`);
  });

  it("accepts a return on the departure day", () => {
    expect(tripSchema.safeParse({ ...validTrip, returnDate: validTrip.departureDate }).success).toBe(true);
  });

  it.each(["1", "51", "2.5", "abc"])("rejects maxTravelers = %s", (maxTravelers) => {
    expect(tripSchema.safeParse({ ...validTrip, maxTravelers }).success).toBe(false);
  });

  it("rejects a non-positive budget and unknown enums", () => {
    expect(tripSchema.safeParse({ ...validTrip, budgetEstimate: "0" }).success).toBe(false);
    expect(tripSchema.safeParse({ ...validTrip, currency: "GBP" }).success).toBe(false);
    expect(tripSchema.safeParse({ ...validTrip, gender: "other" }).success).toBe(false);
    expect(tripSchema.safeParse({ ...validTrip, transport: "rocket" }).success).toBe(false);
  });

  it("requires a description of at least 10 characters", () => {
    expect(tripSchema.safeParse({ ...validTrip, theme: "short" }).success).toBe(false);
  });
});

describe("tripSchema accommodation", () => {
  const ok = (extra: object) => tripSchema.safeParse({ ...validTrip, ...extra });

  it("exposes the fixed value lists", () => {
    expect([...ACCOMMODATION_TYPES]).toEqual(["hotel", "apartment", "guesthouse", "hostel", "camping", "own"]);
    expect([...ROOM_TYPES]).toEqual(["single", "double", "shared"]);
    expect([...ACCOMMODATION_FACILITIES]).toEqual([
      "wifi", "breakfast", "parking", "pool", "kitchen", "ac", "private_bathroom", "pets", "washing_machine", "accessible",
    ]);
  });

  it("accepts a trip with no accommodation keys", () => {
    expect(ok({}).success).toBe(true);
  });

  it("accepts every accommodation key as an empty string", () => {
    const r = ok({
      accommodationType: "",
      accommodationStars: "",
      accommodationRoomType: "",
      accommodationLocation: "",
      accommodationLink: "",
    });
    expect(r.success).toBe(true);
  });

  it("accepts a full valid accommodation with stars as a form string", () => {
    const r = ok({
      accommodationType: "hotel",
      accommodationStars: "3",
      accommodationRoomType: "double",
      accommodationFacilities: ["wifi", "pool"],
      accommodationLocation: "Rua Augusta 1, Lisbon",
      accommodationLink: "https://example.com/hotel",
    });
    expect(r.success).toBe(true);
  });

  it.each(["1", "5"])("accepts stars %s", (accommodationStars) => {
    expect(ok({ accommodationStars }).success).toBe(true);
  });

  it.each([
    ["type", { accommodationType: "castle" }],
    ["room type", { accommodationRoomType: "suite" }],
    ["facility", { accommodationFacilities: ["wifi", "jacuzzi"] }],
    ["stars 0", { accommodationStars: "0" }],
    ["stars 6", { accommodationStars: "6" }],
    ["stars 2.5", { accommodationStars: "2.5" }],
  ])("refuses an unknown or out-of-range %s", (_n, extra) => {
    expect(ok(extra).success).toBe(false);
  });

  it.each([
    ["javascript:alert(1)"],
    ["data:text/html,x"],
    ["ftp://x"],
    ["example.com"],
    ["a".repeat(501)],
  ])("refuses the link %j", (accommodationLink) => {
    expect(ok({ accommodationLink }).success).toBe(false);
  });

  it("reports an invalid link with ACCOMMODATION_LINK_INVALID", () => {
    const r = ok({ accommodationLink: "javascript:alert(1)" });
    expect(issues(r)).toContain(`accommodationLink: ${ACCOMMODATION_LINK_INVALID}`);
    expect(ACCOMMODATION_LINK_INVALID).toBe("Link must be an http or https address");
  });

  it("accepts a 500-character https link and refuses a 501-character location boundary", () => {
    const link = `https://example.com/${"a".repeat(500 - "https://example.com/".length)}`;
    expect(link).toHaveLength(500);
    expect(ok({ accommodationLink: link }).success).toBe(true);
    expect(ok({ accommodationLocation: "a".repeat(200) }).success).toBe(true);
    expect(ok({ accommodationLocation: "a".repeat(201) }).success).toBe(false);
  });
});

describe("isHttpUrl", () => {
  it.each(["http://example.com", "https://example.com/a?b=1"])("is true for %s", (u) => {
    expect(isHttpUrl(u)).toBe(true);
  });
  it.each(["javascript:alert(1)", "data:text/html,x", "ftp://x", "example.com", ""])("is false for %j", (u) => {
    expect(isHttpUrl(u)).toBe(false);
  });
});

describe("toAccommodationColumns", () => {
  const parse = (extra: object) => {
    const r = tripSchema.safeParse({ ...validTrip, ...extra });
    if (!r.success) throw new Error(JSON.stringify(r.error.issues));
    return r.data;
  };

  it("turns every empty value into null and no facilities into []", () => {
    expect(
      toAccommodationColumns(
        parse({ accommodationType: "", accommodationStars: "", accommodationRoomType: "", accommodationLocation: "", accommodationLink: "" }),
      ),
    ).toEqual({
      accommodationType: null,
      accommodationStars: null,
      accommodationRoomType: null,
      accommodationFacilities: [],
      accommodationLocation: null,
      accommodationLink: null,
    });
  });

  it("gives nulls and [] when no key was sent", () => {
    expect(toAccommodationColumns(parse({}))).toEqual({
      accommodationType: null,
      accommodationStars: null,
      accommodationRoomType: null,
      accommodationFacilities: [],
      accommodationLocation: null,
      accommodationLink: null,
    });
  });

  it("maps a full accommodation to columns, stars as a number", () => {
    expect(
      toAccommodationColumns(
        parse({
          accommodationType: "hotel",
          accommodationStars: "4",
          accommodationRoomType: "double",
          accommodationFacilities: ["wifi"],
          accommodationLocation: "Rua Augusta 1",
          accommodationLink: "https://example.com/h",
        }),
      ),
    ).toEqual({
      accommodationType: "hotel",
      accommodationStars: 4,
      accommodationRoomType: "double",
      accommodationFacilities: ["wifi"],
      accommodationLocation: "Rua Augusta 1",
      accommodationLink: "https://example.com/h",
    });
  });

  it("dedupes facilities and stores them in canonical order", () => {
    const c = toAccommodationColumns(parse({ accommodationType: "hotel", accommodationFacilities: ["pool", "wifi", "pool", "accessible", "breakfast"] }));
    expect(c.accommodationFacilities).toEqual(["wifi", "breakfast", "pool", "accessible"]);
  });

  it("keeps only the type for 'own'", () => {
    expect(
      toAccommodationColumns(
        parse({
          accommodationType: "own",
          accommodationStars: "5",
          accommodationRoomType: "single",
          accommodationFacilities: ["wifi"],
          accommodationLocation: "Somewhere",
          accommodationLink: "https://example.com",
        }),
      ),
    ).toEqual({
      accommodationType: "own",
      accommodationStars: null,
      accommodationRoomType: null,
      accommodationFacilities: [],
      accommodationLocation: null,
      accommodationLink: null,
    });
  });
});

describe("adminCreateUserSchema", () => {
  const { password, ...rest } = validSignUp;
  it("requires a role and a strong password", () => {
    expect(adminCreateUserSchema.safeParse({ ...rest, password, role: "admin" }).success).toBe(true);
    expect(adminCreateUserSchema.safeParse({ ...rest, password, role: "owner" }).success).toBe(false);
    expect(adminCreateUserSchema.safeParse({ ...rest, password: "weak", role: "user" }).success).toBe(false);
  });
});

describe("canEditTrip", () => {
  it.each(["active", "full"])("is true for a %s trip departing in the future", (status) => {
    expect(canEditTrip({ status, departureDate: iso(10) })).toBe(true);
  });

  it("is true when the departure is today", () => {
    expect(canEditTrip({ status: "active", departureDate: iso(0) })).toBe(true);
  });

  it("is false for a cancelled trip", () => {
    expect(canEditTrip({ status: "cancelled", departureDate: iso(10) })).toBe(false);
  });

  it("is false when the departure has passed", () => {
    expect(canEditTrip({ status: "active", departureDate: iso(-1) })).toBe(false);
  });
});

describe("profileSchema birthDate", () => {
  it("accepts a past birth date", () => {
    const result = profileSchema.safeParse({ birthDate: "1990-01-31" });
    expect(result.success && result.data).toEqual({ birthDate: "1990-01-31" });
  });

  it.each([iso(1), "2999-01-01", "not-a-date", "1990-13-45", ""])("rejects birth date %j", (birthDate) => {
    expect(profileSchema.safeParse({ birthDate }).success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  const valid = { currentPassword: "Old-Pass-123", newPassword: "New-Pass-456", confirmPassword: "New-Pass-456" };

  it("accepts a valid change", () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true);
  });

  it("requires the current password", () => {
    const r = changePasswordSchema.safeParse({ ...valid, currentPassword: "" });
    expect(issues(r)).toContain("currentPassword: Enter your current password");
  });

  it.each([
    ["too short", "Aa1"],
    ["no uppercase", "lowercase-only-1"],
    ["no lowercase", "UPPERCASE-ONLY-1"],
    ["no digit", "No-Digits-Here-Ever"],
  ])("rejects a new password that is %s", (_label, newPassword) => {
    const r = changePasswordSchema.safeParse({ ...valid, newPassword, confirmPassword: newPassword });
    expect(r.success).toBe(false);
    expect(issues(r).some((m) => m.startsWith("newPassword"))).toBe(true);
  });

  it("rejects a confirmation that differs", () => {
    const r = changePasswordSchema.safeParse({ ...valid, confirmPassword: "Other-Pass-789" });
    expect(issues(r)).toContain("confirmPassword: Passwords do not match");
  });

  it("rejects a new password equal to the current one", () => {
    const same = "Same-Pass-123";
    const r = changePasswordSchema.safeParse({ currentPassword: same, newPassword: same, confirmPassword: same });
    expect(issues(r)).toContain("newPassword: Choose a password different from the current one");
  });
});

describe("signUpFormSchema", () => {
  it("accepts a matching confirmation", () => {
    expect(signUpFormSchema.safeParse({ ...validSignUp, confirmPassword: validSignUp.password }).success).toBe(true);
  });

  it("rejects a mismatched confirmation on confirmPassword", () => {
    const r = signUpFormSchema.safeParse({ ...validSignUp, confirmPassword: "Different-Pass-1" });
    expect(issues(r)).toContain("confirmPassword: Passwords do not match");
  });

  it("flags an empty confirmation on its own, while other fields are still invalid", () => {
    const r = signUpFormSchema.safeParse({ ...validSignUp, email: "nope", confirmPassword: "" });
    expect(issues(r)).toContain(`confirmPassword: ${CONFIRM_PASSWORD_REQUIRED}`);
  });

  it("leaves signUpSchema accepting a body without confirmPassword", () => {
    expect(signUpSchema.safeParse(validSignUp).success).toBe(true);
  });
});

describe("phone rule", () => {
  it.each(["+40712345678", "+12025550101", "+12345678", "+123456789012345"])("accepts %s on every schema", (phone) => {
    expect(signUpSchema.safeParse({ ...validSignUp, phone }).success).toBe(true);
    expect(profileSchema.safeParse({ phone }).success).toBe(true);
    const { password: _password, ...noPassword } = validSignUp;
    expect(adminUserSchema.safeParse({ ...noPassword, role: "user", phone }).success).toBe(true);
  });

  it.each([
    ["+40 712 345 678", "+40712345678"],
    ["0712345678", "+40712345678"],
    ["0712 345 678", "+40712345678"],
    ["(0712) 345-678", "+40712345678"],
    ["0040712345678", "+40712345678"],
    [" +40712345678 ", "+40712345678"],
    ["+1 202 555 0101", "+12025550101"],
  ])("accepts %j and stores it as %s on every schema", (phone, stored) => {
    const signUp = signUpSchema.safeParse({ ...validSignUp, phone });
    expect(signUp.success && signUp.data.phone).toBe(stored);
    const profile = profileSchema.safeParse({ phone });
    expect(profile.success && profile.data.phone).toBe(stored);
    const { password: _password, ...noPassword } = validSignUp;
    const admin = adminUserSchema.safeParse({ ...noPassword, role: "user", phone });
    expect(admin.success && admin.data.phone).toBe(stored);
  });

  it.each(["40712345678", "+0123456789", "+1234567", "+1234567890123456", "abc", "0712 abc 678", ""])(
    "rejects %j with the format message",
    (phone) => {
      expect(issues(signUpSchema.safeParse({ ...validSignUp, phone }))).toContain(`phone: ${PHONE_FORMAT_MESSAGE}`);
      expect(issues(profileSchema.safeParse({ phone }))).toContain(`phone: ${PHONE_FORMAT_MESSAGE}`);
    },
  );
});

describe("returnBeforeDeparture", () => {
  it("is true only when the return is earlier", () => {
    expect(returnBeforeDeparture("2027-03-05", "2027-03-04")).toBe(true);
    expect(returnBeforeDeparture("2027-03-05", "2027-03-05")).toBe(false);
    expect(returnBeforeDeparture("2027-03-05", "2027-03-06")).toBe(false);
  });

  it("is false when either date is empty or missing", () => {
    expect(returnBeforeDeparture("", "2027-03-04")).toBe(false);
    expect(returnBeforeDeparture("2027-03-05", "")).toBe(false);
    expect(returnBeforeDeparture(undefined, undefined)).toBe(false);
  });

  it("has the agreed message", () => {
    expect(RETURN_BEFORE_DEPARTURE).toBe("Return date can't be before the departure date");
  });
});

describe("password reset vocabulary", () => {
  it("has the agreed messages", () => {
    expect(RESET_LINK_INVALID).toBe("This link is invalid or has expired");
    expect(RESET_REQUEST_SENT).toBe("If an account exists for this email, we sent a reset link");
    expect(PASSWORD_RESET_DONE).toBe("Password changed, please sign in");
  });
});

describe("forgotPasswordSchema", () => {
  it("accepts an email", () => {
    expect(forgotPasswordSchema.safeParse({ email: "alex@example.test" }).success).toBe(true);
  });

  it.each([
    ["empty", ""],
    ["not an email", "not-an-email"],
  ])("rejects %s", (_l, email) => {
    expect(forgotPasswordSchema.safeParse({ email }).success).toBe(false);
  });

  it("rejects a missing email", () => {
    expect(forgotPasswordSchema.safeParse({}).success).toBe(false);
  });
});

describe("resetTokenSchema", () => {
  it("accepts a 43-char base64url token", () => {
    expect(resetTokenSchema.safeParse("A".repeat(43)).success).toBe(true);
    expect(resetTokenSchema.safeParse("aB3_-".repeat(8) + "xyz").success).toBe(true);
  });

  it.each([
    ["too short", "A".repeat(42)],
    ["too long", "A".repeat(44)],
    ["bad characters", "A".repeat(42) + "+"],
    ["padding", "A".repeat(42) + "="],
    ["empty", ""],
  ])("rejects %s with RESET_LINK_INVALID", (_l, token) => {
    const r = resetTokenSchema.safeParse(token);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(RESET_LINK_INVALID);
  });

  it("rejects a non-string", () => {
    expect(resetTokenSchema.safeParse(123).success).toBe(false);
  });
});

describe("resetPasswordFormSchema and resetPasswordSchema", () => {
  const form = { newPassword: "New-Pass-456", confirmPassword: "New-Pass-456" };
  const full = { token: "A".repeat(43), ...form };

  it("accepts a valid form and a valid request", () => {
    expect(resetPasswordFormSchema.safeParse(form).success).toBe(true);
    expect(resetPasswordSchema.safeParse(full).success).toBe(true);
  });

  it.each([
    ["too short", "Aa1"],
    ["no uppercase", "lowercase-only-1"],
    ["no lowercase", "UPPERCASE-ONLY-1"],
    ["no digit", "No-Digits-Here-Ever"],
  ])("refuses a weak password: %s", (_l, p) => {
    const bad = { newPassword: p, confirmPassword: p };
    expect(issues(resetPasswordFormSchema.safeParse(bad)).some((m) => m.startsWith("newPassword"))).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: full.token, ...bad }).success).toBe(false);
  });

  it("refuses a mismatched confirmation", () => {
    const bad = { ...form, confirmPassword: "Other-Pass-789" };
    expect(issues(resetPasswordFormSchema.safeParse(bad))).toContain("confirmPassword: Passwords do not match");
    expect(issues(resetPasswordSchema.safeParse({ token: full.token, ...bad }))).toContain(
      "confirmPassword: Passwords do not match",
    );
  });

  it("refuses a malformed token with RESET_LINK_INVALID", () => {
    const r = resetPasswordSchema.safeParse({ ...full, token: "short" });
    expect(issues(r)).toContain(`token: ${RESET_LINK_INVALID}`);
  });
});

describe("18+ birth date rule", () => {
  const dayShift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const { min, max } = birthDateBounds();

  it("exports the constants and messages", () => {
    expect(MIN_AGE).toBe(18);
    expect(MAX_AGE).toBe(120);
    expect(UNDER_AGE).toBe("You must be at least 18 years old");
    expect(BIRTH_DATE_TOO_OLD).toBe("Birth date is not valid");
  });

  it("accepts an 18th birthday today and refuses tomorrow's", () => {
    expect(signUpSchema.safeParse({ ...validSignUp, birthDate: max }).success).toBe(true);
    const r = signUpSchema.safeParse({ ...validSignUp, birthDate: dayShift(max, 1) });
    expect(r.success).toBe(false);
    expect(issues(r)).toContain(`birthDate: ${UNDER_AGE}`);
  });

  it("accepts exactly 120 years and refuses one day more", () => {
    expect(signUpSchema.safeParse({ ...validSignUp, birthDate: min }).success).toBe(true);
    const r = signUpSchema.safeParse({ ...validSignUp, birthDate: dayShift(min, -1) });
    expect(r.success).toBe(false);
    expect(issues(r)).toContain(`birthDate: ${BIRTH_DATE_TOO_OLD}`);
  });

  it("still refuses a future date with the past-date message", () => {
    const r = signUpSchema.safeParse({ ...validSignUp, birthDate: "2999-01-01" });
    expect(issues(r)).toContain("birthDate: Birth date must be in the past");
  });

  it("birthDateBounds shifts the year only and maps a missing leap day to 02-28", () => {
    expect(birthDateBounds("2028-02-29")).toEqual({ max: "2010-02-28", min: "1908-02-29" });
    expect(birthDateBounds("2026-12-03")).toEqual({ max: "2008-12-03", min: "1906-12-03" });
  });

  it("birthDateAgeError returns the right message or null", () => {
    const now = "2026-12-03";
    expect(birthDateAgeError("2008-12-03", now)).toBeNull();
    expect(birthDateAgeError("2008-12-04", now)).toBe(UNDER_AGE);
    expect(birthDateAgeError("1906-12-03", now)).toBeNull();
    expect(birthDateAgeError("1906-12-02", now)).toBe(BIRTH_DATE_TOO_OLD);
  });

  it.each(["2008-12-02", "2008-12-03", "2008-12-04", "2009-01-01", "2007-12-04", "2000-02-29"])(
    "birthDateAgeError agrees with ageOn for %s",
    (d) => {
      const now = "2026-12-03";
      const adult = ageOn(d, now) >= 18;
      expect(birthDateAgeError(d, now) === null).toBe(adult);
    },
  );

  it("profileSchema and adminUserSchema accept an under-18 past date", () => {
    const young = dayShift(max, 400);
    expect(profileSchema.safeParse({ birthDate: young }).success).toBe(true);
    const { password: _p, ...rest } = validSignUp;
    expect(adminUserSchema.safeParse({ ...rest, role: "user", birthDate: young }).success).toBe(true);
  });

  it("adminCreateUserSchema and signUpSchema refuse an under-18 date", () => {
    const young = dayShift(max, 400);
    expect(signUpSchema.safeParse({ ...validSignUp, birthDate: young }).success).toBe(false);
    expect(adminCreateUserSchema.safeParse({ ...validSignUp, role: "user", birthDate: young }).success).toBe(false);
  });

  it("profileFormSchema keeps the stored date but refuses another under-18 one", () => {
    const stored = dayShift(max, 400);
    const schema = profileFormSchema(stored);
    expect(schema.safeParse({ birthDate: stored }).success).toBe(true);
    expect(schema.safeParse({ birthDate: dayShift(stored, 1) }).success).toBe(false);
    expect(schema.safeParse({ birthDate: "1990-01-31" }).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(false);
  });

  it("keptOrAdultBirthDate lets the stored value pass", () => {
    const stored = dayShift(max, 400);
    expect(keptOrAdultBirthDate(stored).safeParse(stored).success).toBe(true);
    expect(keptOrAdultBirthDate(stored).safeParse(dayShift(stored, 2)).success).toBe(false);
  });
});
