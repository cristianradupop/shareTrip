import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("openSource"))("metaTitle") };
}

type Library = { name: string; url: string; license: string; use: string };

// Versions are left out on purpose: they change with every update, the list should not.
const baseGroups: { title: string; libraries: Library[] }[] = [
  {
    title: "Framework",
    libraries: [
      { name: "Next.js", url: "https://nextjs.org", license: "MIT", use: "Web framework for both apps" },
      { name: "React", url: "https://react.dev", license: "MIT", use: "User interface" },
      { name: "TypeScript", url: "https://www.typescriptlang.org", license: "Apache-2.0", use: "Typed JavaScript" },
    ],
  },
  {
    title: "Interface",
    libraries: [
      { name: "Tailwind CSS", url: "https://tailwindcss.com", license: "MIT", use: "Styling" },
      { name: "shadcn/ui", url: "https://ui.shadcn.com", license: "MIT", use: "Component recipes" },
      { name: "Base UI", url: "https://base-ui.com", license: "MIT", use: "Accessible UI primitives" },
      { name: "Lucide", url: "https://lucide.dev", license: "ISC", use: "Icons" },
      { name: "Recharts", url: "https://recharts.org", license: "MIT", use: "Admin charts" },
      { name: "Sonner", url: "https://sonner.emilkowal.ski", license: "MIT", use: "Toast notifications" },
      { name: "next-themes", url: "https://github.com/pacocoursey/next-themes", license: "MIT", use: "Light and dark mode" },
      { name: "next-intl", url: "https://next-intl.dev", license: "MIT", use: "Translations" },
      {
        name: "class-variance-authority",
        url: "https://cva.style",
        license: "Apache-2.0",
        use: "Component variants",
      },
      { name: "tw-animate-css", url: "https://github.com/Wombosvideo/tw-animate-css", license: "MIT", use: "Animations" },
      { name: "Geist and Instrument Serif", url: "https://fonts.google.com", license: "OFL-1.1", use: "Fonts" },
    ],
  },
  {
    title: "Forms and validation",
    libraries: [
      { name: "React Hook Form", url: "https://react-hook-form.com", license: "MIT", use: "Forms" },
      { name: "Hookform Resolvers", url: "https://github.com/react-hook-form/resolvers", license: "MIT", use: "Form validation bridge" },
      { name: "Zod", url: "https://zod.dev", license: "MIT", use: "Data validation, shared by both apps" },
    ],
  },
  {
    title: "Server, data and accounts",
    libraries: [
      { name: "Better Auth", url: "https://www.better-auth.com", license: "MIT", use: "Sign-in, sessions and roles" },
      { name: "Drizzle ORM", url: "https://orm.drizzle.team", license: "Apache-2.0", use: "Database queries" },
      { name: "Drizzle Kit", url: "https://orm.drizzle.team/kit-docs/overview", license: "MIT", use: "Database migrations" },
      { name: "Postgres.js", url: "https://github.com/porsager/postgres", license: "Unlicense", use: "PostgreSQL driver" },
      { name: "Supabase JS", url: "https://supabase.com/docs/reference/javascript", license: "MIT", use: "Photo storage" },
      { name: "Nodemailer", url: "https://nodemailer.com", license: "MIT-0", use: "Password reset emails" },
      { name: "Tesseract.js", url: "https://tesseract.projectnaptha.com", license: "Apache-2.0", use: "Reading ID documents (OCR)" },
    ],
  },
  {
    title: "Quality and testing",
    libraries: [
      { name: "Vitest", url: "https://vitest.dev", license: "MIT", use: "Unit tests" },
      { name: "Playwright", url: "https://playwright.dev", license: "Apache-2.0", use: "End-to-end tests" },
      { name: "ESLint", url: "https://eslint.org", license: "MIT", use: "Linting" },
    ],
  },
];

export default async function OpenSourcePage() {
  const t = await getTranslations("openSource");
  return (
    <main className="mx-3 mt-3 rounded-[2rem] bg-card px-6 py-12 text-sm leading-6 sm:mx-auto sm:mt-4 sm:w-full sm:max-w-3xl sm:px-12">
      <Link href="/" className="text-muted-foreground underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <h1 className="mt-6 text-3xl font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground">{t("intro")}</p>

      {baseGroups.map((group) => (
        <section key={group.title}>
          <h2 className="mt-8 text-xl font-semibold">{group.title}</h2>
          <div className="mt-2 overflow-x-auto">
            {/* Fixed layout and the same column widths in every group, so the columns line up across tables. */}
            <table className="w-full table-fixed border-collapse text-left">
              <colgroup>
                <col className="w-[32%]" />
                <col className="w-[43%]" />
                <col className="w-[25%]" />
              </colgroup>
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-4 font-medium">{t("colLibrary")}</th>
                  <th className="py-2 pr-4 font-medium">{t("colUse")}</th>
                  <th className="py-2 font-medium">{t("colLicense")}</th>
                </tr>
              </thead>
              <tbody>
                {group.libraries.map((lib) => (
                  <tr key={lib.name} className="border-b align-middle">
                    <td className="py-2 pr-4 break-words">
                      <a
                        href={lib.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4"
                      >
                        {lib.name}
                      </a>
                    </td>
                    <td className="py-2 pr-4">{lib.use}</td>
                    <td className="py-2 font-mono text-xs whitespace-nowrap">{lib.license}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <p className="mt-8 text-muted-foreground">{t("hosting")}</p>
    </main>
  );
}
