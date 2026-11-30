export const ID_MAX_LONG_SIDE = 2000;
const ID_JPEG_QUALITY = 0.9;

/** Size that fits `maxLongSide` on the long side, keeping the aspect ratio and never upscaling. */
export function fitWithin(width: number, height: number, maxLongSide: number): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= maxLongSide) return { width, height };
  const scale = maxLongSide / long;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Browser only: re-encodes an image as JPEG with the long side at most 2000 px. Rejects when the image cannot be decoded. */
export async function downscaleImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, ID_MAX_LONG_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", ID_JPEG_QUALITY));
    if (!blob) throw new Error("Could not encode the image");
    return new File([blob], "document.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}
