import { describe, expect, it } from "vitest";
import {
  loadPersonalData,
  PERSONAL_STORAGE_KEY,
  savePersonalData,
} from "./personalStorage";
import { DEFAULT_PROFILE } from "./nutrition";

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

describe("personal data persistence", () => {
  it("initializes usable defaults and round-trips profile and weight data", () => {
    const storage = createStorage();
    const initial = loadPersonalData(storage);
    expect(initial.profile).toEqual(DEFAULT_PROFILE);

    const updated = {
      ...initial,
      profile: { ...initial.profile, displayName: "Алекс" },
      weights: [{ id: "weight-1", date: "2026-12-12", weightKg: 72.5 }],
    };
    savePersonalData(storage, updated);
    expect(loadPersonalData(storage)).toEqual(updated);
    expect(storage.getItem(PERSONAL_STORAGE_KEY)).not.toBeNull();
  });

  it("reports corrupted or unsupported local settings instead of overwriting them", () => {
    const corrupt = createStorage({ [PERSONAL_STORAGE_KEY]: "{" });
    expect(() => loadPersonalData(corrupt)).toThrow(/повреждены/i);

    const unsupported = createStorage({
      [PERSONAL_STORAGE_KEY]: JSON.stringify({ version: 99 }),
    });
    expect(() => loadPersonalData(unsupported)).toThrow(/не поддерживается/i);
  });
});
