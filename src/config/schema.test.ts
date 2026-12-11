import { describe, expect, it } from "vitest";
import {
  createDefaultConfig,
  defaultVolumeName,
  normalizeResourceName,
  OrtoConfigSchema,
  slugify,
} from "./schema.js";

describe("OrtoConfigSchema", () => {
  it("accepts a valid config", () => {
    const config = createDefaultConfig({
      name: "my-app",
      root: ".",
    });
    expect(OrtoConfigSchema.parse(config).bankId).toBe("my-app");
    expect(config.root).toBe(".");
    expect(config.deploymentProfile).toBe("local");
  });

  it("accepts retain-budget weights", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "fixture",
      provider: "hindsight",
      bankId: "fixture",
      root: ".",
      createdAt: new Date().toISOString(),
      judge: {
        priorityWeights: {
          durability: 0.4,
          centrality: 0.3,
          supersession: 0.15,
          fanout: 0.15,
          secretRisk: 0.25,
        },
      },
    });
    expect(parsed.judge?.priorityWeights?.durability).toBe(0.4);
  });

  it("accepts judge.decisions control-plane settings", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "fixture",
      provider: "hindsight",
      bankId: "fixture",
      root: ".",
      createdAt: new Date().toISOString(),
      judge: {
        decisions: {
          candidateTopK: 5,
          relationThreshold: 0.8,
          maxJudgeCalls: 25,
          borderlineOnly: true,
        },
      },
    });
    expect(parsed.judge?.decisions?.candidateTopK).toBe(5);
    expect(parsed.judge?.decisions?.relationThreshold).toBe(0.8);
    expect(parsed.judge?.decisions?.maxJudgeCalls).toBe(25);
    expect(parsed.judge?.decisions?.borderlineOnly).toBe(true);
  });

  it("rejects candidateTopK above the hard max", () => {
    expect(() =>
      OrtoConfigSchema.parse({
        version: 1,
        name: "fixture",
        provider: "hindsight",
        bankId: "fixture",
        root: ".",
        createdAt: new Date().toISOString(),
        judge: { decisions: { candidateTopK: 9 } },
      }),
    ).toThrow();
  });

  it("accepts bankTemplate.extraction overrides", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "fixture",
      provider: "hindsight",
      bankId: "fixture",
      root: ".",
      createdAt: new Date().toISOString(),
      bankTemplate: { extraction: "conservative" },
    });
    expect(parsed.bankTemplate?.extraction).toBe("conservative");
  });

  it("accepts an optional deploymentProfile", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "cloud-app",
      provider: "hindsight",
      bankId: "cloud-app",
      root: ".",
      createdAt: new Date().toISOString(),
      deploymentProfile: "hindsight-cloud",
    });
    expect(parsed.deploymentProfile).toBe("hindsight-cloud");
  });

  it("slugifies bank ids", () => {
    const config = createDefaultConfig({
      name: "My Cool App!",
    });
    expect(config.bankId).toBe("my-cool-app");
  });

  it("accepts explicit bankId and docker settings", () => {
    const config = createDefaultConfig({
      name: "My Cool App!",
      bankId: "acme-brain",
      docker: {
        containerName: "hindsight",
        volumeName: "hindsight-data",
      },
    });
    expect(config.bankId).toBe("acme-brain");
    expect(config.docker?.containerName).toBe("hindsight");
    expect(OrtoConfigSchema.parse(config).docker?.volumeName).toBe(
      "hindsight-data",
    );
  });

  it("accepts config without docker (backward compatible)", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "legacy",
      provider: "hindsight",
      bankId: "legacy",
      root: ".",
      createdAt: new Date().toISOString(),
    });
    expect(parsed.docker).toBeUndefined();
  });

  it("accepts an optional scanner policy", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "zanuka-web",
      provider: "hindsight",
      bankId: "zanuka-web",
      root: ".",
      createdAt: new Date().toISOString(),
      scanner: {
        include: ["docs/**/*.md", "src/content/works/**/*.mdx"],
        exclude: ["docs/interviews/panel-2/**", "**/_*.mdx"],
        extensions: [".md", ".markdown", ".mdx"],
      },
    });
    expect(parsed.scanner?.include).toEqual([
      "docs/**/*.md",
      "src/content/works/**/*.mdx",
    ]);
  });

  it("rejects scanner extensions that are not dotted suffixes", () => {
    expect(() =>
      OrtoConfigSchema.parse({
        version: 1,
        name: "x",
        provider: "hindsight",
        bankId: "x",
        root: ".",
        createdAt: new Date().toISOString(),
        scanner: { extensions: ["md"] },
      }),
    ).toThrow();
  });

  it("rejects invalid provider", () => {
    expect(() =>
      OrtoConfigSchema.parse({
        version: 1,
        name: "x",
        provider: "other",
        bankId: "x",
        root: "/",
        createdAt: new Date().toISOString(),
      }),
    ).toThrow();
  });

  it("accepts optional externalSources", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "fixture",
      provider: "hindsight",
      bankId: "fixture",
      root: ".",
      createdAt: new Date().toISOString(),
      externalSources: {
        mcp: {
          notion: { serverName: "notion" },
          confluence: { serverName: "atlassian" },
        },
        allowlist: [
          {
            id: "ext:notion:abc123",
            provider: "notion",
            url: "https://www.notion.so/Architecture-abc123",
            mcp: "notion",
            snapshotPath: "docs/external/architecture.md",
          },
        ],
      },
    });
    expect(parsed.externalSources?.mcp.notion?.serverName).toBe("notion");
    expect(parsed.externalSources?.allowlist).toHaveLength(1);
    expect(parsed.externalSources?.allowlist[0]?.snapshotPath).toBe(
      "docs/external/architecture.md",
    );
  });

  it("defaults externalSources allowlist and mcp when omitted inside the block", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "fixture",
      provider: "hindsight",
      bankId: "fixture",
      root: ".",
      createdAt: new Date().toISOString(),
      externalSources: {},
    });
    expect(parsed.externalSources?.mcp).toEqual({});
    expect(parsed.externalSources?.allowlist).toEqual([]);
  });

  it("rejects absolute or non-markdown snapshotPath", () => {
    expect(() =>
      OrtoConfigSchema.parse({
        version: 1,
        name: "fixture",
        provider: "hindsight",
        bankId: "fixture",
        root: ".",
        createdAt: new Date().toISOString(),
        externalSources: {
          allowlist: [
            {
              id: "ext:notion:abc",
              provider: "notion",
              url: "https://www.notion.so/page-abc",
              mcp: "notion",
              snapshotPath: "/tmp/secret.md",
            },
          ],
        },
      }),
    ).toThrow();

    expect(() =>
      OrtoConfigSchema.parse({
        version: 1,
        name: "fixture",
        provider: "hindsight",
        bankId: "fixture",
        root: ".",
        createdAt: new Date().toISOString(),
        externalSources: {
          allowlist: [
            {
              id: "ext:notion:abc",
              provider: "notion",
              url: "https://www.notion.so/page-abc",
              mcp: "notion",
              snapshotPath: "docs/external/page.txt",
            },
          ],
        },
      }),
    ).toThrow();
  });

  it("accepts optional bankRoutes map", () => {
    const parsed = OrtoConfigSchema.parse({
      version: 1,
      name: "billing-fixture",
      provider: "hindsight",
      bankId: "billing-service",
      root: ".",
      createdAt: new Date().toISOString(),
      bankRoutes: [
        {
          bankId: "design-system",
          paths: ["docs/tokens/**"],
          headings: ["token", "/color|typography/i"],
        },
      ],
    });
    expect(parsed.bankRoutes).toEqual([
      {
        bankId: "design-system",
        paths: ["docs/tokens/**"],
        headings: ["token", "/color|typography/i"],
      },
    ]);
  });

  it("rejects bankRoutes without paths", () => {
    expect(() =>
      OrtoConfigSchema.parse({
        version: 1,
        name: "billing-fixture",
        provider: "hindsight",
        bankId: "billing-service",
        root: ".",
        createdAt: new Date().toISOString(),
        bankRoutes: [{ bankId: "design-system", paths: [] }],
      }),
    ).toThrow();
  });
});

describe("slugify / normalizeResourceName", () => {
  it("slugifies display names", () => {
    expect(slugify("My Cool App!")).toBe("my-cool-app");
  });

  it("normalizes resource names", () => {
    expect(normalizeResourceName("Acme Brain")).toBe("acme-brain");
    expect(normalizeResourceName("hindsight")).toBe("hindsight");
  });

  it("derives volume names from container names", () => {
    expect(defaultVolumeName("hindsight")).toBe("hindsight-data");
    expect(defaultVolumeName("team-hindsight")).toBe("team-hindsight-data");
  });
});
