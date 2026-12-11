import { describe, expect, it } from "vitest";
import {
  formatBankRouteMapLines,
  resolveBankRouteMap,
} from "./bank-route-map.js";

describe("resolveBankRouteMap", () => {
  const rules = [
    {
      bankId: "design-system",
      paths: ["docs/tokens/**", "docs/design/**"],
      headings: ["token", "/color|typography/i"],
    },
    {
      bankId: "billing-service",
      paths: ["docs/billing/**"],
    },
  ];

  it("routes a design-token section away from the billing bank", () => {
    const route = resolveBankRouteMap({
      relativePath: "docs/tokens/colors.md",
      heading: "Design tokens",
      defaultBankId: "billing-service",
      rules,
    });
    expect(route.bankId).toBe("design-system");
    expect(route.source).toBe("map");
    expect(route.reason).toContain("map:docs/tokens/**");
    expect(route.reason).toContain("heading:");
  });

  it("falls back to the default bank when no rule matches", () => {
    const route = resolveBankRouteMap({
      relativePath: "README.md",
      heading: "Architecture",
      defaultBankId: "billing-service",
      rules,
    });
    expect(route).toEqual({
      bankId: "billing-service",
      source: "default",
      reason: "default",
    });
  });

  it("matches path-only rules without heading filters", () => {
    const route = resolveBankRouteMap({
      relativePath: "docs/billing/invoices.md",
      heading: "Invoices",
      defaultBankId: "orto",
      rules,
    });
    expect(route.bankId).toBe("billing-service");
    expect(route.reason).toBe("map:docs/billing/**");
  });

  it("returns default when no rules are configured", () => {
    const route = resolveBankRouteMap({
      relativePath: "docs/tokens/colors.md",
      heading: "Design tokens",
      defaultBankId: "billing-service",
    });
    expect(route.source).toBe("default");
    expect(route.bankId).toBe("billing-service");
  });
});

describe("formatBankRouteMapLines", () => {
  it("prints bank and rule per section for dry-run", () => {
    const lines = formatBankRouteMapLines({
      dryRun: true,
      currentBankId: "billing-service",
      facts: [
        {
          id: "orto:docs/tokens/colors.md#design-tokens",
          title: "Design tokens",
          provenance: { sourcePath: "docs/tokens/colors.md" },
          route: {
            bankId: "design-system",
            reason: "map:docs/tokens/** + heading:token",
            source: "map",
          },
        },
        {
          id: "orto:docs/billing/invoices.md#invoices",
          title: "Invoices",
          provenance: { sourcePath: "docs/billing/invoices.md" },
          route: {
            bankId: "billing-service",
            reason: "map:docs/billing/**",
            source: "map",
          },
        },
      ],
    });
    expect(lines[0]).toContain("[dry-run] Bank routing:");
    expect(lines.some((line) => line.includes("bank=design-system"))).toBe(
      true,
    );
    expect(lines.some((line) => line.includes("→ skip-current"))).toBe(true);
    expect(lines.some((line) => line.includes("→ retain"))).toBe(true);
  });
});
