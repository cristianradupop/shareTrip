import { z } from "zod";

const requiredText = (label: string, max = 100) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const isoDate = z.iso.date("Pick a valid date");

const today = () => new Date().toISOString().slice(0, 10);

// ---------- Birth date: adults only ----------

export const MIN_AGE = 18;
export const MAX_AGE = 120;
export const UNDER_AGE = "You must be at least 18 years old";
export const BIRTH_DATE_TOO_OLD = "Birth date is not valid";

const shiftYears = (date: string, years: number): string => {
  const year = Number(date.slice(0, 4)) - years;
  const monthDay = date.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const safe = monthDay === "02-29" && !leap ? "02-28" : monthDay;
  return `${String(year).padStart(4, "0")}-${safe}`;
};

export const birthDateBounds = (now: string = today()): { min: string; max: string } => ({
  max: shiftYears(now, MIN_AGE),
  min: shiftYears(now, MAX_AGE),
});

export const birthDateAgeError = (
  birthDate: string,
  now: string = today(),
): typeof UNDER_AGE | typeof BIRTH_DATE_TOO_OLD | null => {
  const { min, max } = birthDateBounds(now);
  if (birthDate > max) return UNDER_AGE;
  if (birthDate < min) return BIRTH_DATE_TOO_OLD;
  return null;
};

const pastBirthDate = isoDate.refine((d) => d < today(), "Birth date must be in the past");

const adultBirthDate = pastBirthDate
  .refine((d) => d <= birthDateBounds().max, UNDER_AGE)
  .refine((d) => d >= birthDateBounds().min, BIRTH_DATE_TOO_OLD);

export const keptOrAdultBirthDate = (stored?: string) =>
  pastBirthDate
    .refine((d) => d === stored || d <= birthDateBounds().max, UNDER_AGE)
    .refine((d) => d === stored || d >= birthDateBounds().min, BIRTH_DATE_TOO_OLD);

// ---------- Account ----------

export const ACCOUNT_GENDERS = ["male", "female", "unspecified"] as const;
export type AccountGender = (typeof ACCOUNT_GENDERS)[number];
export const isAccountGender = (g: unknown): g is AccountGender =>
  ACCOUNT_GENDERS.some((value) => value === g);
export const ACCOUNT_GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "unspecified", label: "Prefer not to say" },
] as const;
const accountGender = z.enum(ACCOUNT_GENDERS, "Choose your gender");

export const PHONE_PATTERN = /^\+[1-9][0-9]{7,14}$/;
export const PHONE_FORMAT_MESSAGE = "Enter a valid phone number, e.g. 0712 345 678 or +40712345678";

/**
 * Brings a typed number to the stored `+<digits>` form before PHONE_PATTERN checks it: drops spaces,
 * dashes, dots and brackets, turns a leading 00 into +, and reads a leading 0 as a Romanian number (+40).
 */
export function cleanPhone(raw: string): string {
  let value = raw.trim().replace(/[\s\-.()]/g, "");
  if (value.startsWith("00")) value = `+${value.slice(2)}`;
  else if (value.startsWith("0")) value = `+40${value.slice(1)}`;
  return value;
}

export const RETURN_BEFORE_DEPARTURE = "Return date can't be before the departure date";
export const returnBeforeDeparture = (departure?: string, ret?: string): boolean =>
  Boolean(departure) && Boolean(ret) && (ret as string) < (departure as string);

export const signUpSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "At least 3 characters")
    .max(30, "At most 30 characters")
    .regex(/^[a-zA-Z0-9_.]+$/, "Letters, numbers, _ and . only"),
  password: z
    .string()
    .min(10, "At least 10 characters")
    .max(128, "At most 128 characters")
    .regex(/[a-z]/, "Add a lowercase letter")
    .regex(/[A-Z]/, "Add an uppercase letter")
    .regex(/[0-9]/, "Add a number"),
  firstName: requiredText("First name", 50),
  lastName: requiredText("Last name", 50),
  email: z.email("Enter a valid email address").max(254),
  phone: z.string().transform(cleanPhone).pipe(z.string().regex(PHONE_PATTERN, PHONE_FORMAT_MESSAGE)),
  address: requiredText("Address", 200),
  birthDate: adultBirthDate,
  gender: accountGender,
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const PASSWORDS_DIFFER = "Passwords do not match";

export const CONFIRM_PASSWORD_REQUIRED = "Confirm your password";

// Browser-only: the confirmation never reaches /api/signup, which keeps signUpSchema.
// min(1) runs with the other fields, so an empty confirmation turns red together with them; the refine
// below only runs once every field parses.
export const signUpFormSchema = signUpSchema
  .extend({ confirmPassword: z.string().min(1, CONFIRM_PASSWORD_REQUIRED) })
  .refine((v) => v.confirmPassword === v.password, {
    message: PASSWORDS_DIFFER,
    path: ["confirmPassword"],
  });
export type SignUpFormInput = z.infer<typeof signUpFormSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password").max(128),
    newPassword: signUpSchema.shape.password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.confirmPassword === v.newPassword, {
    message: PASSWORDS_DIFFER,
    path: ["confirmPassword"],
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "Choose a password different from the current one",
    path: ["newPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const RESET_LINK_INVALID = "This link is invalid or has expired";
export const RESET_REQUEST_SENT = "If an account exists for this email, we sent a reset link";
export const PASSWORD_RESET_DONE = "Password changed, please sign in";

export const forgotPasswordSchema = z.object({ email: signUpSchema.shape.email });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

// 32 random bytes as unpadded base64url.
export const resetTokenSchema = z.string(RESET_LINK_INVALID).regex(/^[A-Za-z0-9_-]{43}$/, RESET_LINK_INVALID);

export const resetPasswordFormSchema = z
  .object({
    newPassword: signUpSchema.shape.password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.confirmPassword === v.newPassword, {
    message: PASSWORDS_DIFFER,
    path: ["confirmPassword"],
  });
export type ResetPasswordFormInput = z.infer<typeof resetPasswordFormSchema>;

export const resetPasswordSchema = z
  .object({
    token: resetTokenSchema,
    newPassword: signUpSchema.shape.password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.confirmPassword === v.newPassword, {
    message: PASSWORDS_DIFFER,
    path: ["confirmPassword"],
  });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const TRAVEL_STYLES = [
  "adventurer",
  "explorer",
  "relaxation",
  "spontaneous",
  "planner",
  "cultural",
  "foodie",
  "nature",
  "nightlife",
  "budget",
] as const;
export type TravelStyle = (typeof TRAVEL_STYLES)[number];

export const BIO_MAX = 500;
export const BIO_TOO_LONG = "About me must be at most 500 characters";
export const TRAVEL_STYLE_INVALID = "Pick travel styles from the list";

const profileShape = {
  firstName: signUpSchema.shape.firstName.optional(),
  lastName: signUpSchema.shape.lastName.optional(),
  phone: signUpSchema.shape.phone.optional(),
  address: signUpSchema.shape.address.optional(),
  gender: accountGender.optional(),
  bio: z.string().trim().max(BIO_MAX, BIO_TOO_LONG).optional(),
  travelStyles: z.array(z.enum(TRAVEL_STYLES, TRAVEL_STYLE_INVALID)).max(10).optional(),
};
const AT_LEAST_ONE_FIELD = "Provide at least one profile field";

export const profileSchema = z
  .object({ ...profileShape, birthDate: pastBirthDate.optional() })
  .refine((profile) => Object.keys(profile).length > 0, AT_LEAST_ONE_FIELD);
export type ProfileInput = z.infer<typeof profileSchema>;

// Browser-only: a stored under-18 date can be kept, any other date must be an adult one.
export const profileFormSchema = (storedBirthDate: string) =>
  z
    .object({ ...profileShape, birthDate: keptOrAdultBirthDate(storedBirthDate).optional() })
    .refine((profile) => Object.keys(profile).length > 0, AT_LEAST_ONE_FIELD);

export const loginSchema = z.object({
  identifier: requiredText("Username or email", 254),
  password: z.string().min(1, "Password is required"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const RATING_COMMENT_MAX = 500;
export const ratingSchema = z.object({
  stars: z.number("Pick 1 to 5 stars").int("Pick 1 to 5 stars").min(1, "Pick 1 to 5 stars").max(5, "Pick 1 to 5 stars"),
  comment: z
    .string()
    .trim()
    .max(RATING_COMMENT_MAX, `Keep the comment under ${RATING_COMMENT_MAX} characters`)
    .transform((s) => (s === "" ? null : s))
    .optional(),
});
export type RatingInput = z.infer<typeof ratingSchema>;

// Profile photo rules (checked in the browser for UX and again on the server for safety).
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png"] as const;
export const TRIP_PHOTO_REQUIRED = "Add a cover photo (JPG or PNG, max 2 MB)";

// ---------- Trips ----------

export const GENDER_OPTIONS = [
  { value: "mixed", label: "Male and female" },
  { value: "female", label: "Females only" },
  { value: "male", label: "Males only" },
] as const;

export const TRANSPORT_OPTIONS = [
  { value: "plane", label: "Plane" },
  { value: "car", label: "Car" },
  { value: "bus", label: "Bus" },
  { value: "train", label: "Train" },
  { value: "ship", label: "Ship" },
  { value: "other", label: "Other" },
] as const;

export const CURRENCIES = ["EUR", "RON", "USD"] as const;

export const ACCOMMODATION_TYPES = ["hotel", "apartment", "guesthouse", "hostel", "camping", "own"] as const;
export const ROOM_TYPES = ["single", "double", "shared"] as const;
export const ACCOMMODATION_FACILITIES = [
  "wifi",
  "breakfast",
  "parking",
  "pool",
  "kitchen",
  "ac",
  "private_bathroom",
  "pets",
  "washing_machine",
  "accessible",
] as const;
export type AccommodationType = (typeof ACCOMMODATION_TYPES)[number];
export type RoomType = (typeof ROOM_TYPES)[number];
export type AccommodationFacility = (typeof ACCOMMODATION_FACILITIES)[number];

export const ACCOMMODATION_LINK_INVALID = "Link must be an http or https address";
export const ACCOMMODATION_LOCATION_MAX = 200;
export const ACCOMMODATION_LINK_MAX = 500;

export const isHttpUrl = (s: string): boolean => {
  // new URL in try/catch, not URL.canParse: this also runs in the browser (zodResolver), and older Safari/Chrome lack canParse.
  try {
    const { protocol } = new URL(s);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

const optionalChoice = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.union([z.enum(values, message), z.literal("")]).optional();

export const tripSchema = z
  .object({
    destinationCity: requiredText("Town", 80),
    destinationCountry: requiredText("Country", 80),
    departureDate: isoDate.refine((d) => d >= today(), "Departure cannot be in the past"),
    returnDate: z.union([isoDate, z.literal("")]).optional(),
    maxTravelers: z.coerce
      .number<string | number>("Enter a number")
      .int("Whole numbers only")
      .min(2, "At least 2 travelers")
      .max(50, "At most 50 travelers"),
    gender: z.enum(["male", "female", "mixed"], "Choose an option"),
    budgetEstimate: z.coerce
      .number<string | number>("Enter an amount")
      .positive("Must be greater than 0")
      .max(1_000_000, "Too large"),
    currency: z.enum(CURRENCIES),
    transport: z.enum(["plane", "car", "bus", "train", "ship", "other"], "Choose an option"),
    theme: z.string().trim().min(10, "Describe the trip in at least 10 characters").max(1000),
    accommodationType: optionalChoice(ACCOMMODATION_TYPES, "Choose an accommodation type"),
    accommodationStars: z
      .union([z.literal(""), z.coerce.number<string | number>("Pick 1 to 5 stars").int("Pick 1 to 5 stars").min(1, "Pick 1 to 5 stars").max(5, "Pick 1 to 5 stars")])
      .optional(),
    accommodationRoomType: optionalChoice(ROOM_TYPES, "Choose a room type"),
    accommodationFacilities: z.array(z.enum(ACCOMMODATION_FACILITIES, "Pick facilities from the list")).max(20).optional(),
    accommodationLocation: z
      .string()
      .trim()
      .max(ACCOMMODATION_LOCATION_MAX, "Location is too long")
      .optional(),
    accommodationLink: z
      .string()
      .trim()
      .max(ACCOMMODATION_LINK_MAX, "Link is too long")
      .refine((s) => s === "" || isHttpUrl(s), ACCOMMODATION_LINK_INVALID)
      .optional(),
  })
  .refine((t) => !returnBeforeDeparture(t.departureDate, t.returnDate), {
    path: ["returnDate"],
    message: RETURN_BEFORE_DEPARTURE,
  });
export const TRIP_FIELDS = [
  "destinationCity",
  "destinationCountry",
  "departureDate",
  "returnDate",
  "maxTravelers",
  "gender",
  "budgetEstimate",
  "currency",
  "transport",
  "theme",
  "accommodationType",
  "accommodationStars",
  "accommodationRoomType",
  "accommodationFacilities",
  "accommodationLocation",
  "accommodationLink",
] as const;
export type TripFormInput = z.input<typeof tripSchema>;
export type TripInput = z.output<typeof tripSchema>;

export type AccommodationColumns = {
  accommodationType: AccommodationType | null;
  accommodationStars: number | null;
  accommodationRoomType: RoomType | null;
  accommodationFacilities: AccommodationFacility[];
  accommodationLocation: string | null;
  accommodationLink: string | null;
};

/** The six accommodation columns of a trip: "" becomes null, facilities are deduped in canonical order, "own" keeps only the type. */
export function toAccommodationColumns(t: TripInput): AccommodationColumns {
  const type = t.accommodationType || null;
  if (type === "own") {
    return {
      accommodationType: "own",
      accommodationStars: null,
      accommodationRoomType: null,
      accommodationFacilities: [],
      accommodationLocation: null,
      accommodationLink: null,
    };
  }
  const chosen = new Set(t.accommodationFacilities ?? []);
  return {
    accommodationType: type,
    accommodationStars: t.accommodationStars === "" || t.accommodationStars === undefined ? null : t.accommodationStars,
    accommodationRoomType: t.accommodationRoomType || null,
    accommodationFacilities: ACCOMMODATION_FACILITIES.filter((f) => chosen.has(f)),
    accommodationLocation: t.accommodationLocation || null,
    accommodationLink: t.accommodationLink || null,
  };
}

// A trip stays editable until it is cancelled or its departure day has passed.
export const canEditTrip = (trip: { status: string; departureDate: string }, now = today()) =>
  trip.status !== "cancelled" && trip.departureDate >= now;

// ---------- Admin: user management ----------

export const adminUserSchema = z.object({
  username: signUpSchema.shape.username,
  email: signUpSchema.shape.email,
  firstName: signUpSchema.shape.firstName,
  lastName: signUpSchema.shape.lastName,
  phone: signUpSchema.shape.phone,
  address: signUpSchema.shape.address,
  birthDate: pastBirthDate,
  gender: signUpSchema.shape.gender,
  role: z.enum(["user", "admin"]),
});
export type AdminUserInput = z.infer<typeof adminUserSchema>;

export const adminCreateUserSchema = adminUserSchema.extend({
  birthDate: adultBirthDate,
  password: signUpSchema.shape.password,
});
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;

// ---------- Contact form ----------

export const CONTACT_TOPICS = ["general", "trips", "account", "feedback"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const contactSchema = z.object({
  name: requiredText("Name", 80),
  email: z.email("Enter a valid email address").max(254, "Email is too long"),
  topic: z.enum(CONTACT_TOPICS, "Pick a topic"),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(2000, "Message is too long"),
  website: z.string().optional(),
});
export type ContactInput = z.infer<typeof contactSchema>;
