import { beforeEach, describe, expect, it } from "vitest";

import type { Track } from "../../api/types";
import { usePlayerStore } from "./playerStore";

function track(id: string, title = id): Track {
  return {
    id,
    title,
    artist: "Artist",
    album: "Album",
    genre: "",
    release_year: null,
    duration_ms: 60_000,
    cover_url: null,
    stream_url: `/api/tracks/${id}/stream`,
    created_at: "2026-01-01T00:00:00Z",
  };
}

const first = track("a", "First");
const second = track("b", "Second");
const third = track("c", "Third");

beforeEach(() => {
  localStorage.clear();
  usePlayerStore.setState({
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 0.8,
    muted: false,
    repeat: "off",
    shuffle: false,
    queueOpen: false,
    seekNonce: 0,
  });
});

describe("player store", () => {
  it("plays a queue from a start index", () => {
    usePlayerStore.getState().playQueue([first, second, third], 1);
    const state = usePlayerStore.getState();
    expect(state.queue.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(state.currentIndex).toBe(1);
    expect(state.isPlaying).toBe(true);
  });

  it("clamps a start index outside the queue", () => {
    usePlayerStore.getState().playQueue([first, second], 99);
    expect(usePlayerStore.getState().currentIndex).toBe(1);
  });

  it("restarts the same track when it is selected again", () => {
    usePlayerStore.getState().playQueue([first, second], 1);
    const seekBefore = usePlayerStore.getState().seekNonce;
    usePlayerStore.getState().playAtIndex(1);
    expect(usePlayerStore.getState().seekNonce).toBe(seekBefore + 1);
    expect(usePlayerStore.getState().currentTime).toBe(0);
    expect(usePlayerStore.getState().isPlaying).toBe(true);
  });

  it("does nothing when playing an empty queue", () => {
    usePlayerStore.getState().playQueue([], 0);
    expect(usePlayerStore.getState().currentIndex).toBe(-1);
    expect(usePlayerStore.getState().isPlaying).toBe(false);
  });

  it("adds a track to an empty queue and starts it", () => {
    usePlayerStore.getState().playTrack(first);
    expect(usePlayerStore.getState().queue).toHaveLength(1);
    expect(usePlayerStore.getState().currentIndex).toBe(0);
    expect(usePlayerStore.getState().isPlaying).toBe(true);
  });

  it("does not duplicate a track already in the queue", () => {
    usePlayerStore.getState().playQueue([first, second]);
    usePlayerStore.getState().playTrack(second);
    expect(usePlayerStore.getState().queue).toHaveLength(2);
    expect(usePlayerStore.getState().currentIndex).toBe(1);
  });

  it("advances and stops at the end", () => {
    usePlayerStore.getState().playQueue([first, second]);
    usePlayerStore.getState().next();
    expect(usePlayerStore.getState().currentIndex).toBe(1);
    usePlayerStore.getState().next();
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().currentIndex).toBe(1);
  });

  it("restarts the current track for automatic repeat one", () => {
    usePlayerStore.setState({ repeat: "one" });
    usePlayerStore.getState().playQueue([first], 0);
    const seekBefore = usePlayerStore.getState().seekNonce;
    usePlayerStore.getState().next(true);
    expect(usePlayerStore.getState().currentIndex).toBe(0);
    expect(usePlayerStore.getState().seekNonce).toBe(seekBefore + 1);
    expect(usePlayerStore.getState().isPlaying).toBe(true);
  });

  it("seeks back to the start when pressing prev after 3 seconds", () => {
    usePlayerStore.getState().playQueue([first, second], 1);
    usePlayerStore.getState().setDuration(60_000);
    usePlayerStore.getState().setCurrentTime(5_000);
    usePlayerStore.getState().prev();
    expect(usePlayerStore.getState().currentIndex).toBe(1);
    expect(usePlayerStore.getState().currentTime).toBe(0);
  });

  it("moves to the previous track when near the start", () => {
    usePlayerStore.getState().playQueue([first, second], 1);
    usePlayerStore.getState().setCurrentTime(1_000);
    usePlayerStore.getState().prev();
    expect(usePlayerStore.getState().currentIndex).toBe(0);
  });

  it("adds tracks to the queue without switching playback", () => {
    usePlayerStore.getState().playQueue([first], 0);
    usePlayerStore.getState().addToQueue(second);
    expect(usePlayerStore.getState().queue).toHaveLength(2);
    expect(usePlayerStore.getState().currentIndex).toBe(0);
  });

  it("keeps the current track when removing an earlier item", () => {
    usePlayerStore.getState().playQueue([first, second, third], 2);
    usePlayerStore.getState().removeFromQueue(0);
    const state = usePlayerStore.getState();
    expect(state.queue.map((item) => item.id)).toEqual(["b", "c"]);
    expect(state.queue[state.currentIndex].id).toBe("c");
  });

  it("selects the next track when removing the current one", () => {
    usePlayerStore.getState().playQueue([first, second, third], 1);
    usePlayerStore.getState().removeFromQueue(1);
    const state = usePlayerStore.getState();
    expect(state.queue.map((item) => item.id)).toEqual(["a", "c"]);
    expect(state.queue[state.currentIndex].id).toBe("c");
    expect(state.currentTime).toBe(0);
  });

  it("removes every occurrence of a deleted track", () => {
    usePlayerStore.getState().playQueue([first, second, first, third], 3);
    usePlayerStore.getState().removeTrackById("a");
    const state = usePlayerStore.getState();
    expect(state.queue.map((item) => item.id)).toEqual(["b", "c"]);
    expect(state.queue[state.currentIndex].id).toBe("c");
  });

  it("resets playback state when the queue is cleared", () => {
    usePlayerStore.getState().playQueue([first]);
    usePlayerStore.getState().clearQueue();
    const state = usePlayerStore.getState();
    expect(state.queue).toHaveLength(0);
    expect(state.currentIndex).toBe(-1);
    expect(state.isPlaying).toBe(false);
    expect(state.queueOpen).toBe(false);
  });

  it("cycles repeat modes", () => {
    usePlayerStore.getState().cycleRepeat();
    expect(usePlayerStore.getState().repeat).toBe("all");
    usePlayerStore.getState().cycleRepeat();
    expect(usePlayerStore.getState().repeat).toBe("one");
    usePlayerStore.getState().cycleRepeat();
    expect(usePlayerStore.getState().repeat).toBe("off");
  });

  it("mutes and unmutes, and changing volume unmutes", () => {
    usePlayerStore.getState().toggleMute();
    expect(usePlayerStore.getState().muted).toBe(true);
    usePlayerStore.getState().setVolume(0.4);
    expect(usePlayerStore.getState().muted).toBe(false);
    expect(usePlayerStore.getState().volume).toBe(0.4);
  });

  it("clamps volume and seek positions", () => {
    usePlayerStore.getState().setVolume(2);
    expect(usePlayerStore.getState().volume).toBe(1);
    usePlayerStore.getState().setDuration(10_000);
    usePlayerStore.getState().seek(50_000);
    expect(usePlayerStore.getState().currentTime).toBe(10_000);
  });
});
