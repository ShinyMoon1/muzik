import { describe, expect, it } from "vitest";

import {
  formatBytes,
  formatTime,
  gradientFor,
  pluralRu,
} from "./format";

describe("formatTime", () => {
  it("handles empty and invalid values", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(-5)).toBe("0:00");
    expect(formatTime(Number.NaN)).toBe("0:00");
  });

  it("formats minutes and seconds", () => {
    expect(formatTime(1_000)).toBe("0:01");
    expect(formatTime(59_999)).toBe("0:59");
    expect(formatTime(60_000)).toBe("1:00");
    expect(formatTime(245_000)).toBe("4:05");
  });

  it("adds hours when needed", () => {
    expect(formatTime(3_600_000)).toBe("1:00:00");
    expect(formatTime(3_725_000)).toBe("1:02:05");
  });
});

describe("formatBytes", () => {
  it("formats units", () => {
    expect(formatBytes(0)).toBe("0 МБ");
    expect(formatBytes(512)).toBe("512 Б");
    expect(formatBytes(1024)).toBe("1 КБ");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 МБ");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3.0 ГБ");
  });
});

describe("pluralRu", () => {
  const forms: [string, string, string] = ["трек", "трека", "треков"];

  it("picks the correct form", () => {
    expect(pluralRu(1, forms)).toBe("трек");
    expect(pluralRu(2, forms)).toBe("трека");
    expect(pluralRu(5, forms)).toBe("треков");
    expect(pluralRu(11, forms)).toBe("треков");
    expect(pluralRu(21, forms)).toBe("трек");
    expect(pluralRu(22, forms)).toBe("трека");
    expect(pluralRu(111, forms)).toBe("треков");
  });
});

describe("gradientFor", () => {
  it("is deterministic for the same seed", () => {
    expect(gradientFor("track-1")).toBe(gradientFor("track-1"));
    expect(gradientFor("track-1")).not.toBe(gradientFor("track-2"));
  });
});
