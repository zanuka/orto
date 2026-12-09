import { describe, expect, it } from "vitest";
import {
  assertNoInlineSecrets,
  containsInlineSecret,
  factContainsInlineSecret,
  formatSecretSkipWarning,
  partitionSecretFacts,
} from "./content-secrets.js";

describe("containsInlineSecret", () => {
  it("flags PEM private keys", () => {
    expect(
      containsInlineSecret(
        "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----",
      ),
    ).toBe(true);
  });

  it("flags sk- tokens", () => {
    expect(
      containsInlineSecret("token sk-proj-abcdefghijklmnopqrstuvwxyz"),
    ).toBe(true);
  });

  it("flags AWS-style access keys", () => {
    expect(containsInlineSecret("key AKIAIOSFODNN7EXAMPLE")).toBe(true);
  });

  it("passes a clean ADR excerpt", () => {
    expect(
      containsInlineSecret(
        "## Decision\n\nPrefer durable knowledge over ephemeral chat.\n",
      ),
    ).toBe(false);
  });
});

describe("assertNoInlineSecrets", () => {
  it("throws an OrtoError that names the source and never echoes the secret", () => {
    expect(() =>
      assertNoInlineSecrets(
        "https://www.notion.so/page",
        "api_key=sk-live-abcdefghijklmnopqrstuvwxyz",
      ),
    ).toThrow(/https:\/\/www\.notion\.so\/page/);

    try {
      assertNoInlineSecrets(
        "https://www.notion.so/page",
        "api_key=sk-live-abcdefghijklmnopqrstuvwxyz",
      );
    } catch (error) {
      expect(String(error)).not.toMatch(/sk-live/);
    }
  });

  it("allows clean content", () => {
    expect(() =>
      assertNoInlineSecrets("docs/adr/0001.md", "## Context\n\nNo secrets.\n"),
    ).not.toThrow();
  });
});

describe("partitionSecretFacts", () => {
  it("skips PEM sk- and AWS fixtures and keeps a clean ADR fact", () => {
    const clean = {
      content:
        "## Decision\n\nPrefer durable knowledge over ephemeral chat.\n",
      title: "Decision",
      provenance: { sourcePath: "docs/adr/0002-clean.md" },
    };
    const pem = {
      content:
        "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----",
      title: "Keys",
      provenance: { sourcePath: "docs/adr/0001-pem.md" },
    };
    const sk = {
      content: "token sk-test-abcdefghijklmnopqrstuvwxyz",
      title: "Token",
      provenance: { sourcePath: "docs/adr/0001-sk.md" },
    };
    const aws = {
      content: "access key AKIAIOSFODNN7EXAMPLE",
      title: "AWS",
      provenance: { sourcePath: "docs/adr/0001-aws.md" },
    };

    const partitioned = partitionSecretFacts([clean, pem, sk, aws]);
    expect(partitioned.kept).toEqual([clean]);
    expect(partitioned.secretSkipped).toHaveLength(3);
    expect(factContainsInlineSecret(clean)).toBe(false);
  });

  it("names the path in the warning and redacts secret-shaped paths", () => {
    const secret = "sk-test-abcdefghijklmnopqrstuvwxyz";
    expect(formatSecretSkipWarning("docs/adr/0001.md")).toContain(
      "docs/adr/0001.md",
    );
    expect(formatSecretSkipWarning("docs/adr/0001.md")).not.toContain(secret);
    expect(formatSecretSkipWarning(`docs/${secret}.md`)).toBe(
      "Warning: skipped (path redacted): section contains a secret. The secret text was not printed.",
    );
  });
});
