import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMentalModelCommand } from "./mental-model.js";

const tempDirs: string[] = [];

async function tempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "orto-mm-cmd-"));
  tempDirs.push(dir);
  await mkdir(join(dir, ".orto", "hindsight"), { recursive: true });
  await writeFile(
    join(dir, ".orto", "config.json"),
    JSON.stringify({
      version: 1,
      name: "fixture",
      provider: "hindsight",
      bankId: "fixture",
      root: ".",
      createdAt: "2026-01-01T00:00:00.000Z",
    }),
    "utf8",
  );
  await writeFile(
    join(dir, ".orto", "hindsight", "bank-template.json"),
    JSON.stringify({
      version: "1",
      bank: {
        reflect_mission: "test",
        retain_mission: "test",
        retain_extraction_mode: "concise",
        enable_observations: true,
        observations_mission: "test",
        disposition_skepticism: 3,
        disposition_literalism: 4,
        disposition_empathy: 2,
        entities_allow_free_form: false,
        entity_labels: [],
      },
      mental_models: [],
      directives: [],
    }),
    "utf8",
  );
  return dir;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("runMentalModelCommand exclude_mental_models", () => {
  it("defaults trigger.exclude_mental_models to true on create and saves it to the template", async () => {
    const root = await tempProject();
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const rawBody = typeof init?.body === "string" ? init.body : undefined;
      calls.push({
        method,
        url,
        ...(rawBody ? { body: JSON.parse(rawBody) as unknown } : {}),
      });
      return new Response(JSON.stringify({ id: "faq" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    vi.stubGlobal("fetch", fetchImpl);

    await runMentalModelCommand({
      cwd: root,
      action: "create",
      id: "faq",
      name: "FAQ",
      sourceQuery: "What are the FAQs?",
      saveTemplate: true,
    });

    const createCall = calls.find((c) => c.method === "POST");
    expect(createCall?.body).toMatchObject({
      id: "faq",
      trigger: { exclude_mental_models: true },
    });

    const template = JSON.parse(
      await readFile(join(root, ".orto", "hindsight", "bank-template.json"), "utf8"),
    ) as {
      mental_models: Array<{
        id: string;
        trigger: { exclude_mental_models?: boolean };
      }>;
    };
    expect(template.mental_models[0]?.trigger.exclude_mental_models).toBe(true);
  });

  it("allows opting out with excludeMentalModels: false on create", async () => {
    const root = await tempProject();
    const calls: Array<{ method: string; body?: unknown }> = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const rawBody = typeof init?.body === "string" ? init.body : undefined;
      calls.push({
        method,
        ...(rawBody ? { body: JSON.parse(rawBody) as unknown } : {}),
      });
      return new Response(JSON.stringify({ id: "meta" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    vi.stubGlobal("fetch", fetchImpl);

    await runMentalModelCommand({
      cwd: root,
      action: "create",
      id: "meta",
      name: "Meta",
      sourceQuery: "Summarize all models",
      excludeMentalModels: false,
    });

    const createCall = calls.find((c) => c.method === "POST");
    expect(createCall?.body).toMatchObject({
      id: "meta",
      trigger: { exclude_mental_models: false },
    });
  });

  it("omits trigger on update when excludeMentalModels is not passed and sends it when explicit", async () => {
    const root = await tempProject();
    const calls: Array<{ method: string; body?: unknown }> = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const rawBody = typeof init?.body === "string" ? init.body : undefined;
      calls.push({
        method,
        ...(rawBody ? { body: JSON.parse(rawBody) as unknown } : {}),
      });
      return new Response(
        JSON.stringify({
          id: "faq",
          name: "FAQ",
          source_query: "Updated query",
          trigger: {
            refresh_after_consolidation: false,
            exclude_mental_models: true,
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    };
    vi.stubGlobal("fetch", fetchImpl);

    await runMentalModelCommand({
      cwd: root,
      action: "update",
      id: "faq",
      sourceQuery: "Updated query",
    });

    expect(calls[0]?.body).toEqual({ source_query: "Updated query" });

    await runMentalModelCommand({
      cwd: root,
      action: "update",
      id: "faq",
      excludeMentalModels: true,
      saveTemplate: true,
    });

    expect(calls[1]?.body).toEqual({
      trigger: { exclude_mental_models: true },
    });

    const template = JSON.parse(
      await readFile(join(root, ".orto", "hindsight", "bank-template.json"), "utf8"),
    ) as {
      mental_models: Array<{
        id: string;
        trigger: { exclude_mental_models?: boolean };
      }>;
    };
    expect(template.mental_models[0]?.trigger.exclude_mental_models).toBe(true);
  });
});
