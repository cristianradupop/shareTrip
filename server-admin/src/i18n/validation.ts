import { useTranslations } from "next-intl";
import {
  BIO_TOO_LONG,
  BIRTH_DATE_TOO_OLD,
  CONFIRM_PASSWORD_REQUIRED,
  PASSWORDS_DIFFER,
  PASSWORD_RESET_DONE,
  PHONE_FORMAT_MESSAGE,
  RESET_LINK_INVALID,
  RESET_REQUEST_SENT,
  TRAVEL_STYLE_INVALID,
  UNDER_AGE,
} from "server-app/shared";

/** The exact English text of the shared zod messages, mapped to the `validation.*` key that translates it. */
export const VALIDATION_KEYS: Record<string, string> = {
  // Depends on zod's English locale text; guarded by the "signup empty" test.
  "Invalid input: expected string, received undefined": "validation.required",
  "Username or email is required": "validation.identifierRequired",
  "Username or email is too long": "validation.identifierTooLong",
  "Password is required": "validation.passwordRequired",
  "Enter a valid email address": "validation.emailInvalid",
  "At least 10 characters": "validation.passwordMin",
  "At most 128 characters": "validation.passwordMax",
  "Add a lowercase letter": "validation.passwordLower",
  "Add an uppercase letter": "validation.passwordUpper",
  "Add a number": "validation.passwordNumber",
  "Pick a valid date": "validation.dateInvalid",
  "Birth date must be in the past": "validation.birthDatePast",
  "Choose your gender": "validation.genderRequired",
  "At least 3 characters": "validation.usernameMin",
  "At most 30 characters": "validation.usernameMax",
  "Letters, numbers, _ and . only": "validation.usernameChars",
  "First name is required": "validation.firstNameRequired",
  "First name is too long": "validation.firstNameTooLong",
  "Last name is required": "validation.lastNameRequired",
  "Last name is too long": "validation.lastNameTooLong",
  "Address is required": "validation.addressRequired",
  "Address is too long": "validation.addressTooLong",
  "Enter your current password": "validation.currentPasswordRequired",
  "Choose a password different from the current one": "validation.passwordSame",
  "Name is required": "validation.nameRequired",
  "Name is too long": "validation.nameTooLong",
  "Email is too long": "validation.emailTooLong",
  "Pick a topic": "validation.topicRequired",
  "Message must be at least 10 characters": "validation.messageMin",
  "Message is too long": "validation.messageTooLong",
  "Too many messages. Try again later.": "validation.tooManyMessages",
  [PHONE_FORMAT_MESSAGE]: "validation.phoneFormat",
  [UNDER_AGE]: "validation.underAge",
  [BIRTH_DATE_TOO_OLD]: "validation.birthDateTooOld",
  [PASSWORDS_DIFFER]: "validation.passwordsDiffer",
  [CONFIRM_PASSWORD_REQUIRED]: "validation.confirmPasswordRequired",
  [RESET_LINK_INVALID]: "validation.resetLinkInvalid",
  [RESET_REQUEST_SENT]: "validation.resetRequestSent",
  [PASSWORD_RESET_DONE]: "validation.passwordResetDone",
  [BIO_TOO_LONG]: "validation.bioTooLong",
  [TRAVEL_STYLE_INVALID]: "validation.travelStyleInvalid",
};

/** The `validation.*` key of a known English message, or undefined for an empty or unknown one. */
export function validationKey(msg?: string): string | undefined {
  if (!msg) return undefined;
  return Object.hasOwn(VALIDATION_KEYS, msg) ? VALIDATION_KEYS[msg] : undefined;
}

/** Translates a known shared validation message; an unknown one (e.g. from the API) is returned unchanged. */
export function useValidationMessage(): (msg?: string) => string | undefined {
  const t = useTranslations();
  return (msg) => {
    const key = validationKey(msg);
    return key ? t(key) : msg;
  };
}
