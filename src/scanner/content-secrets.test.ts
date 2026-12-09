import { describe, expect, it } from "vitest";
import {
  assertNoInlineSecrets,
  containsInlineSecret,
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
