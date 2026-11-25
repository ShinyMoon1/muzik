import { describe, expect, it } from "vitest";

import { clamp, nextIndex, prevIndex } from "./playerLogic";

describe("nextIndex", () => {
  it("returns null for an empty queue", () => {
    expect(nextIndex(0, 0, "off", false, false)).toBeNull();
  });

  it("advances through the queue", () => {
    expect(nextIndex(0, 3, "off", false, false)).toBe(1);
    expect(nextIndex(1, 3, "off", false, false)).toBe(2);
  });

  it("stops at the end when repeat is off", () => {
    expect(nextIndex(2, 3, "off", false, false)).toBeNull();
  });

  it("wraps with repeat all", () => {
    expect(nextIndex(2, 3, "all", false, false)).toBe(0);
  });

  it("keeps the same track for automatic repeat one", () => {
    expect(nextIndex(1, 3, "one", false, true)).toBe(1);
  });

  it("moves forward for manual next with repeat one", () => {
    expect(nextIndex(0, 3, "one", false, false)).toBe(1);
  });

  it("never picks the current index in shuffle mode", () => {
    const picks = [0, 0.2, 0.5, 0.99];
    for (const value of picks) {
      const result = nextIndex(1, 4, "off", true, false, () => value);
      expect(result).not.toBe(1);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThan(4);
    }
  });

  it("wraps shuffle offsets instead of running past the queue", () => {
    expect(nextIndex(2, 3, "off", true, false, () => 0.9)).toBe(1);
  });

  it("handles an out-of-range current index in shuffle mode", () => {
    expect(nextIndex(-1, 3, "off", true, false, () => 0.5)).toBe(1);
  });
});

describe("prevIndex", () => {
  it("returns null for an empty queue", () => {
    expect(prevIndex(0, 0, "off", false)).toBeNull();
  });

  it("moves backwards", () => {
    expect(prevIndex(2, 3, "off", false)).toBe(1);
  });

  it("stops at the start when repeat is off", () => {
    expect(prevIndex(0, 3, "off", false)).toBeNull();
  });

  it("wraps to the end with repeat all", () => {
    expect(prevIndex(0, 3, "all", false)).toBe(2);
  });

  it("never picks the current index in shuffle mode", () => {
    const result = prevIndex(1, 4, "off", true, () => 0.5);
    expect(result).not.toBe(1);
    expect(result).toBe(3);
  });
});

describe("clamp", () => {
  it("bounds the value", () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp(42, 0, 10)).toBe(10);
  });
});
