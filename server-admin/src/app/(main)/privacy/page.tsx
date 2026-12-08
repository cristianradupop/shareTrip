import { CONTACT_EMAIL } from "@/lib/contact-info";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("privacy"))("metaTitle") };
}

type CookieRow = { name: string; key: "session" | "consent" | "locale" | "vid" | "sid" | "theme" | "guide" | "feedReturn"; analytics?: boolean };

// Purpose and duration come from the messages (privacy.<key>.*); the names are the technical identifiers.
const cookies: CookieRow[] = [
  { name: "better-auth.session_token", key: "session" },
  { name: "tt_consent", key: "consent" },
  { name: "NEXT_LOCALE", key: "locale" },
  { name: "tt_vid", key: "vid", analytics: true },
  { name: "tt_sid", key: "sid", analytics: true },
  { name: "theme (localStorage)", key: "theme" },
  { name: "tt_joiner_guide_dismissed (localStorage)", key: "guide" },
  { name: "tt_feed_return (sessionStorage)", key: "feedReturn" },
];

export default async function PrivacyPage() {
  const t = await getTranslations("privacy");
  return (
    <main className="mx-3 mt-3 rounded-[2rem] bg-card px-6 py-12 text-sm leading-6 sm:mx-auto sm:mt-4 sm:w-full sm:max-w-3xl sm:px-12">
      <Link href="/" className="text-muted-foreground underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <h1 className="mt-6 text-3xl font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground">{t("intro")}</p>

      <h2 className="mt-8 text-xl font-semibold">{t("controllerHeading")}</h2>
      <p className="mt-2">
        {t.rich("controllerBody", {
          mail: (chunks) => (
            <a className="underline underline-offset-4" href={`mailto:${CONTACT_EMAIL}`}>
              {chunks}
            </a>
          ),
        })}
      </p>

      <h2 className="mt-8 text-xl font-semibold">{t("processHeading")}</h2>
      <h3 className="mt-4 font-medium">{t("accountHeading")}</h3>
      <p className="mt-1">{t("accountBody")}</p>
      <h3 className="mt-4 font-medium">{t("tripsHeading")}</h3>
      <p className="mt-1">{t("tripsBody")}</p>
      <h3 className="mt-4 font-medium">{t("chatHeading")}</h3>
      <p className="mt-1">{t("chatBody")}</p>
      <h3 className="mt-4 font-medium">{t("idHeading")}</h3>
      <p className="mt-1">{t("idBody")}</p>
      <h3 className="mt-4 font-medium">{t("securityHeading")}</h3>
      <p className="mt-1">{t("securityBody")}</p>
      <h3 className="mt-4 font-medium">{t("resetHeading")}</h3>
      <p className="mt-1">{t("resetBody")}</p>
      <h3 className="mt-4 font-medium">{t("analyticsHeading")}</h3>
      <p className="mt-1">{t("analyticsBody")}</p>
      <h3 className="mt-4 font-medium">{t("contactHeading")}</h3>
      <p className="mt-1">{t("contactBody")}</p>

      <h2 className="mt-8 text-xl font-semibold">{t("basisHeading")}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>{t("basisContract")}</li>
        <li>{t("basisConsent")}</li>
        <li>{t("basisInterest")}</li>
        <li>{t("basisContact")}</li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">{t("processorsHeading")}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>{t("processorSupabase")}</li>
        <li>{t("processorVercel")}</li>
        <li>{t("processorGoogle")}</li>
      </ul>
      <p className="mt-2">{t("translation")}</p>
      <p className="mt-2">{t("translationGoogle")}</p>

      <h2 className="mt-8 text-xl font-semibold">{t("rightsHeading")}</h2>
      <p className="mt-2">{t("rightsBody")}</p>
      <p className="mt-2">{t("signals")}</p>

      <h2 className="mt-8 text-xl font-semibold">{t("cookiesHeading")}</h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b">
              <th className="py-2 pr-4 font-medium">{t("colName")}</th>
              <th className="py-2 pr-4 font-medium">{t("colPurpose")}</th>
              <th className="py-2 pr-4 font-medium">{t("colCategory")}</th>
              <th className="py-2 font-medium">{t("colDuration")}</th>
            </tr>
          </thead>
          <tbody>
            {cookies.map((c) => (
              <tr key={c.name} className="border-b align-top">
                <td className="py-2 pr-4 font-mono text-xs">
                  {c.name}
                  {c.key === "session" && <span className="mt-1 block font-sans text-muted-foreground">{t("session.productionName")}</span>}
                </td>
                <td className="py-2 pr-4">{t(`${c.key}.purpose`)}</td>
                <td className="py-2 pr-4">{c.analytics ? t("categoryAnalytics") : t("categoryNecessary")}</td>
                <td className="py-2">{t(`${c.key}.duration`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
