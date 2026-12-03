import "server-only";
import nodemailer from "nodemailer";

type Mail = { to: string; subject: string; text: string; html: string; replyTo?: string };

function credentials(): { user: string; pass: string } | null {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  return user && pass ? { user, pass } : null;
}

export function mailConfigured(): boolean {
  return credentials() !== null;
}

/** Sends through Gmail SMTP. Throws when mail is not configured or the send fails; callers log `errorSummary` only. */
export async function sendMail(mail: Mail): Promise<void> {
  const auth = credentials();
  if (!auth) throw new Error("Mail is not configured");
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  await transport.sendMail({ from: `"TripTogether" <${auth.user}>`, ...mail });
}
