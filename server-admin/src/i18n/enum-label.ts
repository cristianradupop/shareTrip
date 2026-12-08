type EnumTranslator = { (key: string): string; has: (key: string) => boolean };

/** The translated name of a transport or gender value; a value the messages don't know is shown as is. `t` is `useTranslations("enums")`. */
export function enumLabel(t: EnumTranslator, kind: "transport" | "gender" | "accountGender" | "accommodationType" | "roomType" | "facility", value: string): string {
  const key = `${kind}.${value}`;
  return t.has(key) ? t(key) : value;
}
