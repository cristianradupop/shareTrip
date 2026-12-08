"use client";

/**
 * Last-resort page when the root layout itself fails: no layout, no i18n provider, no stylesheet is available here,
 * so it carries its own html/body, inline styles and plain English.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, textAlign: "center" }}>
        <main>
          <h1 style={{ fontSize: "1.5rem" }}>ShareTrip is having trouble</h1>
          <p style={{ color: "#666" }}>Something went wrong on our side. Please try again in a moment.</p>
          <button onClick={() => retry()} style={{ padding: "0.5rem 1rem", borderRadius: "0.5rem", border: "1px solid #ccc", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
