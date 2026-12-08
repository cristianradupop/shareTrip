import type { NextConfig } from "next";

// The OCR worker script and wasm core are loaded by path at runtime, so the bundler must not inline them and the
// trace must carry them (plus the language data in ocr/) into the two routes that read a document.
// The worker runs in its own thread and requires these packages itself; the tracer never sees those requires.
// Under pnpm each one needs both its real folder and the symlink in tesseract.js's own node_modules, or the worker
// crashes on start in the Vercel function and createWorker never settles.
const workerDeps = ["tesseract.js-core", "wasm-feature-detect", "bmp-js", "zlibjs", "idb-keyval"];
const ocrFiles = [
  "./ocr/**/*",
  // The worker script also requires files elsewhere in src/ (constants/, utils/) and the package.json.
  "./node_modules/tesseract.js/src/**/*",
  "./node_modules/tesseract.js/package.json",
  ...workerDeps.flatMap((dep) => [
    `../node_modules/.pnpm/${dep}@*/node_modules/${dep}/**/*`,
    `../node_modules/.pnpm/tesseract.js@*/node_modules/${dep}`,
  ]),
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["tesseract.js", "tesseract.js-core"],
  // Only JSON comes from here: never sniff it as another type, never frame it (security audit M1).
  // These must be set here: server-admin's headers() do not apply to the /api/* responses it proxies from this app.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/api/signup": ocrFiles,
    "/api/profile/verification": ocrFiles,
  },
};

export default nextConfig;
