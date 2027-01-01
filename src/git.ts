/*
 * Git bridge shared by the IDE Source Control panel and the agent git_* tools.
 * The Electron main process runs git with an argv array (see electron/git.cjs);
 * parsing and presentation live here so the UI and tools agree on one model.
 */
import { invoke } from "./native";

export interface GitFileStatus {
  /** Repository-relative path (forward slashes). */
  path: string;
  /** Previous path for renames/copies. */
  origPath?: string;
  /** Index status character (`.` when unchanged). */
  index: string;
  /** Working-tree status character (`.` when unchanged). */
  worktree: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  unmerged: boolean;
}

export interface GitBranch {
  name: string;
  current: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  gone: boolean;
}

export interface GitRemote {
  name: string;
  fetchUrl: string;
  pushUrl: string;
}

export interface GitStatus {
  isRepo: boolean;
  cwd: string;
  root: string;
  branch: string | null;
  oid: string | null;
  detached: boolean;
  unborn: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  files: GitFileStatus[];
  branches: GitBranch[];
  remotes: GitRemote[];
  error?: string;
}

export interface GitActionResult {
  ok: boolean;
  exitCode?: number | null;
  timedOut?: boolean;
  stdout?: string;
  stderr?: string;
  output: string;
  step?: string;
  root?: string;
}

interface RawGitSnapshot {
  isRepo: boolean;
  cwd?: string;
  root?: string;
  error?: string;
  statusRaw?: string;
  branchesRaw?: string;
  remotesRaw?: string;
}

export function emptyGitStatus(cwd: string, error?: string): GitStatus {
  return {
    isRepo: false,
    cwd,
    root: cwd,
    branch: null,
    oid: null,
    detached: false,
    unborn: false,
    upstream: null,
    ahead: 0,
    behind: 0,
    files: [],
    branches: [],
    remotes: [],
    error,
  };
}

function parseTrack(track: string): { ahead: number; behind: number; gone: boolean } {
  const ahead = Number(/ahead (\d+)/.exec(track)?.[1] ?? 0);
  const behind = Number(/behind (\d+)/.exec(track)?.[1] ?? 0);
  return { ahead, behind, gone: /\bgone\b/.test(track) };
}

function parseBranches(raw: string): GitBranch[] {
  const branches: GitBranch[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = line.split("\t");
    const name = (fields[0] ?? "").trim();
    if (!name) continue;
    const track = fields[3] ?? "";
    const parsed = parseTrack(track);
    branches.push({
      name,
      current: (fields[1] ?? "").trim() === "*",
      upstream: (fields[2] ?? "").trim() || null,
      ahead: parsed.ahead,
      behind: parsed.behind,
      gone: parsed.gone,
    });
  }
  return branches;
}

function parseRemotes(raw: string): GitRemote[] {
  const byName = new Map<string, GitRemote>();
  for (const line of raw.split(/\r?\n/)) {
    const match = /^(\S+)\t(.*) \((fetch|push)\)$/.exec(line);
    if (!match) continue;
    const [, name, url, kind] = match;
    const current = byName.get(name) ?? { name, fetchUrl: "", pushUrl: "" };
    if (kind === "fetch") current.fetchUrl = url;
    else current.pushUrl = url;
    byName.set(name, current);
  }
  return [...byName.values()];
}

/** Parse `git status --porcelain=v2 --branch -z` plus branch/remote metadata. */
export function parseGitSnapshot(raw: RawGitSnapshot, cwd: string): GitStatus {
  if (!raw || !raw.isRepo) return emptyGitStatus(cwd, raw?.error || "Not a git repository.");
  const status = emptyGitStatus(cwd);
  status.isRepo = true;
  status.root = raw.root ?? cwd;
  status.branches = parseBranches(raw.branchesRaw ?? "");
  status.remotes = parseRemotes(raw.remotesRaw ?? "");

  const records = (raw.statusRaw ?? "").split("\0");
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (!record) continue;
    if (record.startsWith("# branch.oid ")) {
      const oid = record.slice("# branch.oid ".length).trim();
      if (oid === "(initial)") {
        status.unborn = true;
        status.oid = null;
      } else {
        status.oid = oid;
      }
      continue;
    }
    if (record.startsWith("# branch.head ")) {
      const head = record.slice("# branch.head ".length).trim();
      if (head === "(detached)") {
        status.detached = true;
        status.branch = null;
      } else {
        status.branch = head;
      }
      continue;
    }
    if (record.startsWith("# branch.upstream ")) {
      status.upstream = record.slice("# branch.upstream ".length).trim() || null;
      continue;
    }
    if (record.startsWith("# branch.ab ")) {
      const match = /\+(\d+) -(\d+)/.exec(record);
      if (match) {
        status.ahead = Number(match[1]);
        status.behind = Number(match[2]);
      }
      continue;
    }
    if (record.startsWith("1 ")) {
      const parts = record.split(" ");
      const xy = parts[1] ?? "..";
      const path = parts.slice(8).join(" ");
      if (!path) continue;
      const index = xy[0] ?? ".";
      const worktree = xy[1] ?? ".";
      status.files.push({
        path,
        index,
        worktree,
        staged: index !== ".",
        unstaged: worktree !== ".",
        untracked: false,
        unmerged: false,
      });
      continue;
    }
    if (record.startsWith("2 ")) {
      const parts = record.split(" ");
      const xy = parts[1] ?? "..";
      const path = parts.slice(9).join(" ");
      const origPath = records[i + 1] ?? "";
      if (origPath) i += 1;
      if (!path) continue;
      const index = xy[0] ?? ".";
      const worktree = xy[1] ?? ".";
      status.files.push({
        path,
        ...(origPath ? { origPath } : {}),
        index,
        worktree,
        staged: index !== ".",
        unstaged: worktree !== ".",
        untracked: false,
        unmerged: false,
      });
      continue;
    }
    if (record.startsWith("u ")) {
      const parts = record.split(" ");
      const xy = parts[1] ?? "UU";
      const path = parts.slice(10).join(" ");
      if (!path) continue;
      status.files.push({
        path,
        index: xy[0] ?? "U",
        worktree: xy[1] ?? "U",
        staged: false,
        unstaged: false,
        untracked: false,
        unmerged: true,
      });
      continue;
    }
    if (record.startsWith("? ")) {
      const path = record.slice(2);
      if (!path) continue;
      status.files.push({
        path,
        index: ".",
        worktree: "?",
        staged: false,
        unstaged: true,
        untracked: true,
        unmerged: false,
      });
    }
  }
  return status;
}

export async function getGitStatus(cwd: string): Promise<GitStatus> {
  try {
    const raw = await invoke<RawGitSnapshot>("git_op", { cwd, action: "status" });
    return parseGitSnapshot(raw, cwd);
  } catch (error) {
    return emptyGitStatus(cwd, error instanceof Error ? error.message : String(error));
  }
}

export async function gitAction(
  cwd: string,
  action: string,
  args: Record<string, unknown> = {},
): Promise<GitActionResult> {
  try {
    return await invoke<GitActionResult>("git_op", { cwd, action, ...args });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      exitCode: null,
      timedOut: false,
      stdout: "",
      stderr: message,
      output: message,
    };
  }
}

export function gitBranchLabel(status: GitStatus | null): string {
  if (!status?.isRepo) return "";
  if (status.detached) return status.oid ? `HEAD ${status.oid.slice(0, 7)}` : "HEAD (detached)";
  return status.branch || (status.unborn ? "unborn branch" : "HEAD");
}

/** Compact human/agent-readable status summary. */
export function formatGitStatus(status: GitStatus): string {
  if (!status.isRepo) return status.error || "This folder is not a Git repository.";
  const lines: string[] = [];
  const aheadBehind = [
    status.ahead > 0 ? `ahead ${status.ahead}` : "",
    status.behind > 0 ? `behind ${status.behind}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  lines.push(
    `Branch: ${gitBranchLabel(status)}` +
      (status.upstream ? ` -> ${status.upstream}` : " (no upstream)") +
      (aheadBehind ? ` (${aheadBehind})` : ""),
  );
  if (status.remotes.length > 0) {
    lines.push(
      `Remotes: ${status.remotes
        .map((remote) => `${remote.name} ${remote.pushUrl || remote.fetchUrl}`)
        .join("; ")}`,
    );
  }
  if (status.files.length === 0) {
    lines.push("Working tree clean — no changes.");
    return lines.join("\n");
  }
  lines.push(`Changed files (${status.files.length}):`);
  for (const file of status.files) {
    const flags = [
      file.staged ? "staged" : "",
      file.unstaged ? (file.untracked ? "untracked" : "unstaged") : "",
      file.unmerged ? "conflict" : "",
    ]
      .filter(Boolean)
      .join(", ");
    const rename = file.origPath ? ` (from ${file.origPath})` : "";
    lines.push(`  ${file.index}${file.worktree} ${file.path}${rename} [${flags}]`);
  }
  return lines.join("\n");
}
