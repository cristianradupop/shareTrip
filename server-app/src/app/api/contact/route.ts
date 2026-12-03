import { after } from "next/server";
import { checkSameOrigin, jsonError, requireJson } from "@/lib/api-auth";
import { notifyContactMessage } from "@/lib/contact-notify";
import { consumeContactAttempt } from "@/lib/contact-limit";
import { getDailySalt } from "@/data/analytics";
import { saveContactMessage } from "@/data/contact";
import { contactSchema } from "@/lib/validators";

const MAX_BODY_BYTES = 16384;

/** Public contact form. A filled honeypot gets the same silent 204 as a bot would expect from success, and stores nothing. */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const notJson = requireJson(req);
  if (notJson) return notJson;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return jsonError("Payload too large", 413);

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return jsonError("Payload too large", 413);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return jsonError("Invalid data", 400);
  }
  const honeypot = (json as { website?: unknown } | null)?.website;
  if (typeof honeypot === "string" && honeypot !== "") return new Response(null, { status: 204 });

  const parsed = contactSchema.safeParse(json);
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);

  const verdict = await consumeContactAttempt(req, { salt: await getDailySalt(new Date()) });
  if (!verdict.allowed) {
    return Response.json(
      { ok: false, error: "Too many messages. Try again later." },
      { status: 429, headers: { "Retry-After": String(verdict.retryAfterSeconds) } },
    );
  }

  await saveContactMessage(parsed.data);
  // The email to the team runs after the response, so a slow or failing SMTP never delays or breaks the form.
  after(() => notifyContactMessage(parsed.data));
  return Response.json({ ok: true }, { status: 201 });
}
