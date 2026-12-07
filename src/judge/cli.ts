import type { Command } from "commander";
import { DEFAULT_JUDGE_CONFIDENCE } from "./resolve.js";

export const JUDGE_OPTION_HELP =
  "Decision judge: off, heuristic (default), or jev (hosted TypeSafe, optional; requires ORTO_TYPESAFE_API_KEY)";

export const CONFIDENCE_OPTION_HELP = `Minimum confidence to apply a Jev decision (0-1, default ${DEFAULT_JUDGE_CONFIDENCE}; see docs/jev.md)`;

export const STRICT_OPTION_HELP =
  "With --judge jev, fail on TypeSafe network/API errors instead of falling back to offline heuristics";

export const NO_JUDGE_TYPE_OPTION_HELP =
  "With --judge jev, disable borderline prefilter and overlapping scores; keep today's relevance call";

export const NO_JUDGE_LINK_OPTION_HELP =
  "With --judge jev, skip neighbor search and relation linking";

export interface JudgeCliOptions {
  judge?: string;
  confidence?: number;
  strict?: boolean;
  noJudgeType?: boolean;
  noJudgeLink?: boolean;
}

export function addJudgeCliOptions(command: Command): Command {
  return command
    .option("--judge <id>", JUDGE_OPTION_HELP)
    .option("--confidence <n>", CONFIDENCE_OPTION_HELP)
    .option("--strict", STRICT_OPTION_HELP);
}

export function addSeedJudgeAblationOptions(command: Command): Command {
  return command
    .option("--no-judge-type", NO_JUDGE_TYPE_OPTION_HELP)
    .option("--no-judge-link", NO_JUDGE_LINK_OPTION_HELP);
}

export function judgeOptionsFromCli(opts: {
  judge?: string;
  confidence?: string;
  strict?: boolean;
  noJudgeType?: boolean;
  noJudgeLink?: boolean;
}): JudgeCliOptions {
  const out: JudgeCliOptions = {
    strict: Boolean(opts.strict),
  };
  if (opts.judge !== undefined) {
    out.judge = opts.judge;
  }
  if (opts.confidence !== undefined) {
    out.confidence = Number(opts.confidence);
  }
  if (opts.noJudgeType === true) {
    out.noJudgeType = true;
  }
  if (opts.noJudgeLink === true) {
    out.noJudgeLink = true;
  }
  return out;
}
