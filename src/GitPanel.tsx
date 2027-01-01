/*
 * VS Code-style Source Control panel for the IDE window.
 * Backed by the desktop `git_op` bridge (electron/git.cjs) and the shared
 * parser/presentation helpers in src/git.ts, so the panel and agent git_* tools
 * see the same repository state.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  VscAdd,
  VscArrowDown,
  VscArrowUp,
  VscCheck,
  VscClose,
  VscCloudUpload,
  VscDiff,
  VscDiscard,
  VscGitBranch,
  VscGitCommit,
  VscGitFetch,
  VscGoToFile,
  VscRefresh,
  VscRemove,
  VscRepo,
  VscFiles,
  VscRepoPull,
  VscRepoPush,
  VscSync,
  VscWarning,
} from "react-icons/vsc";
import {
  gitAction,
  gitBranchLabel,
  getGitStatus,
  type GitActionResult,
  type GitFileStatus,
  type GitStatus,
} from "./git";
import { invoke } from "./native";

interface GitPanelProps {
  root: string | null;
  refreshKey?: number;
  onOpenFile: (path: string) => void;
  onStatusChange?: (status: GitStatus | null) => void;
  onShowExplorer: () => void;
  onChanged?: () => void;
}

type Notice = { kind: "ok" | "error"; text: string };
type DiffState = {
  path: string;
  staged: boolean;
  output: string;
  loading: boolean;
};

function fileName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

function fileDir(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 1 ? parts.slice(0, -1).join("/") : "";
}

function repoFilePath(root: string, relPath: string): string {
  const sep = root.includes("\\") && !root.includes("/") ? "\\" : "/";
  return `${root.replace(/[\\/]+$/, "")}${sep}${relPath.replace(/\//g, sep)}`;
}

function statusLetter(file: GitFileStatus, staged: boolean): string {
  const code = staged ? file.index : file.worktree;
  if (file.unmerged) return "!";
  if (code === "?") return "U";
  if (!code || code === ".") return "M";
  return code.toUpperCase();
}

function statusColor(letter: string): string {
  switch (letter) {
    case "A":
    case "U":
      return "#73c991";
    case "D":
      return "#f14c4c";
    case "R":
    case "C":
      return "#a78bfa";
    case "!":
      return "#f14c4c";
    default:
      return "#e2c08d";
  }
}

function summarize(result: GitActionResult): string {
  const out = (result.output || result.stderr || result.stdout || "").trim();
  if (!out) return result.ok ? "Done." : "Git action failed.";
  const lines = out.split(/\r?\n/).filter(Boolean);
  const tail = lines.slice(-6).join("\n");
  return tail.length > 600 ? `${tail.slice(0, 600)}…` : tail;
}

export default function GitPanel({
  root,
  refreshKey = 0,
  onOpenFile,
  onStatusChange,
  onShowExplorer,
  onChanged,
}: GitPanelProps) {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [stagedOpen, setStagedOpen] = useState(true);
  const [changesOpen, setChangesOpen] = useState(true);
  const [conflictsOpen, setConflictsOpen] = useState(true);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [remotesOpen, setRemotesOpen] = useState(false);
  const [remoteName, setRemoteName] = useState("origin");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [diff, setDiff] = useState<DiffState | null>(null);
  const statusRef = useRef<GitStatus | null>(null);
  statusRef.current = status;
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const requestSeqRef = useRef(0);
  const busyRef = useRef<string | null>(null);
  busyRef.current = busy;
  const diffRef = useRef<DiffState | null>(null);
  diffRef.current = diff;

  const refresh = useCallback(
    async (quiet = false) => {
      if (!root) {
        setStatus(null);
        onStatusChangeRef.current?.(null);
        return;
      }
      const seq = ++requestSeqRef.current;
      if (!quiet) setLoading(true);
      try {
        const next = await getGitStatus(root);
        if (seq !== requestSeqRef.current) return;
        setStatus(next);
        onStatusChangeRef.current?.(next);
      } finally {
        if (seq === requestSeqRef.current && !quiet) setLoading(false);
      }
    },
    [root],
  );

  // Reset panel state when the workspace folder changes.
  useEffect(() => {
    setStatus(null);
    onStatusChangeRef.current?.(null);
    setNotice(null);
    setMessage("");
    setBranchMenuOpen(false);
    setDiff(null);
  }, [root]);

  // Refresh on folder change, external refresh requests, focus, and a light poll.
  // (refreshKey changes come from saves/actions — keep notice/message state.)
  useEffect(() => {
    void refresh();
    if (!root) return;
    const timer = window.setInterval(() => {
      if (!busyRef.current && !diffRef.current) void refresh(true);
    }, 5000);
    const onFocus = () => {
      if (!busyRef.current && !diffRef.current) void refresh(true);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [root, refresh, refreshKey]);

  useEffect(() => {
    if (!diff) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDiff(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [diff]);

  const runAction = useCallback(
    async (
      label: string,
      action: string,
      args: Record<string, unknown> = {},
      options: { refreshTree?: boolean; clearMessage?: boolean } = {},
    ): Promise<boolean> => {
      if (!root) return false;
      setBusy(label);
      setNotice(null);
      try {
        const result = await gitAction(root, action, args);
        setNotice({ kind: result.ok ? "ok" : "error", text: summarize(result) });
        if (result.ok && options.clearMessage) setMessage("");
        if (result.ok && options.refreshTree) onChanged?.();
        await refresh(true);
        return result.ok;
      } catch (error) {
        setNotice({
          kind: "error",
          text: error instanceof Error ? error.message : String(error),
        });
        return false;
      } finally {
        setBusy(null);
      }
    },
    [onChanged, refresh, root],
  );

  const openDiff = useCallback(
    async (file: GitFileStatus, staged: boolean) => {
      if (!root) return;
      setDiff({ path: file.path, staged, output: "", loading: true });
      try {
        const result = await gitAction(root, "diff", { staged, path: file.path });
        let output = result.output || "";
        if (!output.trim() && file.untracked && !staged) {
          try {
            const content = await invoke<string>("fs_read_file", {
              path: repoFilePath(root, file.path),
            });
            output =
              content
                .split(/\r?\n/)
                .map((line) => `+${line}`)
                .join("\n") + "\n";
          } catch (error) {
            output = error instanceof Error ? error.message : String(error);
          }
        }
        if (!output.trim()) output = result.ok ? "(no diff)" : result.output || "Failed to load diff.";
        setDiff({ path: file.path, staged, output, loading: false });
      } catch (error) {
        setDiff({
          path: file.path,
          staged,
          output: error instanceof Error ? error.message : String(error),
          loading: false,
        });
      }
    },
    [root],
  );

  const stagedFiles = useMemo(
    () => (status?.files ?? []).filter((f) => f.staged && !f.unmerged),
    [status],
  );
  const conflictFiles = useMemo(
    () => (status?.files ?? []).filter((f) => f.unmerged),
    [status],
  );
  // A staged file with further unstaged edits belongs in both groups.
  const unstagedFiles = useMemo(
    () =>
      (status?.files ?? []).filter(
        (f) => !f.unmerged && (f.unstaged || f.untracked),
      ),
    [status],
  );

  const commit = useCallback(async () => {
    if (!root) return;
    const text = message.trim();
    if (!text) {
      setNotice({ kind: "error", text: "Enter a commit message first." });
      return;
    }
    const hasStaged = stagedFiles.length > 0;
    await runAction("commit", "commit", { message: text, stageAll: !hasStaged }, { clearMessage: true });
  }, [message, root, runAction, stagedFiles.length]);

  const discard = useCallback(
    async (paths: string[]) => {
      if (!root || paths.length === 0) return;
      const label = paths.length === 1 ? paths[0] : `${paths.length} files`;
      if (!window.confirm(`Discard all changes in ${label}? This cannot be undone.`)) return;
      await runAction("discard", "discard", { paths }, { refreshTree: true });
    },
    [root, runAction],
  );

  const createBranch = useCallback(async () => {
    const name = newBranchName.trim();
    if (!name) return;
    const ok = await runAction("branch", "branch", { mode: "create", name }, { refreshTree: true });
    if (ok) {
      setNewBranchName("");
      setBranchMenuOpen(false);
    }
  }, [newBranchName, runAction]);

  const renderFileRow = (file: GitFileStatus, staged: boolean, keyPrefix: string) => {
    const letter = statusLetter(file, staged);
    const name = fileName(file.path);
    const dir = fileDir(file.path);
    return (
      <div
        key={`${keyPrefix}:${file.path}`}
        role="button"
        tabIndex={0}
        onClick={() => void openDiff(file, staged)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            void openDiff(file, staged);
          }
        }}
        className="group flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[12px] transition-colors hover:bg-(--fill-1)"
        title={`${file.path}${file.origPath ? ` (from ${file.origPath})` : ""} — click to view diff`}
      >
        <span
          className="w-3 shrink-0 text-center font-mono text-[11px] font-bold"
          style={{ color: statusColor(letter) }}
        >
          {letter}
        </span>
        <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
          {name}
          {dir && <span className="ml-1 text-[10.5px] text-[var(--text-muted)]">{dir}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <button
            type="button"
            title="Open file"
            onClick={(e) => {
              e.stopPropagation();
              if (root) onOpenFile(repoFilePath(root, file.path));
            }}
            className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
          >
            <VscGoToFile size={14} />
          </button>
          <button
            type="button"
            title="Open diff"
            onClick={(e) => {
              e.stopPropagation();
              void openDiff(file, staged);
            }}
            className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
          >
            <VscDiff size={14} />
          </button>
          {staged ? (
            <button
              type="button"
              title="Unstage changes"
              disabled={Boolean(busy)}
              onClick={(e) => {
                e.stopPropagation();
                void runAction("unstage", "unstage", { paths: [file.path] });
              }}
              className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <VscRemove size={14} />
            </button>
          ) : (
            <>
              <button
                type="button"
                title="Stage changes"
                disabled={Boolean(busy)}
                onClick={(e) => {
                  e.stopPropagation();
                  void runAction("stage", "stage", { paths: [file.path] });
                }}
                className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <VscAdd size={14} />
              </button>
              <button
                type="button"
                title="Discard changes"
                disabled={Boolean(busy)}
                onClick={(e) => {
                  e.stopPropagation();
                  void discard([file.path]);
                }}
                className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-(--fill-2) hover:text-red-400 disabled:opacity-40"
              >
                <VscDiscard size={14} />
              </button>
            </>
          )}
        </span>
      </div>
    );
  };

  const branchLabel = status?.isRepo ? gitBranchLabel(status) : "";
  const hasUpstream = Boolean(status?.upstream);
  const hasRemotes = (status?.remotes.length ?? 0) > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Panel header */}
      <div className="flex shrink-0 items-center gap-1 px-2 py-1.5">
        <button
          type="button"
          onClick={onShowExplorer}
          className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
          title="Show Explorer"
        >
          <VscFiles size={16} />
        </button>
        <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Source Control
        </span>
        <button
          type="button"
          disabled={!root || loading}
          onClick={() => void refresh()}
          className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)] disabled:opacity-35"
          title="Refresh"
        >
          <VscRefresh size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {!root ? (
        <div className="px-3 py-2 text-[12px] leading-relaxed text-[var(--text-muted)]">
          Open a project folder to use Source Control.
        </div>
      ) : !status && loading ? (
        <div className="px-3 py-2 text-[12px] text-[var(--text-muted)]">Loading repository…</div>
      ) : status && !status.isRepo ? (
        <div className="flex flex-col gap-2 px-3 py-2 text-[12px] leading-relaxed text-[var(--text-muted)]">
          <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <VscRepo size={16} />
            <span>This folder is not a Git repository.</span>
          </div>
          {status.error && <p className="break-words text-[11px]">{status.error}</p>}
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void runAction("init", "init", {}, { refreshTree: true })}
            className="w-fit rounded-md bg-(--accent) px-2.5 py-1.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy === "init" ? "Initializing…" : "Initialize Repository"}
          </button>
        </div>
      ) : status?.isRepo ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Branch + remote status */}
          <div className="shrink-0 space-y-1.5 px-2 pb-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setBranchMenuOpen((v) => !v)}
                disabled={Boolean(busy)}
                className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-(--fill-1) px-2 py-1.5 text-left text-[12px] text-[var(--text-primary)] transition-colors hover:bg-(--fill-2) disabled:opacity-50"
                title="Switch or create branch"
              >
                <VscGitBranch size={14} className="shrink-0 text-[var(--text-secondary)]" />
                <span className="min-w-0 flex-1 truncate font-medium">{branchLabel || "HEAD"}</span>
                {status.unborn && <span className="text-[10px] text-[var(--text-muted)]">unborn</span>}
                {status.ahead > 0 && (
                  <span className="flex items-center text-[10.5px] text-[var(--text-secondary)]" title={`${status.ahead} ahead`}>
                    <VscArrowUp size={11} />
                    {status.ahead}
                  </span>
                )}
                {status.behind > 0 && (
                  <span className="flex items-center text-[10.5px] text-[var(--text-secondary)]" title={`${status.behind} behind`}>
                    <VscArrowDown size={11} />
                    {status.behind}
                  </span>
                )}
              </button>
              {!hasUpstream && !status.detached && status.branch ? (
                <button
                  type="button"
                  disabled={Boolean(busy) || !hasRemotes}
                  onClick={() => void runAction("publish", "publish", {}, { refreshTree: true })}
                  className="flex shrink-0 items-center gap-1 rounded-md bg-(--accent) px-2 py-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                  title={hasRemotes ? "Publish branch to remote" : "Add a remote before publishing"}
                >
                  <VscCloudUpload size={13} />
                  <span>{busy === "publish" ? "Publishing…" : "Publish"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(busy) || status.detached || !status.branch}
                  onClick={() => void runAction("sync", "sync", {}, { refreshTree: true })}
                  className="flex shrink-0 items-center gap-1 rounded-md bg-(--accent) px-2 py-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                  title={status.upstream ? "Pull and push changes" : "Sync changes"}
                >
                  <VscSync size={13} />
                  <span>{busy === "sync" ? "Syncing…" : "Sync Changes"}</span>
                </button>
              )}
            </div>

            {hasUpstream && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={Boolean(busy) || status.detached || !status.branch}
                  onClick={() => void runAction("pull", "pull", {}, { refreshTree: true })}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-(--border) px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="Pull from upstream"
                >
                  <VscRepoPull size={13} />
                  <span>Pull{status.behind > 0 ? ` ${status.behind}` : ""}</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy) || status.detached || !status.branch}
                  onClick={() => void runAction("push", "push", {}, { refreshTree: true })}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-(--border) px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="Push to upstream"
                >
                  <VscRepoPush size={13} />
                  <span>Push{status.ahead > 0 ? ` ${status.ahead}` : ""}</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void runAction("fetch", "fetch")}
                  className="flex items-center justify-center rounded-md border border-(--border) p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="Fetch from all remotes"
                >
                  <VscGitFetch size={13} className={busy === "fetch" ? "animate-spin" : ""} />
                </button>
              </div>
            )}

            {status.upstream && (
              <div className="truncate px-1 font-mono text-[10px] text-[var(--text-muted)]" title={status.upstream}>
                ↑{status.ahead} ↓{status.behind} · {status.upstream}
              </div>
            )}
          </div>

          {/* Branch picker */}
          {branchMenuOpen && (
            <div className="mx-2 mb-2 shrink-0 rounded-md border border-(--border) bg-[var(--bg-panel,var(--bg-base))] p-1.5">
              <div className="mb-1 flex items-center gap-1">
                <input
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void createBranch();
                    else if (e.key === "Escape") setBranchMenuOpen(false);
                  }}
                  placeholder="New branch name..."
                  className="min-w-0 flex-1 rounded bg-(--fill-1) px-1.5 py-1 text-[11.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="button"
                  disabled={!newBranchName.trim() || Boolean(busy)}
                  onClick={() => void createBranch()}
                  className="rounded bg-(--accent) px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40"
                  title="Create branch and switch to it"
                >
                  Create
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto">
                {status.branches.length === 0 && (
                  <div className="px-1.5 py-1 text-[11px] text-[var(--text-muted)]">No branches yet</div>
                )}
                {status.branches.map((branch) => (
                  <div
                    key={branch.name}
                    className={`group flex items-center gap-1 rounded px-1.5 py-1 text-[11.5px] ${
                      branch.current ? "bg-(--fill-1) text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-(--fill-1)"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={Boolean(busy) || branch.current}
                      onClick={() => {
                        void runAction("branch", "branch", { mode: "switch", name: branch.name }, { refreshTree: true }).then((ok) => {
                          if (ok) setBranchMenuOpen(false);
                        });
                      }}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
                      title={branch.upstream ? `${branch.name} → ${branch.upstream}` : branch.name}
                    >
                      {branch.current ? <VscCheck size={13} className="shrink-0 text-(--accent)" /> : <span className="w-[13px] shrink-0" />}
                      <span className="truncate">{branch.name}</span>
                    </button>
                    {!branch.current && (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        title={`Delete branch ${branch.name}`}
                        onClick={() => {
                          if (!window.confirm(`Delete branch "${branch.name}"?`)) return;
                          void runAction("branch", "branch", { mode: "delete", name: branch.name });
                        }}
                        className="rounded p-0.5 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-(--fill-2) hover:text-red-400 group-hover:opacity-100"
                      >
                        <VscClose size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Commit box */}
          <div className="shrink-0 px-2 pb-2">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void commit();
                }
              }}
              placeholder="Message (Ctrl+Enter to commit)"
              rows={2}
              className="w-full resize-none rounded-md border border-(--border) bg-(--fill-1) px-2 py-1.5 text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-(--accent)"
            />
            <div className="mt-1.5 flex items-center gap-1.5">
              <button
                type="button"
                disabled={Boolean(busy) || (!message.trim() || status.files.length === 0)}
                onClick={() => void commit()}
                className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md bg-(--accent) px-2 py-1.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                title={stagedFiles.length > 0 ? "Commit staged changes" : "Stage all changes and commit"}
              >
                <VscGitCommit size={14} />
                <span className="truncate">
                  {busy === "commit"
                    ? "Committing…"
                    : stagedFiles.length > 0
                      ? `Commit (${stagedFiles.length} staged)`
                      : status.files.length > 0
                        ? "Commit All"
                        : "Commit"}
                </span>
              </button>
              {stagedFiles.length === 0 && status.files.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void runAction("stage", "stage", {})}
                  className="shrink-0 rounded-md border border-(--border) px-2 py-1.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)] disabled:opacity-40"
                  title="Stage all changes"
                >
                  Stage All
                </button>
              )}
            </div>
          </div>

          {/* Notice */}
          {notice && (
            <div
              className={`mx-2 mb-2 max-h-24 shrink-0 overflow-y-auto whitespace-pre-wrap break-words rounded-md px-2 py-1.5 text-[10.5px] ${
                notice.kind === "ok"
                  ? "bg-emerald-950/50 text-emerald-200"
                  : "bg-red-950/60 text-red-200"
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Changes list */}
          <div className="min-h-0 flex-1 overflow-y-auto pb-2">
            {status.files.length === 0 ? (
              <div className="flex items-center gap-1.5 px-3 py-3 text-[11.5px] text-[var(--text-muted)]">
                <VscCheck size={14} className="text-emerald-400" />
                <span>No changes</span>
              </div>
            ) : (
              <>
                {conflictFiles.length > 0 && (
                  <div>
                    <div className="flex items-center gap-1 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setConflictsOpen((v) => !v)}
                        className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10.5px] font-semibold uppercase tracking-wide text-red-300"
                      >
                        <VscWarning size={12} />
                        <span className="truncate">Merge Changes</span>
                        <span className="rounded-full bg-(--fill-1) px-1.5 text-[10px] text-[var(--text-secondary)]">
                          {conflictFiles.length}
                        </span>
                      </button>
                    </div>
                    {conflictsOpen && conflictFiles.map((f) => renderFileRow(f, false, "conflict"))}
                  </div>
                )}

                {stagedFiles.length > 0 && (
                  <div>
                    <div className="group flex items-center gap-1 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setStagedOpen((v) => !v)}
                        className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                      >
                        <span className="w-3 text-center">{stagedOpen ? "▾" : "▸"}</span>
                        <span className="truncate">Staged Changes</span>
                        <span className="rounded-full bg-(--fill-1) px-1.5 text-[10px] text-[var(--text-secondary)]">
                          {stagedFiles.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        title="Unstage all changes"
                        onClick={() => void runAction("unstage", "unstage", {})}
                        className="rounded p-0.5 text-[var(--text-secondary)] opacity-0 transition-opacity hover:bg-(--fill-1) hover:text-[var(--text-primary)] group-hover:opacity-100 disabled:opacity-30"
                      >
                        <VscRemove size={13} />
                      </button>
                    </div>
                    {stagedOpen && stagedFiles.map((f) => renderFileRow(f, true, "staged"))}
                  </div>
                )}

                {unstagedFiles.length > 0 && (
                  <div>
                    <div className="group flex items-center gap-1 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setChangesOpen((v) => !v)}
                        className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                      >
                        <span className="w-3 text-center">{changesOpen ? "▾" : "▸"}</span>
                        <span className="truncate">Changes</span>
                        <span className="rounded-full bg-(--fill-1) px-1.5 text-[10px] text-[var(--text-secondary)]">
                          {unstagedFiles.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        title="Stage all changes"
                        onClick={() => void runAction("stage", "stage", {})}
                        className="rounded p-0.5 text-[var(--text-secondary)] opacity-0 transition-opacity hover:bg-(--fill-1) hover:text-[var(--text-primary)] group-hover:opacity-100 disabled:opacity-30"
                      >
                        <VscAdd size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        title="Discard all changes"
                        onClick={() => void discard(unstagedFiles.map((f) => f.path))}
                        className="rounded p-0.5 text-[var(--text-secondary)] opacity-0 transition-opacity hover:bg-(--fill-1) hover:text-red-400 group-hover:opacity-100 disabled:opacity-30"
                      >
                        <VscDiscard size={13} />
                      </button>
                    </div>
                    {changesOpen && unstagedFiles.map((f) => renderFileRow(f, false, "changes"))}
                  </div>
                )}
              </>
            )}

            {/* Remotes */}
            <div className="mt-2 border-t border-(--border) pt-1.5">
              <button
                type="button"
                onClick={() => setRemotesOpen((v) => !v)}
                className="flex w-full items-center gap-1 px-2 py-1 text-left text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                <span className="w-3 text-center">{remotesOpen ? "▾" : "▸"}</span>
                <span>Remotes</span>
                <span className="rounded-full bg-(--fill-1) px-1.5 text-[10px]">{status.remotes.length}</span>
              </button>
              {remotesOpen && (
                <div className="space-y-1 px-2 pb-1">
                  {status.remotes.length === 0 ? (
                    <p className="px-1 text-[10.5px] text-[var(--text-muted)]">
                      No remote configured. Add one below, then Publish.
                    </p>
                  ) : (
                    status.remotes.map((remote) => (
                      <div key={remote.name} className="rounded bg-(--fill-1) px-1.5 py-1 text-[10.5px]">
                        <div className="font-medium text-[var(--text-primary)]">{remote.name}</div>
                        <div className="truncate font-mono text-[10px] text-[var(--text-muted)]" title={remote.pushUrl || remote.fetchUrl}>
                          {remote.pushUrl || remote.fetchUrl}
                        </div>
                      </div>
                    ))
                  )}
                  <div className="flex items-center gap-1 pt-0.5">
                    <input
                      type="text"
                      value={remoteName}
                      onChange={(e) => setRemoteName(e.target.value)}
                      placeholder="origin"
                      className="w-16 shrink-0 rounded bg-(--fill-1) px-1.5 py-1 text-[11px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                    />
                    <input
                      type="text"
                      value={remoteUrl}
                      onChange={(e) => setRemoteUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && remoteUrl.trim() && remoteName.trim()) {
                          void runAction(
                            "remote",
                            "remote",
                            { mode: "add", name: remoteName.trim(), url: remoteUrl.trim() },
                          ).then((ok) => {
                            if (ok) setRemoteUrl("");
                          });
                        }
                      }}
                      placeholder="https://github.com/user/repo.git"
                      className="min-w-0 flex-1 rounded bg-(--fill-1) px-1.5 py-1 text-[11px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busy) || !remoteUrl.trim() || !remoteName.trim()}
                      onClick={() => {
                        void runAction("remote", "remote", {
                          mode: "add",
                          name: remoteName.trim(),
                          url: remoteUrl.trim(),
                        }).then((ok) => {
                          if (ok) setRemoteUrl("");
                        });
                      }}
                      className="rounded bg-(--accent) px-1.5 py-1 text-[10.5px] font-medium text-white disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Diff viewer overlay */}
      {diff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
          role="dialog"
          aria-label={`Diff for ${diff.path}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDiff(null);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-(--border) bg-[var(--bg-base)] shadow-2xl">
            <div className="flex shrink-0 items-center gap-2 border-b border-(--border) px-3 py-2">
              <VscDiff size={15} className="shrink-0 text-[var(--text-secondary)]" />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--text-primary)]">
                {diff.path}
                <span className="ml-2 rounded bg-(--fill-1) px-1.5 py-0.5 text-[10px] font-normal text-[var(--text-muted)]">
                  {diff.staged ? "Staged" : "Working Tree"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  if (root) onOpenFile(repoFilePath(root, diff.path));
                  setDiff(null);
                }}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
                title="Open file in editor"
              >
                <VscGoToFile size={13} />
                Open File
              </button>
              <button
                type="button"
                onClick={() => setDiff(null)}
                className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
                title="Close diff (Esc)"
              >
                <VscClose size={15} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-[11.5px] leading-5">
              {diff.loading ? (
                <div className="px-2 py-3 text-[var(--text-muted)]">Loading diff…</div>
              ) : (
                diff.output.split("\n").map((line, idx) => {
                  const isAdd = line.startsWith("+") && !line.startsWith("+++");
                  const isDel = line.startsWith("-") && !line.startsWith("---");
                  const isHunk = line.startsWith("@@");
                  const isMeta = line.startsWith("diff --git") || line.startsWith("index ") || line.startsWith("---") || line.startsWith("+++");
                  return (
                    <div
                      key={`${idx}-${line.slice(0, 16)}`}
                      className={`whitespace-pre px-2 ${
                        isAdd
                          ? "bg-emerald-500/10 text-emerald-300"
                          : isDel
                            ? "bg-red-500/10 text-red-300"
                            : isHunk
                              ? "text-sky-300"
                              : isMeta
                                ? "text-[var(--text-muted)]"
                                : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {line || " "}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
