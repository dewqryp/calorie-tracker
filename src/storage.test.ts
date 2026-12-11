import { describe, expect, it } from "vitest";
import {
  loadTrackerState,
  saveTrackerState,
  STORAGE_KEY,
} from "./storage";
import type { TrackerState } from "./types";

function createMemoryStorage(initial?: string) {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(STORAGE_KEY, initial);

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

describe("tracker persistence", () => {
  it("seeds a demo day once and reloads the saved data", () => {
    const storage = createMemoryStorage();
    const first = loadTrackerState(storage, "2026-12-11");
    const second = loadTrackerState(storage, "2026-12-11");

    expect(first.demoDate).toBe("2026-12-11");
    expect(first.entriesByDate["2026-12-11"]).toHaveLength(5);
    expect(second).toEqual(first);
  });

  it("saves user changes so they survive a reload", () => {
    const storage = createMemoryStorage();
    const state: TrackerState = {
      version: 1,
      goal: 1800,
      entriesByDate: { "2026-12-11": [] },
      demoDate: null,
    };

    saveTrackerState(storage, state);

    expect(loadTrackerState(storage, "2026-12-12")).toEqual(state);
  });

  it("reports corrupted or unsupported saved data instead of hiding it", () => {
    expect(() => loadTrackerState(createMemoryStorage("{"), "2026-12-11")).toThrow(
      "повреждён",
    );
    expect(() =>
      loadTrackerState(createMemoryStorage(JSON.stringify({ version: 2 })), "2026-12-11"),
    ).toThrow("не поддерживается");
  });
});
