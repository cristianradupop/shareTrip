export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function buildResetEmail({ name, url }: { name: string; url: string }): { subject: string; text: string; html: string } {
  const subject = "Reset your TripTogether password";
  const text = [
    `Hi ${name},`,
    "",
    "Use this link to choose a new password:",
    url,
    "",
    "The link expires in 1 hour.",
    "If you didn't ask for this, ignore this email.",
  ].join("\n");
  const safeUrl = escapeHtml(url);
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<p>Hi ${escapeHtml(name)},</p>
<p>Use the button below to choose a new password.</p>
<p><a href="${safeUrl}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:6px">Reset password</a></p>
<p>Or open this link: <a href="${safeUrl}">${safeUrl}</a></p>
<p>The link expires in 1 hour.</p>
<p>If you didn't ask for this, ignore this email.</p>
</div>`;
  return { subject, text, html };
}
