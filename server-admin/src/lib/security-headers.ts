// Browser security headers for every response (security audit M1, specs/production-readiness/security-audit.md).
// No script CSP on purpose: Next's inline scripts would need a nonce on every page. This CSP only forbids framing,
// plugins and foreign <base>/<form> targets, which needs no nonce and cannot break a page.
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The ID upload uses a plain file input (the phone's own camera app), not getUserMedia, so camera stays off.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];
