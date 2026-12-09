import { join } from "node:path";
import { z } from "zod";
import { ortoDir } from "../config/paths.js";
import { ensureDir, pathExists, readJsonFile, writeJsonFile } from "../utils/fs.js";

export const ExternalRevisionEntrySchema = z.object({
  revision: z.string(),
  contentHash: z.string(),
  fetchedAt: z.string(),
  canonicalUrl: z.string(),
});

export const ExternalRevisionsSchema = z.object({
  version: z.literal(1),
  updatedAt: z.string(),
  external: z.record(ExternalRevisionEntrySchema),
});

export type ExternalRevisionEntry = z.infer<typeof ExternalRevisionEntrySchema>;
export type ExternalRevisions = z.infer<typeof ExternalRevisionsSchema>;

export function externalRevisionsPath(projectRoot: string): string {
  return join(ortoDir(projectRoot), "local", "external-revisions.json");
}

export async function loadExternalRevisions(
  projectRoot: string,
): Promise<ExternalRevisions | undefined> {
  const path = externalRevisionsPath(projectRoot);
  if (!(await pathExists(path))) {
    return undefined;
  }
  const raw = await readJsonFile<unknown>(path);
  const parsed = ExternalRevisionsSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export async function saveExternalRevisions(
  projectRoot: string,
  revisions: ExternalRevisions,
): Promise<void> {
  const path = externalRevisionsPath(projectRoot);
  await ensureDir(join(ortoDir(projectRoot), "local"));
  await writeJsonFile(path, revisions, false);
}

export function createEmptyExternalRevisions(): ExternalRevisions {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    external: {},
  };
}

export function upsertExternalRevision(
  revisions: ExternalRevisions,
  id: string,
  entry: ExternalRevisionEntry,
): ExternalRevisions {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    external: {
      ...revisions.external,
      [id]: entry,
    },
  };
}
