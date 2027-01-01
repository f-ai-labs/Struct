/*
 * Author: madhusudhan
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
/**
 * ProjectIndex maintains a structural map of the workspace to provide the AI
 * with high-level architectural context without needing to read every file.
 *
 * The map is recursive (bounded so huge repositories cannot freeze the app)
 * and cached in memory + localStorage. New chats in the same workspace reuse
 * the cached map; mutating tools call invalidateProjectMap() so the next prompt
 * is rebuilt from disk.
 */

import { invoke } from "./native";

export interface ProjectNode {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: ProjectNode[];
  symbols?: string[]; // Functions, Classes, Interfaces
}

export interface ProjectMap {
  root: string;
  nodes: ProjectNode[];
  lastUpdated: number;
}

interface FsDirEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size?: number | null;
}

/** Directories that never belong in an architectural map. */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "target",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".cache",
  "__pycache__",
  ".venv",
  "venv",
  "env",
  "coverage",
  ".idea",
  ".vscode-test",
  "vendor",
]);

const MAX_DEPTH = 6;
const MAX_NODES = 2500;
const MAX_FILES_INDEXED = 400;
const MAX_SYMBOLS_PER_FILE = 14;
const MAP_TTL_MS = 10 * 60_000;
const MAP_STORAGE_PREFIX = "struct.projectMap.v1:";

/** Extensions worth scanning for symbols (skips binaries like .png/.exe). */
const TEXT_EXTS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "rs", "go", "c", "h", "cpp",
  "hpp", "java", "kt", "rb", "php", "md", "markdown", "json", "toml", "yaml",
  "yml", "html", "css", "scss", "txt", "sh", "bat", "ps1", "sql", "vue", "svelte",
]);
/** Don't slurp huge files just for symbols. */
const MAX_INDEX_BYTES = 512 * 1024;

async function extractSymbols(path: string, size?: number | null): Promise<string[]> {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (!TEXT_EXTS.has(ext)) return []; // binary or unknown type — skip
  if (typeof size === "number" && size > MAX_INDEX_BYTES) return []; // too big
  try {
    const content = await invoke<string>("fs_read_file", { path });
    const symbols: string[] = [];

    // Keep only the first chunk: enough for module-level declarations and
    // avoids scanning huge generated single-line files.
    const sample = content.length > 180_000 ? content.slice(0, 180_000) : content;
    const patterns: RegExp[] = [
      /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g,
      /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g,
      /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?interface\s+([A-Za-z_$][\w$]*)/g,
      /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?type\s+([A-Za-z_$][\w$]*)\s*[=<]/g,
      /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,
      /(?:^|\n)\s*def\s+([A-Za-z_]\w*)/g,
      /(?:^|\n)\s*class\s+([A-Za-z_]\w*)/g,
      /(?:^|\n)\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/g,
      /(?:^|\n)\s*(?:pub\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)/g,
      /(?:^|\n)\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/g,
      /(?:^|\n)\s*(?:public|private|protected)?\s*(?:static\s+)?(?:class|interface|enum|record)\s+([A-Za-z_]\w*)/g,
    ];

    for (const pattern of patterns) {
      if (symbols.length >= MAX_SYMBOLS_PER_FILE) break;
      let match: RegExpExecArray | null;
      pattern.lastIndex = 0;
      while ((match = pattern.exec(sample)) !== null) {
        if (match[1]) symbols.push(match[1]);
        if (symbols.length >= MAX_SYMBOLS_PER_FILE) break;
      }
    }
    return [...new Set(symbols)].slice(0, MAX_SYMBOLS_PER_FILE);
  } catch {
    return [];
  }
}

export async function generateProjectMap(root: string): Promise<ProjectMap> {
  const nodes: ProjectNode[] = [];
  let nodeCount = 0;
  let filesIndexed = 0;
  const toIndex: Array<{ node: ProjectNode; size?: number | null }> = [];

  const walk = async (dir: string, depth: number, parent?: ProjectNode): Promise<void> => {
    if (depth > MAX_DEPTH || nodeCount >= MAX_NODES) return;
    let entries: FsDirEntry[];
    try {
      entries = await invoke<FsDirEntry[]>("fs_list_dir", { path: dir });
    } catch {
      return;
    }
    const target = parent ? (parent.children ??= []) : nodes;
    const dirs: Array<{ entry: FsDirEntry; node: ProjectNode }> = [];

    for (const entry of entries) {
      if (nodeCount >= MAX_NODES) break;
      if (entry.is_dir && SKIP_DIRS.has(entry.name)) continue;
      if (!entry.is_dir && /\.(?:lock|map|min\.js|min\.css)$/i.test(entry.name)) continue;
      const node: ProjectNode = {
        name: entry.name,
        path: entry.path,
        type: entry.is_dir ? "directory" : "file",
        ...(entry.is_dir ? { children: [] } : {}),
      };
      target.push(node);
      nodeCount++;
      if (entry.is_dir) {
        dirs.push({ entry, node });
      } else if (filesIndexed < MAX_FILES_INDEXED) {
        filesIndexed++;
        toIndex.push({ node, size: entry.size });
      }
    }

    for (const { entry, node } of dirs) {
      if (nodeCount >= MAX_NODES) break;
      await walk(entry.path, depth + 1, node);
    }
  };

  await walk(root, 0);

  // Extract symbols for the indexed files with bounded parallelism — listing
  // is cheap, but awaiting each file read sequentially made big-repo maps
  // take seconds. Header reads only; file bodies are never loaded here.
  const INDEX_CONCURRENCY = 8;
  for (let i = 0; i < toIndex.length; i += INDEX_CONCURRENCY) {
    await Promise.all(
      toIndex.slice(i, i + INDEX_CONCURRENCY).map(async ({ node, size }) => {
        node.symbols = await extractSymbols(node.path, size);
      }),
    );
  }

  return {
    root,
    nodes,
    lastUpdated: Date.now(),
  };
}

// Memory + persistent cache so new chats don't re-index the same workspace.
let currentMap: ProjectMap | null = null;
let currentMapKey = "";
const mapCache = new Map<string, ProjectMap>();

function storageKey(root: string): string {
  return `${MAP_STORAGE_PREFIX}${root}`;
}

function readStoredMap(root: string): ProjectMap | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(storageKey(root));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectMap;
    if (!parsed || parsed.root !== root || !Array.isArray(parsed.nodes)) return null;
    if (!Number.isFinite(parsed.lastUpdated) || Date.now() - parsed.lastUpdated > MAP_TTL_MS) {
      localStorage.removeItem(storageKey(root));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredMap(map: ProjectMap): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(storageKey(map.root), JSON.stringify(map));
  } catch {
    /* storage full or unavailable — memory cache still works */
  }
}

/** Drop cached workspace maps (all workspaces when root is omitted). */
export function invalidateProjectMap(root?: string | null): void {
  if (!root) {
    currentMap = null;
    currentMapKey = "";
    mapCache.clear();
    try {
      if (typeof localStorage !== "undefined") {
        const keys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(MAP_STORAGE_PREFIX)) keys.push(key);
        }
        for (const key of keys) localStorage.removeItem(key);
      }
    } catch {
      /* ignore */
    }
    return;
  }
  const key = root.trim();
  mapCache.delete(key);
  if (currentMapKey === key) {
    currentMap = null;
    currentMapKey = "";
  }
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(storageKey(key));
  } catch {
    /* ignore */
  }
}

/** Root-relative display path for compact prompt output. */
function relativeToRoot(root: string, path: string): string {
  const normRoot = root.replace(/[\\/]+$/, "");
  if (path === normRoot) return "";
  if (path.startsWith(normRoot)) {
    return path.slice(normRoot.length).replace(/^[\\/]+/, "");
  }
  return path;
}

function formatMap(map: ProjectMap, root: string): string {
  const lines: string[] = [];
  let count = 0;
  const walk = (nodes: ProjectNode[], indent: string) => {
    for (const node of nodes) {
      if (count >= 260 || lines.join("\n").length > 12000) return;
      count++;
      if (node.type === "directory") {
        const rel = relativeToRoot(root, node.path);
        const childCount = node.children?.length ?? 0;
        lines.push(`${indent}${rel || node.name}/ (${childCount} item${childCount === 1 ? "" : "s"})`);
        if (node.children?.length) walk(node.children, `${indent}  `);
      } else {
        const rel = relativeToRoot(root, node.path);
        const symbols =
          node.symbols && node.symbols.length > 0
            ? ` — ${node.symbols.join(", ")}`
            : "";
        lines.push(`${indent}${rel || node.name}${symbols}`);
      }
    }
  };
  walk(map.nodes, "");

  const ageMin = Math.max(0, Math.round((Date.now() - map.lastUpdated) / 60_000));
  const header =
    `PROJECT ARCHITECTURE MAP (workspace: ${root}; index age: ${ageMin}m; ` +
    `use this to open the right files directly — do NOT re-list the workspace root):`;
  const truncated =
    count >= 260 || lines.join("\n").length > 12000
      ? "\n… [map truncated — use search_files or list_dir for a specific subfolder if needed]"
      : "";
  return `${header}\n${lines.join("\n")}${truncated}`;
}

/** Load the cached map for a root, (re)building it only when stale/absent. */
export async function loadProjectMap(root: string): Promise<ProjectMap> {
  const key = root.trim();
  let map = currentMapKey === key ? currentMap : mapCache.get(key) ?? null;
  if (!map) {
    map = readStoredMap(key);
    if (map) mapCache.set(key, map);
  }
  if (!map || Date.now() - map.lastUpdated > MAP_TTL_MS) {
    map = await generateProjectMap(key);
    mapCache.set(key, map);
    currentMap = map;
    currentMapKey = key;
    writeStoredMap(map);
  } else {
    currentMap = map;
    currentMapKey = key;
  }
  return map;
}

export async function getProjectContext(root: string): Promise<string> {
  const key = root.trim();
  const map = await loadProjectMap(key);
  return formatMap(map, key);
}

/**
 * On-demand repo navigation over the cached map: find files by symbol name,
 * filename, or path fragment WITHOUT reading file bodies. Ranking: exact
 * symbol > symbol substring > path-segment match > filename substring.
 * This is how the agent orients in a big repo — map lookup first, then
 * read_file_range only on the hits.
 */
export async function findInProjectMap(root: string, query: string): Promise<string> {
  const q = query.trim().toLowerCase();
  if (!q) return "find_symbol requires a non-empty query.";
  const key = root.trim();
  const map = await loadProjectMap(key);
  interface Hit {
    rank: number;
    rel: string;
    symbols: string[];
    matched: string[];
  }
  const hits: Hit[] = [];
  const walk = (nodes: ProjectNode[]) => {
    for (const node of nodes) {
      if (node.type === "directory") {
        if (node.children) walk(node.children);
        continue;
      }
      const rel = relativeToRoot(key, node.path) || node.name;
      const symbols = node.symbols ?? [];
      const exact = symbols.filter((s) => s.toLowerCase() === q);
      const partial = symbols.filter((s) => s.toLowerCase().includes(q));
      const pathHit = rel.toLowerCase().split(/[\\/]/).some((seg) => seg.toLowerCase().includes(q));
      if (exact.length > 0) hits.push({ rank: 0, rel, symbols, matched: exact });
      else if (partial.length > 0) hits.push({ rank: 1, rel, symbols, matched: partial });
      else if (pathHit) hits.push({ rank: 2, rel, symbols, matched: [] });
    }
  };
  walk(map.nodes);
  hits.sort((a, b) => a.rank - b.rank || a.rel.localeCompare(b.rel));
  const top = hits.slice(0, 30);
  if (top.length === 0) {
    return (
      `No symbol or file matching "${query}" in the project map (${key}). ` +
      `The map indexes file names and top-level symbols only — use search_files(path="${key}", pattern="${query}", content=true) ` +
      `to find definitions/references by content, then read_file_range the hits.`
    );
  }
  const lines = top.map((h) => {
    const syms = h.matched.length > 0 ? ` — matched: ${h.matched.join(", ")}` : "";
    const all =
      h.symbols.length > 0 && h.matched.length === 0
        ? ` — symbols: ${h.symbols.slice(0, 6).join(", ")}`
        : "";
    return `${h.rel}${syms}${all}`;
  });
  return (
    `Matches for "${query}" in the project map (no file bodies read — read_file_range the ones you need):\n` +
    lines.join("\n") +
    (hits.length > top.length ? `\n… (${hits.length - top.length} more — narrow the query)` : "")
  );
}
