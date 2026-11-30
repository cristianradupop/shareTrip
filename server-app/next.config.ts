import type { NextConfig } from "next";

// The OCR worker script and wasm core are loaded by path at runtime, so the bundler must not inline them and the
// trace must carry them (plus the language data in ocr/) into the two routes that read a document.
const ocrFiles = [
  "./ocr/**/*",
  "./node_modules/tesseract.js/src/worker-script/**/*",
  "../node_modules/.pnpm/tesseract.js-core@*/node_modules/tesseract.js-core/**/*",
  "../node_modules/.pnpm/wasm-feature-detect@*/node_modules/wasm-feature-detect/**/*",
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["tesseract.js", "tesseract.js-core"],
  outputFileTracingIncludes: {
    "/api/signup": ocrFiles,
    "/api/profile/verification": ocrFiles,
  },
};

export default nextConfig;
