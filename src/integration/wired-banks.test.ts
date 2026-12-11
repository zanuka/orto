import { describe, expect, it } from "vitest";
import { listWiredBanks, sharedBankNotes } from "./wired-banks.js";

describe("listWiredBanks", () => {
  it("returns only the project bank when sharedBanks is empty", () => {
    const banks = listWiredBanks({
      bankId: "fixture",
      baseUrl: "http://localhost:8888",
      projectName: "Fixture",
    });
    expect(banks).toEqual([
      {
        bankId: "fixture",
        role: "project",
        description:
          "Project bank for Fixture (architecture, decisions, standards for this repo).",
        serverName: "hindsight-fixture",
        mcpUrl: "http://localhost:8888/mcp/fixture/",
      },
    ]);
    expect(sharedBankNotes(banks)).toEqual([]);
  });

  it("appends shared banks with bank-scoped names and read-only notes", () => {
    const banks = listWiredBanks({
      bankId: "fixture",
      baseUrl: "http://localhost:8888",
      projectName: "Fixture",
      sharedBanks: [
        {
          bankId: "engineering-handbook",
          description: "Org-wide engineering standards and ADRs.",
        },
      ],
    });
    expect(banks.map((bank) => bank.bankId)).toEqual([
      "fixture",
      "engineering-handbook",
    ]);
    expect(banks[1]).toMatchObject({
      role: "shared",
      serverName: "hindsight-engineering-handbook",
      mcpUrl: "http://localhost:8888/mcp/engineering-handbook/",
      description: "Org-wide engineering standards and ADRs.",
    });
    const notes = sharedBankNotes(banks).join("\n");
    expect(notes).toMatch(/read-only/);
    expect(notes).toMatch(/never MCP-retain/);
    expect(notes).toContain("engineering-handbook");
  });

  it("skips a shared bank that duplicates the project bankId", () => {
    const banks = listWiredBanks({
      bankId: "fixture",
      baseUrl: "http://localhost:8888",
      projectName: "Fixture",
      sharedBanks: [{ bankId: "fixture" }, { bankId: "handbook" }],
    });
    expect(banks.map((bank) => bank.bankId)).toEqual(["fixture", "handbook"]);
  });
});
