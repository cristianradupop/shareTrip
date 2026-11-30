import "server-only";
import path from "node:path";
import { createWorker, PSM } from "tesseract.js";

const OCR_TIMEOUT_MS = 25_000;
// The MRZ sits at the bottom of the document: only that part is recognized.
const BAND_RATIO = 0.4;

// Width and height from the PNG IHDR or the first JPEG SOF marker. Null when the header is not understood.
function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i++;
      continue;
    }
    // Markers without a length: SOI, EOI, RSTn, TEM.
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { width: view.getUint16(i + 7), height: view.getUint16(i + 5) };
    i += 2 + view.getUint16(i + 2);
  }
  return null;
}

// Raw text of the bottom 40% of a JPG or PNG. Rejects on an unreadable header, a timeout or an engine failure.
export async function recognizeMrz(bytes: Uint8Array): Promise<string> {
  const size = imageSize(bytes);
  if (!size || size.width === 0 || size.height === 0) throw new Error("Unknown image size");
  const top = Math.floor(size.height * (1 - BAND_RATIO));

  // The timeout covers the whole run, starting the worker included: a worker that crashes while loading leaves
  // createWorker pending forever, and the request must still end well inside the function's maxDuration.
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let done = false;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("OCR timeout")), OCR_TIMEOUT_MS);
  });
  const run = async () => {
    const started = await createWorker("eng", undefined, {
      langPath: path.join(process.cwd(), "ocr"),
      gzip: false,
      cacheMethod: "none",
    });
    // Started after the timeout already answered: shut it down instead of leaking it.
    if (done) {
      void started.terminate().catch(() => {});
      throw new Error("OCR timeout");
    }
    worker = started;
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<",
      preserve_interword_spaces: "0",
    });
    const result = await worker.recognize(Buffer.from(bytes), {
      rectangle: { left: 0, top, width: size.width, height: size.height - top },
    });
    return result.data.text;
  };
  try {
    const running = run();
    running.catch(() => {}); // a late failure after the timeout must not become an unhandled rejection
    return await Promise.race([running, timeout]);
  } finally {
    done = true;
    clearTimeout(timer);
    // Never wait on terminate: a stuck worker must not hold the response.
    void worker?.terminate().catch(() => {});
  }
}
