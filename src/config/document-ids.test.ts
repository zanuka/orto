import { describe, expect, it } from "vitest";
import { createDefaultConfig } from "./schema.js";
import {
  normalizeRepoKey,
  resolveDocumentIdMode,
} from "./document-ids.js";
import { OrtoError } from "../utils/errors.js";

describe("resolveDocumentIdMode", () => {
  it("defaults to single-repo ids", () => {
    const config = createDefaultConfig({ name: "fixture" });
    expect(resolveDocumentIdMode(config)).toEqual({ mode: "single" });
  });

  it("requires repoKey when multiRepoBank is true", () => {
    const config = createDefaultConfig({ name: "fixture" });
    config.multiRepoBank = true;
    expect(() => resolveDocumentIdMode(config)).toThrow(OrtoError);
  });

  it("resolves a qualified mode from an explicit repoKey", () => {
    const config = createDefaultConfig({ name: "fixture" });
    config.multiRepoBank = true;
    config.repoKey = "Acme API";
    expect(resolveDocumentIdMode(config)).toEqual({
      mode: "qualified",
      repoKey: "acme-api",
    });
    expect(normalizeRepoKey("Acme API")).toBe("acme-api");
  });
});
