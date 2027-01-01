import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  clearToolCache,
  executeTool,
  getUncoveredRanges,
  mergeCoveredRanges,
  mergeOverlappingReadRanges,
  normalizeToolArgs,
  sliceLineRange,
  toolCallSignature,
  validateToolArgs,
} from "../src/agentic";
import { generateProjectMap, getProjectContext, invalidateProjectMap } from "../src/projectIndex";

interface MockFile {
  content: string;
  modified: number;
}

function createFsMock() {
  const files = new Map<string, MockFile>();
  const dirs = new Set<string>(["/workspace"]);
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  let clock = 1_700_000_000;

  const bump = () => ++clock;
  const parentOf = (p: string) => p.replace(/\/[^/]+\/?$/, "") || "/";
  const ensureParents = (p: string) => {
    let cur = parentOf(p);
    while (cur && cur !== "/") {
      dirs.add(cur);
      cur = parentOf(cur);
    }
  };

  const statOf = (path: string) => {
    const file = files.get(path);
    if (file) {
      return {
        path,
        isDir: false,
        size: new TextEncoder().encode(file.content).length,
        modified: file.modified,
      };
    }
    if (dirs.has(path)) {
      return { path, isDir: true, size: null, modified: 1 };
    }
    throw new Error(`Failed to stat: ENOENT ${path}`);
  };

  const invoke = vi.fn(async (cmd: string, args: Record<string, unknown> = {}) => {
    calls.push({ cmd, args: { ...args } });
    switch (cmd) {
      case "fs_stat":
        return statOf(String(args.path));
      case "fs_read_file": {
        const p = String(args.path);
        const f = files.get(p);
        if (!f) throw new Error(`Failed to read ${p}: ENOENT`);
        return f.content;
      }
      case "fs_write_file": {
        const p = String(args.path);
        ensureParents(p);
        files.set(p, { content: String(args.content ?? ""), modified: bump() });
        return true;
      }
      case "fs_append_file": {
        const p = String(args.path);
        ensureParents(p);
        const prev = files.get(p)?.content ?? "";
        files.set(p, { content: prev + String(args.content ?? ""), modified: bump() });
        return true;
      }
      case "fs_delete_file": {
        const p = String(args.path);
        if (!files.has(p)) throw new Error(`Failed to delete ${p}: ENOENT`);
        files.delete(p);
        return true;
      }
      case "fs_delete_dir": {
        const p = String(args.path);
        if (!dirs.has(p)) throw new Error(`Failed to delete ${p}: ENOENT`);
        dirs.delete(p);
        for (const key of [...files.keys()]) {
          if (key.startsWith(p + "/")) files.delete(key);
        }
        for (const key of [...dirs]) {
          if (key.startsWith(p + "/")) dirs.delete(key);
        }
        return true;
      }
      case "fs_create_dir": {
        const p = String(args.path);
        ensureParents(p);
        dirs.add(p);
        return true;
      }
      case "fs_copy_file": {
        const from = String(args.path);
        const to = String(args.newPath ?? args.new_path);
        const f = files.get(from);
        if (!f) throw new Error(`Failed to copy ${from}: ENOENT`);
        ensureParents(to);
        files.set(to, { content: f.content, modified: bump() });
        return true;
      }
      case "fs_rename": {
        const from = String(args.path);
        const to = String(args.newPath ?? args.new_path);
        const f = files.get(from);
        if (!f) throw new Error(`Failed to rename ${from}: ENOENT`);
        ensureParents(to);
        files.delete(from);
        files.set(to, { content: f.content, modified: bump() });
        return true;
      }
      case "fs_list_dir": {
        const dir = String(args.path).replace(/\/+$/, "") || "/";
        if (!dirs.has(dir)) throw new Error(`Failed to list: ENOENT ${dir}`);
        const children = new Map<string, { name: string; path: string; is_dir: boolean; size: number | null }>();
        for (const d of dirs) {
          if (d === dir) continue;
          if (parentOf(d) === dir) children.set(d, { name: d.split("/").pop() ?? d, path: d, is_dir: true, size: null });
        }
        for (const [f, meta] of files) {
          if (parentOf(f) === dir) {
            children.set(f, { name: f.split("/").pop() ?? f, path: f, is_dir: false, size: meta.content.length });
          }
        }
        return [...children.values()];
      }
      case "fs_search_files": {
        const dir = String(args.path);
        const pattern = String(args.pattern ?? "").toLowerCase();
        const hits: string[] = [];
        for (const [f, meta] of files) {
          if (f !== dir && !f.startsWith(dir + "/")) continue;
          if (args.content === true) {
            meta.content.split("\n").forEach((line, i) => {
              if (line.toLowerCase().includes(pattern)) hits.push(`${f}:${i + 1}: ${line.trim()}`);
            });
          } else if (f.toLowerCase().includes(pattern)) {
            hits.push(f);
          }
        }
        return hits;
      }
      default:
        throw new Error(`Unexpected native command: ${cmd}`);
    }
  });

  return { files, dirs, calls, invoke };
}

let fsMock: ReturnType<typeof createFsMock>;

beforeEach(() => {
  fsMock = createFsMock();
  (window as unknown as { neoDesktop?: unknown }).neoDesktop = { invoke: fsMock.invoke };
  clearToolCache();
  invalidateProjectMap();
});

afterEach(() => {
  clearToolCache();
  invalidateProjectMap();
  delete (window as unknown as { neoDesktop?: unknown }).neoDesktop;
});

describe("normalizeToolArgs", () => {
  it("maps common path/schema aliases and coerces scalar types", () => {
    expect(normalizeToolArgs("read_file", { file_path: "src/a.ts" })).toMatchObject({
      path: "src/a.ts",
    });
    expect(
      normalizeToolArgs("read_file_range", {
        file: "a.ts",
        range: "12-20",
      }),
    ).toMatchObject({ path: "a.ts", start_line: 12, end_line: 20 });
    expect(
      normalizeToolArgs("read_file_range", { path: "a.ts", start: "3", end: "9" }),
    ).toMatchObject({ start_line: 3, end_line: 9 });
  });

  it("normalizes content and replace aliases (including structured blobs)", () => {
    expect(normalizeToolArgs("write_file", { path: "a.ts", contents: ["x", "y"] })).toMatchObject({
      content: "x\ny",
    });
    expect(
      normalizeToolArgs("replace_in_file", {
        file_path: "a.ts",
        old_string: "a",
        new_string: "b",
        replace_all: "true",
      }),
    ).toMatchObject({ path: "a.ts", search: "a", replace: "b", all: true });
    expect(normalizeToolArgs("write_file", { path: "a.ts", text: { a: 1 } }).content).toContain(
      '"a": 1',
    );
  });

  it("normalizes search/command/git/web aliases and booleans", () => {
    expect(
      normalizeToolArgs("search_files", {
        directory: "src",
        query: "needle",
        content: "yes",
      }),
    ).toMatchObject({ path: "src", pattern: "needle", content: true });
    expect(
      normalizeToolArgs("run_command", {
        cmd: "npm test",
        workdir: "sub",
        timeout: "45",
        run_in_background: "false",
      }),
    ).toMatchObject({ command: "npm test", cwd: "sub", timeout_secs: 45, background: false });
    expect(normalizeToolArgs("web_search", { q: "struct news" }).query).toBe("struct news");
    expect(normalizeToolArgs("rename", { file: "a", dest: "b" })).toMatchObject({
      path: "a",
      new_path: "b",
    });
    expect(normalizeToolArgs("git_commit", { msg: "fix" }).message).toBe("fix");
  });
});

describe("validateToolArgs", () => {
  it("rejects missing required fields and bad types", () => {
    expect(validateToolArgs("write_file", { path: "a.ts" })).toMatch(/content/);
    expect(validateToolArgs("read_file", { path: "a.ts", bogus: 1 })).toBeNull();
    expect(validateToolArgs("read_file_range", { path: "a.ts", start_line: 5, end_line: 2 })).toMatch(
      /end_line/,
    );
    expect(validateToolArgs("read_file_range", { path: "a.ts", start_line: 0 })).toMatch(
      /start_line/,
    );
    expect(validateToolArgs("run_command", { command: "ls", timeout_secs: 5000 })).toMatch(
      /timeout_secs/,
    );
    expect(validateToolArgs("rename", { path: "a", new_path: "a" })).toMatch(/different/);
    expect(validateToolArgs("replace_in_file", { path: "a", search: "", replace: "b" })).toMatch(
      /non-empty/,
    );
  });
});

describe("sliceLineRange", () => {
  const content = "one\ntwo\nthree\nfour";

  it("returns requested ranges and handles EOF end", () => {
    expect(sliceLineRange(content, 2, 3)).toMatchObject({ ok: true, output: "two\nthree", total: 4 });
    expect(sliceLineRange(content, 3, 0)).toMatchObject({ ok: true, output: "three\nfour" });
    const clamped = sliceLineRange(content, 1, 99);
    expect(clamped.ok).toBe(true);
    expect(clamped.output).toContain("one\ntwo\nthree\nfour");
    expect(clamped.output).toContain("exceeds EOF");
  });

  it("rejects out-of-range starts and reversed ranges with actionable errors", () => {
    expect(sliceLineRange(content, 9, 10)).toMatchObject({ ok: false });
    expect(sliceLineRange(content, 9, 10).error).toMatch(/past EOF.*only 4 line/);
    expect(sliceLineRange(content, 0, 2).error).toMatch(/start_line/);
    expect(sliceLineRange(content, 3, 2).error).toMatch(/end_line \(2\) must be >= start_line \(3\)/);
  });
});

describe("toolCallSignature", () => {
  it("collapses aliases, relative paths and absolute paths to one identity", () => {
    const a = toolCallSignature("read_file", { file_path: "src/a.ts" }, "/workspace");
    const b = toolCallSignature("read_file", { path: "/workspace/src/a.ts" }, "/workspace");
    const c = toolCallSignature("read_file", { path: "./src/../src/a.ts" }, "/workspace");
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it("normalizes UNC paths and Windows drive casing", () => {
    const unc1 = toolCallSignature("read_file", { path: "\\\\Server\\Share\\dir\\..\\a.ts" }, "C:\\work");
    const unc2 = toolCallSignature("read_file", { path: "//Server/Share/a.ts" }, "C:\\work");
    expect(unc1).toBe(unc2);
    const win1 = toolCallSignature("read_file", { path: "c:\\Work\\src\\a.ts" }, "C:\\work");
    const win2 = toolCallSignature("read_file", { path: "C:/Work/src/a.ts" }, "C:\\work");
    expect(win1).toBe(win2);
  });

  it("distinguishes ranges and normalizes pair/search command noise", () => {
    const r1 = toolCallSignature("read_file_range", { path: "a.ts", start_line: 1, end_line: 10 }, "/workspace");
    const r2 = toolCallSignature("read_file_range", { path: "a.ts", start_line: 1, end_line: 11 }, "/workspace");
    expect(r1).not.toBe(r2);
    expect(
      toolCallSignature("search_files", { path: "src", pattern: "  Foo  ", content: true }, "/workspace"),
    ).toBe(
      toolCallSignature("search_files", { path: "/workspace/src", query: "foo", content: "true" }, "/workspace"),
    );
    expect(toolCallSignature("run_command", { command: " npm test " }, "/workspace")).toBe(
      toolCallSignature("run_command", { cmd: "npm test" }, "/workspace"),
    );
  });
});

describe("executeTool verification and cache", () => {
  it("dedupes equivalent read calls and revalidates stale cache entries", async () => {
    fsMock.files.set("/workspace/a.ts", { content: "line1\nline2", modified: 10 });
    const first = await executeTool("read_file", { file_path: "a.ts" }, "/workspace");
    const second = await executeTool("read_file", { path: "/workspace/a.ts" }, "/workspace");
    expect(first.ok).toBe(true);
    expect(second.output).toBe(first.output);
    const reads = fsMock.calls.filter((c) => c.cmd === "fs_read_file").length;
    expect(reads).toBe(1);

    // Change the file outside the tool: stat validation must reject the cache.
    fsMock.files.set("/workspace/a.ts", { content: "changed-content", modified: 11 });
    const third = await executeTool("read_file", { path: "a.ts" }, "/workspace");
    expect(third.output).toBe("changed-content");
    expect(fsMock.calls.filter((c) => c.cmd === "fs_read_file").length).toBe(2);
  });

  it("rejects invalid calls before executing native I/O", async () => {
    const res = await executeTool("write_file", { path: "a.ts" }, "/workspace");
    expect(res.ok).toBe(false);
    expect(res.output).toMatch(/Missing required argument.*content/);
    expect(fsMock.calls.filter((c) => c.cmd === "fs_write_file")).toHaveLength(0);
  });

  it("verifies writes/deletes/renames and invalidates the read cache", async () => {
    const written = await executeTool("write_file", { path: "a.ts", content: "hello" }, "/workspace");
    expect(written.ok).toBe(true);
    expect(written.output).toMatch(/verified on disk/);
    const read1 = await executeTool("read_file", { path: "a.ts" }, "/workspace");
    expect(read1.output).toBe("hello");

    // A mutation must clear cached reads so later reads see new content.
    const replaced = await executeTool(
      "replace_in_file",
      { path: "a.ts", search: "hello", replace: "world" },
      "/workspace",
    );
    expect(replaced.ok).toBe(true);
    const read2 = await executeTool("read_file", { path: "a.ts" }, "/workspace");
    expect(read2.output).toBe("world");

    const copied = await executeTool("copy_file", { path: "a.ts", destination: "b.ts" }, "/workspace");
    expect(copied.ok).toBe(true);
    expect(fsMock.files.get("/workspace/b.ts")?.content).toBe("world");

    const renamed = await executeTool("rename", { file: "b.ts", newPath: "c.ts" }, "/workspace");
    expect(renamed.ok).toBe(true);
    expect(fsMock.files.has("/workspace/b.ts")).toBe(false);
    expect(fsMock.files.get("/workspace/c.ts")?.content).toBe("world");

    const deleted = await executeTool("delete_file", { path: "c.ts" }, "/workspace");
    expect(deleted.ok).toBe(true);
    expect(fsMock.files.has("/workspace/c.ts")).toBe(false);
  });

  it("reports a failed post-condition when disk content disagrees with a write", async () => {
    fsMock.files.set("/workspace/a.ts", { content: "short", modified: 1 });
    const originalWrite = fsMock.invoke.getMockImplementation();
    fsMock.invoke.mockImplementation(async (cmd: string, args: Record<string, unknown> = {}) => {
      if (cmd === "fs_write_file") return true; // pretend success without writing
      return originalWrite!(cmd, args);
    });
    const res = await executeTool("write_file", { path: "a.ts", content: "a much longer content" }, "/workspace");
    expect(res.ok).toBe(false);
    expect(res.output).toMatch(/Verification failed/);
  });

  it("never re-reads lines already covered by an earlier range read", async () => {
    const content = Array.from({ length: 30 }, (_, i) => `L${i + 1}`).join("\n");
    fsMock.files.set("/workspace/a.ts", { content, modified: 10 });

    const first = await executeTool(
      "read_file_range",
      { path: "a.ts", start_line: 10, end_line: 20 },
      "/workspace",
    );
    expect(first.ok).toBe(true);
    expect(first.output).toContain("L10");
    expect(fsMock.calls.filter((c) => c.cmd === "fs_read_file")).toHaveLength(1);

    // Overlapping nudge (the MediaEditor loop): only 21-25 are new.
    const overlap = await executeTool(
      "read_file_range",
      { path: "/workspace/a.ts", start_line: 15, end_line: 25 },
      "/workspace",
    );
    expect(overlap.ok).toBe(true);
    expect(overlap.output).toContain("21-25");
    expect(overlap.output).toContain("L25");
    expect(overlap.output).toContain("L15");
    expect(fsMock.calls.filter((c) => c.cmd === "fs_read_file")).toHaveLength(2);

    // Fully covered range: served from memory, zero file reads.
    const covered = await executeTool(
      "read_file_range",
      { path: "a.ts", start_line: 12, end_line: 18 },
      "/workspace",
    );
    expect(covered.ok).toBe(true);
    expect(covered.cached).toBe(true);
    expect(covered.output).toContain("already read");
    expect(covered.output).toContain("L12");
    expect(fsMock.calls.filter((c) => c.cmd === "fs_read_file")).toHaveLength(2);

    // External change invalidates coverage via stat validation.
    fsMock.files.set("/workspace/a.ts", {
      content: content.replace("L12", "CHANGED12"),
      modified: 11,
    });
    const fresh = await executeTool(
      "read_file_range",
      { path: "a.ts", start_line: 12, end_line: 18 },
      "/workspace",
    );
    expect(fresh.output).toContain("CHANGED12");
    expect(fresh.output).not.toContain("already read");
  });

  it("clears read coverage when a tool mutates the file", async () => {
    fsMock.files.set("/workspace/a.ts", { content: "one\ntwo\nthree", modified: 10 });
    const first = await executeTool(
      "read_file_range",
      { path: "a.ts", start_line: 1, end_line: 3 },
      "/workspace",
    );
    expect(first.output).toContain("one");
    await executeTool("write_file", { path: "a.ts", content: "alpha\nbeta\ngamma" }, "/workspace");
    const reread = await executeTool(
      "read_file_range",
      { path: "a.ts", start_line: 1, end_line: 3 },
      "/workspace",
    );
    expect(reread.output).toContain("alpha");
    expect(reread.output).not.toContain("already read");
  });

  it("merges overlapping ranges in one batch and computes uncovered ranges", () => {
    expect(
      getUncoveredRanges([{ start: 10, end: 20 }, { start: 30, end: 35 }], 15, 40),
    ).toEqual([
      { start: 21, end: 29 },
      { start: 36, end: 40 },
    ]);
    expect(getUncoveredRanges([{ start: 1, end: 5 }], 1, Infinity)).toEqual([
      { start: 6, end: Infinity },
    ]);
    expect(mergeCoveredRanges([{ start: 5, end: 9 }, { start: 1, end: 6 }])).toEqual([
      { start: 1, end: 9 },
    ]);

    const calls = [
      { name: "read_file_range", arguments: { path: "/w/a.ts", start_line: 2568, end_line: 2605 } },
      { name: "list_dir", arguments: { path: "/w" } },
      { name: "read_file_range", arguments: { path: "a.ts", start_line: 2565, end_line: 2620 } },
      { name: "read_file_range", arguments: { path: "/w/b.ts", start_line: 1, end_line: 10 } },
      { name: "read_file_range", arguments: { path: "/w/a.ts", start_line: 3000, end_line: 3010 } },
    ];
    const merged = mergeOverlappingReadRanges(calls, "/w");
    expect(merged).toHaveLength(4);
    expect(merged[0].arguments).toMatchObject({ start_line: 2565, end_line: 2620 });
    expect(merged[1].name).toBe("list_dir");
    expect(merged[3].arguments).toMatchObject({ start_line: 3000 });
  });

  it("searches inside a file when search_files receives a file path", async () => {
    fsMock.files.set("/workspace/a.ts", {
      content: "const x = 1;\nconst video = 'yes';\n",
      modified: 5,
    });
    const res = await executeTool(
      "search_files",
      { path: "a.ts", pattern: "video", content: true },
      "/workspace",
    );
    expect(res.ok).toBe(true);
    expect(res.output).toContain("/workspace/a.ts:2:");
    expect(res.output).toContain("const video");
    expect(res.data).toMatchObject({ isFile: true, matches: 1 });
    expect(fsMock.calls.some((c) => c.cmd === "fs_search_files")).toBe(false);
  });
});

describe("projectIndex recursive map and invalidation", () => {
  it("builds a recursive bounded map with symbols and caches until invalidated", async () => {
    fsMock.dirs.add("/workspace/src");
    fsMock.dirs.add("/workspace/src/components");
    fsMock.dirs.add("/workspace/node_modules");
    fsMock.files.set("/workspace/src/index.ts", {
      content: "export function main() {}\nexport interface Config { x: number }\n",
      modified: 2,
    });
    fsMock.files.set("/workspace/src/components/View.tsx", {
      content: "export default function View() { return null; }\n",
      modified: 2,
    });

    const map = await generateProjectMap("/workspace");
    expect(map.nodes.some((n) => n.name === "src" && n.type === "directory")).toBe(true);
    const src = map.nodes.find((n) => n.name === "src");
    expect(src?.children?.some((c) => c.name === "components" && c.children?.[0]?.name === "View.tsx")).toBe(true);
    expect(src?.children?.some((c) => c.name === "index.ts" && c.symbols?.includes("main"))).toBe(true);
    expect(map.nodes.some((n) => n.name === "node_modules")).toBe(false);

    const context1 = await getProjectContext("/workspace");
    expect(context1).toContain("PROJECT ARCHITECTURE MAP");
    expect(context1).toContain("src/index.ts");
    expect(context1).toContain("main");
    const listCallsAfterFirst = fsMock.calls.filter((c) => c.cmd === "fs_list_dir").length;
    expect(listCallsAfterFirst).toBeGreaterThan(0);

    const context2 = await getProjectContext("/workspace");
    expect(context2).toBe(context1);
    expect(fsMock.calls.filter((c) => c.cmd === "fs_list_dir").length).toBe(listCallsAfterFirst);

    invalidateProjectMap("/workspace");
    fsMock.files.set("/workspace/src/new.ts", { content: "export const added = () => 1;\n", modified: 3 });
    const context3 = await getProjectContext("/workspace");
    expect(context3).toContain("src/new.ts");
    expect(fsMock.calls.filter((c) => c.cmd === "fs_list_dir").length).toBeGreaterThan(listCallsAfterFirst);
  });
});
