export type RepeatMode = "off" | "all" | "one";

export function nextIndex(
  current: number,
  length: number,
  repeat: RepeatMode,
  shuffle: boolean,
  auto: boolean,
  random: () => number = Math.random,
): number | null {
  if (length <= 0) return null;
  if (auto && repeat === "one") return current;
  if (shuffle && length > 1) {
    if (current < 0 || current >= length) return Math.floor(random() * length);
    const offset = 1 + Math.floor(random() * (length - 1));
    return (current + offset) % length;
  }
  if (current + 1 < length) return current + 1;
  if (repeat === "all") return 0;
  return null;
}

export function prevIndex(
  current: number,
  length: number,
  repeat: RepeatMode,
  shuffle: boolean,
  random: () => number = Math.random,
): number | null {
  if (length <= 0) return null;
  if (shuffle && length > 1) {
    if (current < 0 || current >= length) return Math.floor(random() * length);
    const offset = 1 + Math.floor(random() * (length - 1));
    return (current - offset + length) % length;
  }
  if (current - 1 >= 0) return current - 1;
  if (repeat === "all") return length - 1;
  return null;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
