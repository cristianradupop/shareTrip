import "server-only";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { escapeHtml } from "@/lib/reset-email";
import { errorSummary } from "@/lib/safe-error";
import type { ContactInput } from "@/lib/validators";

const TOPIC_LABELS: Record<ContactInput["topic"], string> = {
  general: "General question",
  trips: "Trips & join requests",
  account: "Account & verification",
  feedback: "Feedback",
};

/** The notification for one contact message. The subject carries only the topic label, never user text. */
export function buildContactEmail(m: Pick<ContactInput, "name" | "email" | "topic" | "message">) {
  const topic = TOPIC_LABELS[m.topic];
  const text = `New message from the TripTogether contact form.\n\nName: ${m.name}\nEmail: ${m.email}\nTopic: ${topic}\n\n${m.message}\n\nReply to this email to answer ${m.name}. All messages are also in Admin → Inbox.\n`;
  const html = `<p>New message from the TripTogether contact form.</p>
<p><strong>Name:</strong> ${escapeHtml(m.name)}<br><strong>Email:</strong> ${escapeHtml(m.email)}<br><strong>Topic:</strong> ${escapeHtml(topic)}</p>
<p style="white-space:pre-line">${escapeHtml(m.message)}</p>
<p style="color:#666">Reply to this email to answer ${escapeHtml(m.name)}. All messages are also in Admin → Inbox.</p>`;
  return { subject: `TripTogether contact: ${topic}`, text, html };
}

/**
 * Emails a saved contact message to `CONTACT_NOTIFY_EMAIL` (a Vercel secret, never in the repo), with Reply-To set
 * to the sender. Runs after the response; never throws; logs only an error summary, never the message or addresses.
 */
export async function notifyContactMessage(m: ContactInput): Promise<void> {
  const to = process.env.CONTACT_NOTIFY_EMAIL?.trim();
  if (!to || !mailConfigured()) return;
  try {
    await sendMail({ to, replyTo: m.email, ...buildContactEmail(m) });
  } catch (error) {
    console.error("Could not send the contact notification", errorSummary(error));
  }
}
