import { z } from "zod";
import { BANK_AUDIENCES } from "./audience.js";
import { DEPLOYMENT_PROFILES, type DeploymentProfile } from "./profiles.js";

export const DockerConfigSchema = z.object({
  containerName: z.string().min(1),
  volumeName: z.string().min(1).optional(),
  llmProvider: z.string().min(1).optional(),
  llmModel: z.string().min(1).optional(),
  llmBaseUrl: z.string().min(1).optional(),
  reflectLlmProvider: z.string().min(1).optional(),
  reflectLlmModel: z.string().min(1).optional(),
  reflectLlmBaseUrl: z.string().min(1).optional(),
});

export const StoreConfigSchema = z.object({
  allowlist: z.array(z.string().min(1)).default([]),
});

export const PriorityWeightsSchema = z.object({
  durability: z.number().nonnegative(),
  centrality: z.number().nonnegative(),
  supersession: z.number().nonnegative(),
  fanout: z.number().nonnegative(),
  secretRisk: z.number().nonnegative(),
});

export const JudgeDecisionsSchema = z.object({
  candidateTopK: z.number().int().min(1).max(8).optional(),
  relationThreshold: z.number().min(0).max(1).optional(),
  maxJudgeCalls: z.number().int().positive().optional(),
  borderlineOnly: z.boolean().optional(),
});

export const JudgeConfigSchema = z.object({
  priorityWeights: PriorityWeightsSchema.optional(),
  decisions: JudgeDecisionsSchema.optional(),
});

export const EXTRACTION_AGGRESSIVENESS = [
  "conservative",
  "standard",
  "greedy",
] as const;

export const BankTemplateConfigSchema = z.object({
  extraction: z.enum(EXTRACTION_AGGRESSIVENESS).optional(),
});

export const ScannerConfigSchema = z.object({
  include: z.array(z.string().min(1)).optional(),
  exclude: z.array(z.string().min(1)).optional(),
  extensions: z
    .array(z.string().regex(/^\.[A-Za-z0-9]+$/, "extension must look like .md"))
    .optional(),
});

export const EXTERNAL_PROVIDERS = ["notion", "confluence", "gdocs"] as const;

export const ExternalMcpServerSchema = z.object({
  serverName: z.string().min(1),
});

export const ExternalAllowlistEntrySchema = z.object({
  id: z.string().min(1),
  provider: z.enum(EXTERNAL_PROVIDERS),
  url: z.string().url(),
  mcp: z.enum(EXTERNAL_PROVIDERS),
  snapshotPath: z
    .string()
    .min(1)
    .refine(
      (value) =>
        !value.startsWith("/") &&
        !value.includes("..") &&
        /\.(md|markdown|mdx)$/i.test(value),
      "snapshotPath must be a repo-relative markdown path",
    ),
});

export const ExternalSourcesSchema = z.object({
  mcp: z
    .object({
      notion: ExternalMcpServerSchema.optional(),
      confluence: ExternalMcpServerSchema.optional(),
      gdocs: ExternalMcpServerSchema.optional(),
    })
    .default({}),
  allowlist: z.array(ExternalAllowlistEntrySchema).default([]),
});

export const SharedBankSchema = z.object({
  bankId: z.string().min(1),
  audience: z.enum(BANK_AUDIENCES).optional(),
  description: z.string().min(1).optional(),
});

export const BankRouteRuleSchema = z.object({
  bankId: z.string().min(1),
  paths: z.array(z.string().min(1)).min(1),
  headings: z.array(z.string().min(1)).optional(),
});

export const OrtoConfigSchema = z.object({
  version: z.literal(1),
  name: z.string().min(1),
  provider: z.literal("hindsight"),
  bankId: z.string().min(1),
  root: z.string().min(1),
  createdAt: z.string().datetime(),
  hindsightBaseUrl: z.string().url().optional(),
  deploymentProfile: z.enum(DEPLOYMENT_PROFILES).optional(),
  audience: z.enum(BANK_AUDIENCES).optional(),
  sharedBanks: z.array(SharedBankSchema).optional(),
  bankRoutes: z.array(BankRouteRuleSchema).optional(),
  multiRepoBank: z.boolean().optional(),
  repoKey: z.string().min(1).optional(),
  docker: DockerConfigSchema.optional(),
  store: StoreConfigSchema.optional(),
  scanner: ScannerConfigSchema.optional(),
  judge: JudgeConfigSchema.optional(),
  bankTemplate: BankTemplateConfigSchema.optional(),
  externalSources: ExternalSourcesSchema.optional(),
});

export type DockerConfig = z.infer<typeof DockerConfigSchema>;
export type StoreConfig = z.infer<typeof StoreConfigSchema>;
export type PriorityWeightsConfig = z.infer<typeof PriorityWeightsSchema>;
export type JudgeDecisionsConfigSchema = z.infer<typeof JudgeDecisionsSchema>;
export type JudgeConfig = z.infer<typeof JudgeConfigSchema>;
export type BankTemplateConfig = z.infer<typeof BankTemplateConfigSchema>;
export type ScannerConfig = z.infer<typeof ScannerConfigSchema>;
export type ExternalMcpServer = z.infer<typeof ExternalMcpServerSchema>;
export type ExternalAllowlistEntry = z.infer<
  typeof ExternalAllowlistEntrySchema
>;
export type ExternalSourcesConfig = z.infer<typeof ExternalSourcesSchema>;
export type ExternalProvider = (typeof EXTERNAL_PROVIDERS)[number];
export type SharedBankConfig = z.infer<typeof SharedBankSchema>;
export type BankRouteRuleConfig = z.infer<typeof BankRouteRuleSchema>;
export type OrtoConfig = z.infer<typeof OrtoConfigSchema>;
export type ExtractionAggressivenessConfig =
  (typeof EXTRACTION_AGGRESSIVENESS)[number];

export function createDefaultConfig(input: {
  name: string;
  root?: string;
  bankId?: string;
  hindsightBaseUrl?: string;
  deploymentProfile?: DeploymentProfile;
  docker?: DockerConfig;
}): OrtoConfig {
  const bankId = input.bankId ?? slugify(input.name);
  const config: OrtoConfig = {
    version: 1,
    name: input.name,
    provider: "hindsight",
    bankId,
    root: input.root ?? ".",
    createdAt: new Date().toISOString(),
    deploymentProfile: input.deploymentProfile ?? "local",
  };
  if (input.hindsightBaseUrl !== undefined) {
    config.hindsightBaseUrl = input.hindsightBaseUrl;
  }
  if (input.docker !== undefined) {
    config.docker = input.docker;
  }
  return config;
}

export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "project"
  );
}

export function normalizeResourceName(value: string): string {
  const slug = slugify(value);
  if (!slug || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(slug)) {
    return "project";
  }
  return slug;
}

export function defaultVolumeName(containerName: string): string {
  return `${containerName}-data`;
}
