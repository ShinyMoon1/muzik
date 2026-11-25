import "@testing-library/jest-dom/vitest";

// jsdom does not implement media playback; the player only needs these to be
// callable in smoke tests. Real browsers use the native implementations.
Object.defineProperty(HTMLMediaElement.prototype, "play", {
  configurable: true,
  value: () => Promise.resolve(),
});
Object.defineProperty(HTMLMediaElement.prototype, "pause", {
  configurable: true,
  value: () => undefined,
});
Object.defineProperty(HTMLMediaElement.prototype, "load", {
  configurable: true,
  value: () => undefined,
});
