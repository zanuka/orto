import { describe, expect, it } from "vitest";
import {
  bankAudienceFromProfile,
  buildAudienceComparison,
  compareAudience,
  formatAudienceGateLines,
  normalizeExternalAudienceHint,
  normalizeRepoVisibility,
  refuseNarrowerAudience,
  resolveBankAudience,
} from "./audience.js";

describe("audience guard", () => {
  it("maps deployment profiles onto bank audiences", () => {
    expect(bankAudienceFromProfile("local")).toBe("private");
    expect(bankAudienceFromProfile("lan")).toBe("lan");
    expect(bankAudienceFromProfile("vpn")).toBe("vpn");
    expect(bankAudienceFromProfile("hindsight-cloud")).toBe("org");
    expect(bankAudienceFromProfile("public")).toBe("public");
  });

  it("normalizes external and repo audiences onto the same lattice", () => {
    expect(normalizeExternalAudienceHint("private")).toBe("private");
    expect(normalizeExternalAudienceHint("workspace")).toBe("lan");
    expect(normalizeExternalAudienceHint("unknown")).toBe("unknown");
    expect(normalizeExternalAudienceHint(undefined)).toBe("unknown");
    expect(normalizeRepoVisibility("private")).toBe("private");
    expect(normalizeRepoVisibility("internal")).toBe("vpn");
    expect(normalizeRepoVisibility("public")).toBe("public");
  });

  it("refuses a restricted page into a wider bank", () => {
    expect(compareAudience("private", "public")).toBe("narrower");
    expect(compareAudience("private", "lan")).toBe("narrower");
    expect(compareAudience("lan", "lan")).toBe("ok");
    expect(compareAudience("public", "lan")).toBe("ok");
    expect(compareAudience("unknown", "public")).toBe("unknown");
  });

  it("builds actionable comparison reasons", () => {
    const comparison = buildAudienceComparison({
      sourceLabel: "notion page",
      sourceAudience: "private",
      bankAudience: "public",
    });
    expect(comparison.verdict).toBe("narrower");
    expect(comparison.reason).toContain("narrower");
    try {
      refuseNarrowerAudience(comparison);
      expect.unreachable("expected refuseNarrowerAudience to throw");
    } catch (error) {
      expect(error).toMatchObject({
        message: expect.stringMatching(/narrower than bank audience "public"/),
        hint: expect.stringMatching(/--allow-narrower-audience/),
      });
    }
  });

  it("resolves bank audience from explicit value then profile", () => {
    expect(
      resolveBankAudience({ audience: "vpn", profile: "public" }),
    ).toBe("vpn");
    expect(resolveBankAudience({ profile: "lan" })).toBe("lan");
    expect(resolveBankAudience({})).toBe("private");
  });

  it("formats dry-run audience comparison lines", () => {
    const lines = formatAudienceGateLines({
      dryRun: true,
      allowNarrower: false,
      comparisons: [
        buildAudienceComparison({
          sourceLabel: "docs/external/page.md",
          sourceAudience: "private",
          bankAudience: "lan",
        }),
        buildAudienceComparison({
          sourceLabel: "permissions",
          sourceAudience: "unknown",
          bankAudience: "lan",
        }),
      ],
    });
    expect(lines[0]).toContain("[dry-run] Audience guard:");
    expect(lines.some((line) => line.includes("→ narrower"))).toBe(true);
    expect(lines.some((line) => line.includes("→ unknown"))).toBe(true);
  });
});
