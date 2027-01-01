import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  formatGitStatus,
  gitBranchLabel,
  parseGitSnapshot,
} from "../src/git";
import { normalizeToolArgs } from "../src/agentic";

const require = createRequire(import.meta.url);
const { gitOp } = require("../electron/git.cjs") as {
  gitOp: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

function porcelain(records: string[]): string {
  return [...records, ""].join("\0");
}

describe("parseGitSnapshot", () => {
  it("parses branch metadata, staged/unstaged/renamed/untracked/conflicted files", () => {
    const raw = {
      isRepo: true,
      cwd: "/repo",
      root: "/repo",
      statusRaw: porcelain([
        "# branch.oid abcdef1234567890",
        "# branch.head main",
        "# branch.upstream origin/main",
        "# branch.ab +2 -1",
        "1 M. N... 100644 100644 100644 aaa bbb src/a.ts",
        "1 .M N... 100644 100644 100644 aaa bbb src/b.ts",
        "1 MM N... 100644 100644 100644 aaa bbb src/both.ts",
        "2 R. N... 100644 100644 100644 aaa bbb R100 new name.ts",
        "old name.ts",
        "u UU N... 100644 100644 100644 100644 h1 h2 h3 conflict.ts",
        "? untracked dir/file.txt",
      ]),
      branchesRaw: [
        "main\t*\torigin/main\t[ahead 2, behind 1]",
        "feature\t\t\t[gone]",
      ].join("\n"),
      remotesRaw: [
        "origin\thttps://example.com/repo.git (fetch)",
        "origin\thttps://example.com/repo.git (push)",
      ].join("\n"),
    };
    const status = parseGitSnapshot(raw, "/repo");
    expect(status.isRepo).toBe(true);
    expect(status.branch).toBe("main");
    expect(status.upstream).toBe("origin/main");
    expect(status.ahead).toBe(2);
    expect(status.behind).toBe(1);
    expect(status.branches).toEqual([
      { name: "main", current: true, upstream: "origin/main", ahead: 2, behind: 1, gone: false },
      { name: "feature", current: false, upstream: null, ahead: 0, behind: 0, gone: true },
    ]);
    expect(status.remotes).toEqual([
      {
        name: "origin",
        fetchUrl: "https://example.com/repo.git",
        pushUrl: "https://example.com/repo.git",
      },
    ]);

    const byPath = Object.fromEntries(status.files.map((f) => [f.path, f]));
    expect(byPath["src/a.ts"]).toMatchObject({ staged: true, unstaged: false, index: "M", worktree: "." });
    expect(byPath["src/b.ts"]).toMatchObject({ staged: false, unstaged: true, index: ".", worktree: "M" });
    expect(byPath["src/both.ts"]).toMatchObject({ staged: true, unstaged: true });
    expect(byPath["new name.ts"]).toMatchObject({ staged: true, origPath: "old name.ts", index: "R" });
    expect(byPath["conflict.ts"]).toMatchObject({ unmerged: true, index: "U", worktree: "U" });
    expect(byPath["untracked dir/file.txt"]).toMatchObject({
      untracked: true,
      unstaged: true,
      worktree: "?",
    });

    const summary = formatGitStatus(status);
    expect(summary).toContain("Branch: main -> origin/main (ahead 2, behind 1)");
    expect(summary).toContain("src/a.ts [staged]");
    expect(summary).toContain("untracked dir/file.txt [untracked]");
    expect(summary).toContain("conflict.ts [conflict]");
  });

  it("handles detached and unborn repositories", () => {
    const detached = parseGitSnapshot(
      {
        isRepo: true,
        statusRaw: porcelain(["# branch.oid deadbeef1234", "# branch.head (detached)"]),
      },
      "/repo",
    );
    expect(detached.detached).toBe(true);
    expect(detached.branch).toBeNull();
    expect(gitBranchLabel(detached)).toBe("HEAD deadbee");

    const unborn = parseGitSnapshot(
      {
        isRepo: true,
        statusRaw: porcelain(["# branch.oid (initial)", "# branch.head main"]),
      },
      "/repo",
    );
    expect(unborn.unborn).toBe(true);
    expect(unborn.oid).toBeNull();
    expect(gitBranchLabel(unborn)).toBe("main");
  });

  it("reports non-repositories cleanly", () => {
    const status = parseGitSnapshot({ isRepo: false, error: "not a repository" }, "/tmp");
    expect(status.isRepo).toBe(false);
    expect(status.error).toBe("not a repository");
    expect(formatGitStatus(status)).toBe("not a repository");
  });
});

describe("normalizeToolArgs for git tools", () => {
  it("maps aliases and wraps single paths", () => {
    expect(normalizeToolArgs("git_discard", { path: "src/a.ts" }).paths).toEqual(["src/a.ts"]);
    expect(
      normalizeToolArgs("git_branch", { action: "create", branch_name: "feature/x" }),
    ).toMatchObject({ mode: "create", name: "feature/x" });
    expect(
      normalizeToolArgs("git_remote", { op: "add", remote: "origin", remote_url: "git@x:y.git" }),
    ).toMatchObject({ mode: "add", name: "origin", url: "git@x:y.git" });
  });
});

describe("git backend (electron/git.cjs)", () => {
  const dirs: string[] = [];
  const makeDir = () => {
    const dir = mkdtempSync(join(tmpdir(), "struct-git-test-"));
    dirs.push(dir);
    return dir;
  };

  afterEach(() => {
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("initializes, stages, commits, creates/switches branches and rejects unsafe paths", async () => {
    const dir = makeDir();
    const initial = await gitOp({ cwd: dir, action: "status" });
    expect(initial.isRepo).toBe(false);

    const init = await gitOp({ cwd: dir, action: "init" });
    expect(init.ok).toBe(true);

    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
    execFileSync("git", ["config", "user.name", "Struct Test"], { cwd: dir });
    writeFileSync(join(dir, "hello.txt"), "hello\n");

    const untracked = await gitOp({ cwd: dir, action: "status" });
    const parsed = parseGitSnapshot(untracked as never, dir);
    expect(parsed.isRepo).toBe(true);
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]).toMatchObject({ path: "hello.txt", untracked: true });

    const staged = await gitOp({ cwd: dir, action: "stage", paths: ["hello.txt"] });
    expect(staged.ok).toBe(true);
    const afterStage = parseGitSnapshot((await gitOp({ cwd: dir, action: "status" })) as never, dir);
    expect(afterStage.files[0]).toMatchObject({ staged: true, unstaged: false });

    const unstaged = await gitOp({ cwd: dir, action: "unstage", paths: ["hello.txt"] });
    expect(unstaged.ok).toBe(true);
    const afterUnstage = parseGitSnapshot((await gitOp({ cwd: dir, action: "status" })) as never, dir);
    expect(afterUnstage.files[0]).toMatchObject({ staged: false, unstaged: true });

    const commit = await gitOp({
      cwd: dir,
      action: "commit",
      message: "initial commit",
      stageAll: true,
    });
    expect(commit.ok).toBe(true);
    const committed = parseGitSnapshot((await gitOp({ cwd: dir, action: "status" })) as never, dir);
    expect(committed.files).toHaveLength(0);

    const initialBranch = committed.branch;
    expect(initialBranch).toBeTruthy();
    const branch = await gitOp({ cwd: dir, action: "branch", mode: "create", name: "feature/x" });
    expect(branch.ok).toBe(true);
    const onFeature = parseGitSnapshot((await gitOp({ cwd: dir, action: "status" })) as never, dir);
    expect(onFeature.branch).toBe("feature/x");
    expect(onFeature.branches.map((b) => b.name)).toContain("feature/x");

    const switched = await gitOp({
      cwd: dir,
      action: "branch",
      mode: "switch",
      name: initialBranch as string,
    });
    expect(switched.ok).toBe(true);
    const onMain = parseGitSnapshot((await gitOp({ cwd: dir, action: "status" })) as never, dir);
    expect(onMain.branch).toBe(initialBranch);

    await expect(
      gitOp({ cwd: dir, action: "stage", paths: ["../outside.txt"] }),
    ).rejects.toThrow(/outside the repository/i);
    await expect(
      gitOp({ cwd: dir, action: "branch", mode: "create", name: "-bad" }),
    ).rejects.toThrow(/cannot start with/i);
    await expect(
      gitOp({ cwd: dir, action: "commit", message: "   " }),
    ).rejects.toThrow(/message is required/i);
    await expect(gitOp({ cwd: join(dir, "missing"), action: "status" })).rejects.toThrow();
  });

  it("discards a modified file back to HEAD and removes untracked files", async () => {
    const dir = makeDir();
    await gitOp({ cwd: dir, action: "init" });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
    execFileSync("git", ["config", "user.name", "Struct Test"], { cwd: dir });
    writeFileSync(join(dir, "tracked.txt"), "one\n");
    await gitOp({ cwd: dir, action: "commit", message: "add tracked", stageAll: true });

    writeFileSync(join(dir, "tracked.txt"), "changed\n");
    writeFileSync(join(dir, "new.txt"), "temp\n");
    const discard = await gitOp({ cwd: dir, action: "discard", paths: ["tracked.txt", "new.txt"] });
    expect(discard.ok).toBe(true);

    const after = parseGitSnapshot((await gitOp({ cwd: dir, action: "status" })) as never, dir);
    expect(after.files).toHaveLength(0);

    // Discard requires at least one path and refuses paths outside the repo.
    await expect(gitOp({ cwd: dir, action: "discard", paths: [] })).rejects.toThrow(
      /at least one path/i,
    );
    await expect(
      gitOp({ cwd: dir, action: "discard", paths: ["/etc/passwd"] }),
    ).rejects.toThrow(/outside the repository/i);
  });
});
