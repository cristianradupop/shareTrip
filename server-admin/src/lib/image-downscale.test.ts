import { describe, expect, it } from "vitest";
import { fitWithin } from "./image-downscale";

// Assumed: fitWithin(width, height, maxLongSide) -> { width, height } (integers, aspect ratio kept, never upscales).
describe("fitWithin", () => {
  it("leaves an image that already fits untouched", () => {
    expect(fitWithin(1200, 800, 2000)).toEqual({ width: 1200, height: 800 });
    expect(fitWithin(2000, 1000, 2000)).toEqual({ width: 2000, height: 1000 });
  });

  it("scales a wide image so the long side is the max", () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
  });

  it("scales a tall image so the long side is the max", () => {
    expect(fitWithin(3000, 6000, 2000)).toEqual({ width: 1000, height: 2000 });
  });

  it("returns whole numbers of at least 1 pixel", () => {
    const r = fitWithin(4001, 3, 2000);
    expect(Number.isInteger(r.width) && Number.isInteger(r.height)).toBe(true);
    expect(r.width).toBe(2000);
    expect(r.height).toBeGreaterThanOrEqual(1);
  });
});
