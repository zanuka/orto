import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RepoVisibility } from "../config/audience.js";

const execFileAsync = promisify(execFile);

export interface RepoVisibilityResult {
  visibility: RepoVisibility;
  source: "override" | "gh" | "git-remote" | "none";
  detail?: string;
}

export async function detectRepoVisibility(
  projectRoot: string,
  options: {
    override?: RepoVisibility;
  } = {},
): Promise<RepoVisibilityResult> {
  if (options.override !== undefined) {
    return {
      visibility: options.override,
      source: "override",
    };
  }

  const fromGh = await detectViaGh(projectRoot);
  if (fromGh !== undefined) {
    return fromGh;
  }

  const remote = await readGitRemoteUrl(projectRoot);
  if (remote === undefined) {
    return {
      visibility: "unknown",
      source: "none",
      detail: "No git remote found",
    };
  }

  return {
    visibility: "unknown",
    source: "git-remote",
    detail: remote,
  };
}

async function detectViaGh(
  projectRoot: string,
): Promise<RepoVisibilityResult | undefined> {
  try {
    const { stdout } = await execFileAsync(
      "gh",
      ["repo", "view", "--json", "visibility,isPrivate"],
      { cwd: projectRoot, timeout: 8_000 },
    );
    const parsed = JSON.parse(stdout) as {
      visibility?: string;
      isPrivate?: boolean;
    };
    const raw = (parsed.visibility ?? "").trim().toLowerCase();
    if (raw === "private" || parsed.isPrivate === true) {
      return { visibility: "private", source: "gh" };
    }
    if (raw === "internal") {
      return { visibility: "internal", source: "gh" };
    }
    if (raw === "public" || parsed.isPrivate === false) {
      return { visibility: "public", source: "gh" };
    }
    return {
      visibility: "unknown",
      source: "gh",
      detail: `Unrecognized visibility "${parsed.visibility ?? ""}"`,
    };
  } catch {
    return undefined;
  }
}

async function readGitRemoteUrl(
  projectRoot: string,
): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["remote", "get-url", "origin"],
      { cwd: projectRoot },
    );
    const remote = stdout.trim();
    return remote.length > 0 ? remote : undefined;
  } catch {
    return undefined;
  }
}
