import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./auth.js";

describe("password storage", () => {
  it("verifies the correct password without storing it in plain text", async () => {
    const storedHash = await hashPassword("long-safe-password");

    expect(storedHash).not.toContain("long-safe-password");
    expect(storedHash).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    await expect(verifyPassword("long-safe-password", storedHash)).resolves.toBe(
      true,
    );
    await expect(verifyPassword("different-password", storedHash)).resolves.toBe(
      false,
    );
  });

  it("rejects malformed stored hashes", async () => {
    await expect(verifyPassword("password", "not-a-hash")).resolves.toBe(false);
  });
});
