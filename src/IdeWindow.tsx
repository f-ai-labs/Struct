/*
 * Author: madhusudhan
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
// Standalone Monaco IDE window (?window=ide): folder tree + tabs + editor,
// backed by the same native fs invokes the agent tools use. Opened from the
// "IDE" button next to VNC in the main window (open_ide_window in main.cjs).
//inside the main chat interface, the folder selected on the top left corner is the folder the ide will always be set in on launch and while you can
// change the folder path in the ide itself it always reverts back to the folder set inside the main chat interface every reload
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import JsonWorker from "monaco-editor/language/json/json.worker.js?worker";
import CssWorker from "monaco-editor/language/css/css.worker.js?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker.js?worker";
import TsWorker from "monaco-editor/language/typescript/ts.worker.js?worker";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import type { IconType } from "react-icons";
import { BiDockBottom, BiDockLeft, BiDockRight, BiDockTop, } from "react-icons/bi";
import { IoIosGitNetwork } from "react-icons/io";
import { VscArrowDown, VscArrowUp, VscFiles, VscGitBranch, VscNewFolder, VscSourceControl } from "react-icons/vsc";
import { FaFileCirclePlus } from "react-icons/fa6";
// import ScrambledText from "../src/component/ScrambledText";
import {
  IoFolderOpenOutline,
  IoRefreshOutline,
  // IoSaveOutline,
  IoChevronDown,
  IoChevronForward,
  IoDocumentOutline,
  IoClose,
  IoSearchOutline,
  // IoAddOutline,
  // IoFolderOutline,
  IoTerminalOutline,
  IoTrashOutline,
  // IoChevronBackOutline,
  // IoChevronForwardOutline,
} from "react-icons/io5";
import {
  SiCss,
  SiDocker,
  SiHtml5,
  SiJavascript,
  SiJson,
  SiLess,
  SiMarkdown,
  SiPython,
  SiReact,
  SiRust,
  SiSass,
  SiTypescript,
  SiVite,
  SiYaml,
} from "react-icons/si";
import structIcon from "./assets/images/icon.png";
import { pickFiles } from "./lib/attachments";
import GitPanel from "./GitPanel";
import { gitBranchLabel, type GitStatus } from "./git";

self.MonacoEnvironment = {
  getWorker(_workerId, label) {
    if (label === "json") return new JsonWorker();
    if (label === "css" || label === "scss" || label === "less") return new CssWorker();
    if (label === "html" || label === "handlebars" || label === "razor") return new HtmlWorker();
    if (label === "typescript" || label === "javascript") return new TsWorker();
    return new EditorWorker();
  },
};

// The full Monaco language service has no access to the project's node_modules,
// tsconfig or ambient types, so semantic checks produce a wall of false errors
// ("Cannot find module", "JSX element implicitly has type any", …). Keep
// syntax validation and highlighting, drop the noisy semantic pass.
const tsDefaults = monaco.typescript.typescriptDefaults;
const jsDefaults = monaco.typescript.javascriptDefaults;
const sharedCompilerOptions = {
  target: monaco.typescript.ScriptTarget.ES2020,
  module: monaco.typescript.ModuleKind.ESNext,
  moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
  jsx: monaco.typescript.JsxEmit.ReactJSX,
  allowJs: true,
  allowNonTsExtensions: true,
  esModuleInterop: true,
  skipLibCheck: true,
  skipDefaultLibCheck: true,
  noEmit: true,
  lib: ["es2020", "dom", "dom.iterable"],
};
tsDefaults.setCompilerOptions(sharedCompilerOptions);
jsDefaults.setCompilerOptions(sharedCompilerOptions);
for (const defaults of [tsDefaults, jsDefaults]) {
  defaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: false,
    noSuggestionDiagnostics: true,
  });
  defaults.setEagerModelSync(true);
}
monaco.json.jsonDefaults.setDiagnosticsOptions({
  validate: false,
  allowComments: true,
  trailingCommas: "ignore",
});

interface FsEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number | null;
}

interface Tab {
  path: string;
  name: string;
  dirty: boolean;
}

interface MenuDef {
  label: string;
  items: { label: string; action: () => void; disabled?: boolean; shortcut?: string }[];
}
//node modules and other folders might be important sometimes so only pycache is skipped
const SKIP_DIRS = new Set(["__pycache__"]);
//100 mb max files supported and you can change it but id keep it at 100 million bytes
const MAX_EDIT_BYTES = 100_000_000;

function langFor(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
    json: "json", md: "markdown", markdown: "markdown", css: "css", scss: "scss", less: "less",
    html: "html", htm: "html", xml: "xml", svg: "xml", py: "python", rs: "rust", c: "c", h: "c",
    cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", java: "java", go: "go", sh: "shell", bash: "shell",
    yml: "yaml", yaml: "yaml", sql: "sql", php: "php", rb: "ruby", swift: "swift", lua: "lua",
    cs: "csharp", fs: "fsharp", vb: "vb", pl: "perl", r: "r", kt: "kotlin", scala: "scala",
    blood : "blood"
  };
  return map[ext] ?? "plaintext";
}

interface FileIconSpec {
  Icon: IconType;
  color: string;
}

const EXT_ICONS: Record<string, FileIconSpec> = {
  ts: { Icon: SiTypescript, color: "#3178c6" },
  mts: { Icon: SiTypescript, color: "#3178c6" },
  cts: { Icon: SiTypescript, color: "#3178c6" },
  tsx: { Icon: SiReact, color: "#61dafb" },
  js: { Icon: SiJavascript, color: "#f7df1e" },
  mjs: { Icon: SiJavascript, color: "#f7df1e" },
  cjs: { Icon: SiJavascript, color: "#f7df1e" },
  jsx: { Icon: SiReact, color: "#61dafb" },
  json: { Icon: SiJson, color: "#cbcb41" },
  jsonc: { Icon: SiJson, color: "#cbcb41" },
  css: { Icon: SiCss, color: "#38bdf8" },
  scss: { Icon: SiSass, color: "#cf649a" },
  sass: { Icon: SiSass, color: "#cf649a" },
  less: { Icon: SiLess, color: "#5c8fd6" },
  html: { Icon: SiHtml5, color: "#e34f26" },
  htm: { Icon: SiHtml5, color: "#e34f26" },
  md: { Icon: SiMarkdown, color: "#9ca3af" },
  mdx: { Icon: SiMarkdown, color: "#9ca3af" },
  py: { Icon: SiPython, color: "#3776ab" },
  pyi: { Icon: SiPython, color: "#3776ab" },
  rs: { Icon: SiRust, color: "#dea584" },
  yml: { Icon: SiYaml, color: "#cb171e" },
  yaml: { Icon: SiYaml, color: "#cb171e" },
};

const NAME_ICONS: Record<string, FileIconSpec> = {
  "package.json": { Icon: SiJson, color: "#cb3837" },
  "package-lock.json": { Icon: SiJson, color: "#cb3837" },
  "vite.config.ts": { Icon: SiVite, color: "#646cff" },
  "vite.config.js": { Icon: SiVite, color: "#646cff" },
  dockerfile: { Icon: SiDocker, color: "#2496ed" },
  ".dockerignore": { Icon: SiDocker, color: "#2496ed" },
};

function fileIconFor(path: string): FileIconSpec {
  const name = basename(path).toLowerCase();
  const byName = NAME_ICONS[name];
  if (byName) return byName;
  if (name.startsWith("tsconfig") || name.startsWith("jsconfig")) {
    return { Icon: SiTypescript, color: "#3178c6" };
  }
  if (name.startsWith("vite.config")) return { Icon: SiVite, color: "#646cff" };
  const ext = name.includes(".") ? name.split(".").pop() ?? "" : "";
  return EXT_ICONS[ext] ?? { Icon: IoDocumentOutline, color: "var(--text-muted)" };
}

function FileIcon({ path, size = 14, className = "" }: { path: string; size?: number; className?: string }) {
  const { Icon, color } = fileIconFor(path);
  return <Icon size={size} style={{ color }} className={`shrink-0 ${className}`} />;
}

function basename(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p;
}

function dirname(p: string): string {
  const normalized = p.replace(/[\\/]+$/, "");
  const i = Math.max(normalized.lastIndexOf("/"), normalized.lastIndexOf("\\"));
  return i > 0 ? normalized.slice(0, i) : normalized;
}

function joinPath(parent: string, name: string): string {
  const sep = parent.includes("\\") && !parent.includes("/") ? "\\" : "/";
  return `${parent.replace(/[\\/]+$/, "")}${sep}${name}`;
}

export default function IdeWindow() {
  const desk = window.neoDesktop;
  const editorHostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const modelsRef = useRef<Map<string, monaco.editor.ITextModel>>(new Map());
  const [root, setRoot] = useState<string | null>(null);
  const [entriesByDir, setEntriesByDir] = useState<Map<string, FsEntry[]>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [error, setError] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number>(256);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [sidebarView, setSidebarView] = useState<"explorer" | "scm">("explorer");
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [gitRefreshKey, setGitRefreshKey] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<string[]>([]);
  const [showTerminal, setShowTerminal] = useState<boolean>(false);
  const [terminalHeight, setTerminalHeight] = useState<number>(220);
  const [terminalCwd, setTerminalCwd] = useState<string>("");
  const [terminalRunning, setTerminalRunning] = useState<boolean>(false);
  const terminalIdRef = useRef<number | null>(null);
  const terminalSeqRef = useRef(0);
  const pendingTerminalDataRef = useRef<Map<number, string>>(new Map());
  const terminalRootRef = useRef<string | null>(null);
  const terminalHostRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const [creatingItem, setCreatingItem] = useState<{ type: "file" | "folder"; parentPath: string } | null>(null);
  const [newItemName, setNewItemName] = useState<string>("");
  const [recentClosed, setRecentClosed] = useState<string[]>([]);

  const activePathRef = useRef<string | null>(null);
  activePathRef.current = activePath;

  const invoke = useCallback(
    <T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
      if (!desk) return Promise.reject(new Error("IDE needs the desktop (Electron) app"));
      return desk.invoke<T>(cmd, args ?? {});
    },
    [desk],
  );

  const listDir = useCallback(
    async (dir: string): Promise<FsEntry[]> => {
      const out = await invoke<FsEntry[]>("fs_list_dir", { path: dir });
      const filtered = (out ?? []).filter((e) => !(e.is_dir && SKIP_DIRS.has(e.name)));
      setEntriesByDir((prev) => new Map(prev).set(dir, filtered));
      return filtered;
    },
    [invoke],
  );

  const openFolder = useCallback(
    async (folder: string) => {
      setError(null);
      try {
        // Dispose old models / tabs when switching roots
        for (const model of modelsRef.current.values()) {
          model.dispose();
        }
        modelsRef.current.clear();
        setTabs([]);
        setActivePath(null);
        editorRef.current?.setModel(null);

        setEntriesByDir(new Map());
        setExpanded(new Set([folder]));
        setTerminalCwd(folder);
        setSearchQuery("");
        setSearchResults([]);
        setGitStatus(null);
        setGitRefreshKey((k) => k + 1);
        await listDir(folder);
        setRoot(folder);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [listDir],
  );

  const openFile = useCallback(
    async (path: string) => {
      setError(null);
      const existing = modelsRef.current.get(path);
      if (existing) {
        editorRef.current?.setModel(existing);
        setTabs((prev) => (prev.some((t) => t.path === path) ? prev : [...prev, { path, name: basename(path), dirty: false }]));
        setActivePath(path);
        setOpenMenu(null);
        return;
      }
      try {
        const content = await invoke<string>("fs_read_file", { path });
        if (content.length > MAX_EDIT_BYTES) {
          setError(`"${basename(path)}" is ${Math.round(content.length / 1024)} KB — too large to edit here (limit ~2 MB).`);
          return;
        }
        const model = monaco.editor.createModel(content, langFor(path), monaco.Uri.file(path));
        model.onDidChangeContent(() => {
          setTabs((prev) => prev.map((t) => (t.path === path ? { ...t, dirty: true } : t)));
        });
        modelsRef.current.set(path, model);
        editorRef.current?.setModel(model);
        setTabs((prev) => (prev.some((t) => t.path === path) ? prev : [...prev, { path, name: basename(path), dirty: false }]));
        setActivePath(path);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [invoke],
  );

  const saveFile = useCallback(
    async (path: string) => {
      const model = modelsRef.current.get(path);
      if (!model) return;
      try {
        await invoke("fs_write_file", { path, content: model.getValue() });
        setTabs((prev) => prev.map((t) => (t.path === path ? { ...t, dirty: false } : t)));
        setGitRefreshKey((k) => k + 1);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [invoke],
  );
  const saveActiveRef = useRef(saveFile);
  saveActiveRef.current = saveFile;

  const closeTab = useCallback((path: string) => {
    const tab = tabs.find((t) => t.path === path);
    if (tab?.dirty && !window.confirm(`Close ${tab.name} without saving?`)) return;
    const model = modelsRef.current.get(path);
    model?.dispose();
    modelsRef.current.delete(path);
    setRecentClosed((prev) => [path, ...prev.filter((p) => p !== path)].slice(0, 10));
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== path);
      if (activePathRef.current === path) {
        const replacement = next[next.length - 1]?.path ?? null;
        setActivePath(replacement);
        const m = replacement ? modelsRef.current.get(replacement) : null;
        editorRef.current?.setModel(m ?? null);
      }
      return next;
    });
  }, [tabs]);

  const reopenLastClosed = useCallback(() => {
    const path = recentClosed[0];
    if (!path) return;
    setRecentClosed((prev) => prev.slice(1));
    void openFile(path);
  }, [openFile, recentClosed]);

  const pickFolder = useCallback(async () => {
    if (!desk) return;
    setOpenMenu(null);
    try {
      const picked = await desk.openDialog({ directory: true });
      if (typeof picked === "string" && picked) await openFolder(picked);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [desk, openFolder]);

  const pickAndOpenFiles = useCallback(async () => {
    if (!desk) return;
    setOpenMenu(null);
    try {
      const picked = await pickFiles();
      for (const p of picked) await openFile(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [desk, pickFiles, openFile]);

  const closeFolder = useCallback(() => {
    setOpenMenu(null);
    setRoot(null);
    setEntriesByDir(new Map());
    setExpanded(new Set());
    setTabs([]);
    setActivePath(null);
    editorRef.current?.setModel(null);
    setTerminalCwd("");
    setSearchQuery("");
    setSearchResults([]);
    setGitStatus(null);
    for (const model of modelsRef.current.values()) {
      model.dispose();
    }
    modelsRef.current.clear();
  }, []);

  const toggleDir = useCallback(
    (entry: FsEntry) => {
      setExpanded((prev) => {
        const next = new Set(prev);
        if (next.has(entry.path)) next.delete(entry.path);
        else {
          next.add(entry.path);
          if (!entriesByDir.has(entry.path)) void listDir(entry.path).catch(() => undefined);
        }
        return next;
      });
    },
    [entriesByDir, listDir],
  );

  const refreshTree = useCallback(async () => {
    if (!root) return;
    try {
      await listDir(root);
      const dirs = [...expanded].filter((d) => d !== root && entriesByDir.has(d));
      for (const d of dirs) {
        try { await listDir(d); } catch { /* dir may be gone */ }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [entriesByDir, expanded, listDir, root]);

  const createItem = useCallback(async () => {
    if (!creatingItem || !newItemName.trim()) return;
    const parent = creatingItem.parentPath;
    const fullPath = joinPath(parent, newItemName.trim());
    try {
      if (creatingItem.type === "file") {
        await invoke("fs_write_file", { path: fullPath, content: "" });
      } else {
        await invoke("fs_create_dir", { path: fullPath });
        setExpanded((prev) => new Set(prev).add(parent));
      }
      await listDir(parent);
      setCreatingItem(null);
      setNewItemName("");
      setGitRefreshKey((k) => k + 1);
      if (creatingItem.type === "file") await openFile(fullPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [creatingItem, invoke, listDir, newItemName, openFile]);

  const startTerminal = useCallback(
    async (cwd?: string) => {
      if (!desk) return;
      const term = xtermRef.current;
      const seq = ++terminalSeqRef.current;
      const previous = terminalIdRef.current;
      terminalIdRef.current = null;
      if (previous !== null) {
        try { await invoke("terminal_kill", { id: previous }); } catch { /* already gone */ }
      }
      if (seq !== terminalSeqRef.current) return;
      try {
        const id = await invoke<number>("terminal_create", {
          cwd: cwd || undefined,
          cols: term?.cols ?? 80,
          rows: term?.rows ?? 24,
        });
        // A newer start/cleanup superseded this one (React StrictMode remount,
        // workspace change, or window close) — don't leak the stray shell.
        if (seq !== terminalSeqRef.current) {
          pendingTerminalDataRef.current.delete(id);
          try { await invoke("terminal_kill", { id }); } catch { /* gone */ }
          return;
        }
        terminalIdRef.current = id;
        setTerminalRunning(true);
        // The shell's first prompt can arrive before terminal_create's reply
        // resolves; replay anything buffered for this session.
        const buffered = pendingTerminalDataRef.current.get(id);
        pendingTerminalDataRef.current.clear();
        if (buffered) xtermRef.current?.write(buffered);
      } catch (e) {
        if (seq !== terminalSeqRef.current) return;
        setTerminalRunning(false);
        term?.writeln(`\r\nFailed to start terminal: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [desk, invoke],
  );

  // Real xterm.js terminal: keystrokes go straight to the shell's PTY and
  // PTY output is written back into the emulator (colors, cursor keys,
  // interactive programs, resizes — no line-by-line command box).
  useEffect(() => {
    if (!showTerminal) return;
    const host = terminalHostRef.current;
    if (!host) return;
    let term = xtermRef.current;
    if (!term) {
      term = new XTerm({
        cursorBlink: true,
        fontSize: 13,
        fontFamily: "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        scrollback: 10000,
        allowTransparency: true,
        theme: {
          background: "#0f1014",
          foreground: "#d6d8de",
          cursor: "#e7e9ee",
          selectionBackground: "#010101",
        },
      });
      const fitAddon = new FitAddon();
      fitAddonRef.current = fitAddon;
      term.loadAddon(fitAddon);
      term.open(host);
      xtermRef.current = term;
      term.onData((data) => {
        const id = terminalIdRef.current;
        if (id === null) return;
        void invoke("terminal_write", { id, data }).catch(() => undefined);
      });
    }
    const fit = () => {
      try { fitAddonRef.current?.fit(); } catch { /* hidden */ }
      const id = terminalIdRef.current;
      const t = xtermRef.current;
      if (id !== null && t) {
        void invoke("terminal_resize", { id, cols: t.cols, rows: t.rows }).catch(() => undefined);
      }
    };
    const timer = window.setTimeout(fit, 30);
    const ro = new ResizeObserver(() => fit());
    ro.observe(host);
    term.focus();
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [showTerminal, invoke]);

  // Stream PTY output from the shell session into the emulator.
  useEffect(() => {
    if (!desk) return;
    let cancelled = false;
    const offs: Array<() => void> = [];
    const register = <T,>(event: string, cb: (payload: T) => void) => {
      void desk
        .listen<T>(event, (e) => {
          if (!cancelled) cb(e.payload);
        })
        .then((off) => {
          if (cancelled) { try { off(); } catch { /* gone */ } }
          else offs.push(off);
        });
    };
    register<{ id: number; data: string }>("neo:terminal-data", (payload) => {
      const id = payload?.id;
      const data = String(payload?.data ?? "");
      if (id === undefined) return;
      if (terminalIdRef.current === null) {
        const buffers = pendingTerminalDataRef.current;
        buffers.set(id, (buffers.get(id) ?? "") + data);
        if (buffers.size > 8) buffers.delete(buffers.keys().next().value as number);
        return;
      }
      if (id !== terminalIdRef.current) return;
      xtermRef.current?.write(data);
    });
    register<{ id: number; exitCode: number | null }>("neo:terminal-exit", (payload) => {
      pendingTerminalDataRef.current.delete(payload?.id);
      if (payload?.id !== terminalIdRef.current) return;
      terminalIdRef.current = null;
      setTerminalRunning(false);
      xtermRef.current?.writeln(`\r\n[shell exited${payload.exitCode != null ? ` (${payload.exitCode})` : ""}]`);
    });
    return () => {
      cancelled = true;
      for (const off of offs) { try { off(); } catch { /* gone */ } }
    };
  }, [desk]);

  // Open the terminal at the current workspace folder (restart when it changes).
  useEffect(() => {
    if (!showTerminal || !root || !desk) return;
    if (terminalIdRef.current !== null && terminalRootRef.current === root) return;
    terminalRootRef.current = root;
    xtermRef.current?.reset();
    void startTerminal(root);
  }, [desk, root, showTerminal, startTerminal]);

  //Kill the shell when the IDE window closes.
  useEffect(
    () => () => {
      terminalSeqRef.current += 1;
      const id = terminalIdRef.current;
      if (id !== null) {
        terminalIdRef.current = null;
        void window.neoDesktop?.invoke("terminal_kill", { id }).catch(() => undefined);
      }
      xtermRef.current?.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    },
    [],
  );

  const nav: MenuDef[] = useMemo(() => [
    {
      label: "File",
      items: [
        { label: "Open File", action: () => void pickAndOpenFiles() },
        { label: "Open folder…", action: () => void pickFolder() },
        { label: "New file", action: () => { if (root) { setCreatingItem({ type: "file", parentPath: root }); setNewItemName(""); setOpenMenu(null); } }, disabled: !root },
        { label: "New folder", action: () => { if (root) { setCreatingItem({ type: "folder", parentPath: root }); setNewItemName(""); setOpenMenu(null); } }, disabled: !root },
        { label: "Save", action: () => { const p = activePathRef.current; if (p) void saveFile(p); setOpenMenu(null); }, shortcut: "Ctrl+S", disabled: !activePath },
        { label: "Reopen closed tab", action: reopenLastClosed, disabled: recentClosed.length === 0 },
        { label: "Close tab", action: () => { const p = activePathRef.current; if (p) closeTab(p); setOpenMenu(null); }, disabled: !activePath },
      ],
    },
    {
      label: "View",
      items: [
        { label: "Toggle terminal", action: () => { setShowTerminal((v) => !v); setOpenMenu(null); } },
        { label: "Toggle sidebar", action: () => { setSidebarCollapsed((v) => !v); setOpenMenu(null); } },
        { label: "Show Explorer", action: () => { setSidebarView("explorer"); setSidebarCollapsed(false); setOpenMenu(null); } },
        { label: "Show Source Control", action: () => { setSidebarView("scm"); setSidebarCollapsed(false); setOpenMenu(null); }, shortcut: "Ctrl+Shift+G" },
        { label: "Refresh files", action: () => { setOpenMenu(null); void refreshTree(); setGitRefreshKey((k) => k + 1); }, disabled: !root },
      ],
    },
  ], [activePath, closeTab, pickFolder, recentClosed.length, refreshTree, reopenLastClosed, root, saveFile]);
  const openMenuDef = openMenu ? (nav.find((m) => m.label === openMenu) ?? null) : null;

  // Search files in the current root (debounced).
  useEffect(() => {
    const query = searchQuery.trim();
    if (!query || !root) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void invoke<string[]>("fs_search_files", { path: root, pattern: query })
        .then((results) => {
          if (!cancelled) setSearchResults((results ?? []).filter((r) => !r.startsWith("...")).slice(0, 200));
        })
        .catch((e) => {
          if (!cancelled) setError(e instanceof Error ? e.message : String(e));
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [invoke, root, searchQuery]);

  // Editor lifecycle (created once; StrictMode remount recreates it).
  useEffect(() => {
    if (!editorHostRef.current || editorRef.current) return;
    const editor = monaco.editor.create(editorHostRef.current, {
      theme: "vs-dark",
      automaticLayout: true,
      fontSize: 13,
      minimap: { enabled: true, maxColumn: 80 },
      scrollBeyondLastLine: false,
      padding: { top: 8 },
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    });
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      const p = activePathRef.current;
      if (p) void saveActiveRef.current(p);
    });
    editor.onDidChangeCursorPosition((e) => {
      setCursor({ line: e.position.lineNumber, column: e.position.column });
    });
    const active = activePathRef.current ? modelsRef.current.get(activePathRef.current) : null;
    if (active) editor.setModel(active);
    return () => {
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  // Main window asks us to open a folder/file (and focus) via neo:event.
  useEffect(() => {
    if (!desk) return;
    let off: (() => void) | null = null;
    let cancelled = false;
    void desk
      .listen<{ folder?: string | null; file?: string | null }>("ide:open", (e) => {
        const { folder, file } = e.payload ?? {};
        if (folder) void openFolder(folder);
        else if (file) void openFolder(dirname(file));
        if (file) void openFile(file);
      })
      .then((u) => {
        if (cancelled) { try { u(); } catch { /* gone */ } }
        else off = u;
      });
    // Web-preview / direct URL params.
    const params = new URLSearchParams(window.location.search);
    const qFolder = params.get("folder");
    const qFile = params.get("file");
    if (qFolder) void openFolder(qFolder);
    else if (qFile) void openFolder(dirname(qFile));
    if (qFile) void openFile(qFile);
    return () => {
      cancelled = true;
      try { off?.(); } catch { /* gone */ }
    };
  }, [desk, openFolder, openFile]);

  // Clear the open menu when clicking elsewhere.
  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [openMenu]);

  // VS Code-style Source Control shortcut (Ctrl/Cmd+Shift+G).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        setSidebarView((view) => (view === "scm" ? "explorer" : "scm"));
        setSidebarCollapsed(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const renderDir = (dir: string, depth: number): React.ReactNode => {
    const entries = entriesByDir.get(dir);
    if (!entries) return <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">Loading…</div>;
    return (
      <div>
        {entries.map((e) => (
          <div key={e.path}>
            <button
              type="button"
              onClick={() => (e.is_dir ? toggleDir(e) : void openFile(e.path))}
              className={`flex w-full items-center gap-1 rounded px-1.5 py-[3px] text-left text-[12px] transition-colors hover:bg-(--fill-2) ${
                activePath === e.path ? "bg-(--fill-2) text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
              }`}
              style={{ paddingLeft: 6 + depth * 14 }}
              title={e.path}
            >
              {e.is_dir ? (
                <>
                  {expanded.has(e.path) ? <IoChevronDown size={11} className="shrink-0 text-[var(--text-muted)]" /> : <IoChevronForward size={11} className="shrink-0 text-[var(--text-muted)]" />}
                  {expanded.has(e.path)
                    }
                </>
              ) : (
                <>
                  <span className="w-[11px] shrink-0" />
                  <FileIcon path={e.path} size={17} />
                </>
              )}
              <span className="truncate">{e.name}</span>
            </button>
            {e.is_dir && expanded.has(e.path) && renderDir(e.path, depth + 1)}
          </div>
        ))}
        {entries.length === 0 && <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">Empty folder</div>}
      </div>
    );
  };

  if (!desk) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-base)] px-6 text-center text-[13px] text-[var(--text-muted)]">
        <p>Struct IDE needs the desktop (Electron) app — open it from the IDE button at the top of the main window.</p>
      </div>
    );
  }

  const activeTab = tabs.find((t) => t.path === activePath);

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-[var(--bg-base)] text-[var(--text-primary)]">
      {/* Top bar */}
      <header className="flex h-10 shrink-0 items-center gap-2  px-4 py-2 rounded-lg">
        <div className="flex items-center gap-2 pr-2">
          <img src={structIcon} alt="" className="h-5 w-5 rounded" draggable={false} />
        </div>

        {!sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
            title="Collapse sidebar"
          >
            <BiDockLeft size={19} />
          </button>
        )}
        {sidebarCollapsed && (<button 
            type = "button"
            onClick={()=>setSidebarCollapsed(false)}
            className = "rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
            title = "Open sidebar">
              <BiDockRight size = {19}/>

          </button>)}

        {nav.map((menu) => (
          <div key={menu.label} className="relative">
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setOpenMenu((prev) => (prev === menu.label ? null : menu.label))}
              className={`rounded px-2 py-1 text-[12.5px] transition-colors hover:bg-(--fill-2) bg-(--fill-0) ${
                openMenu === menu.label ? "bg-(--fill-2) text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
              }`}
            >
              {menu.label}
            </button>
            {openMenuDef && openMenu === menu.label && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute left-0 top-full z-50 mt-1 min-w-[190px] rounded-md border border-(--border) bg-[var(--bg-elevated,var(--bg-panel))] py-1 shadow-xl"
              >
                {menu.items.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => { item.action(); setOpenMenu(null); }}
                    className="flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35 disabled:hover:bg-transparent"
                  >
                    <span>{item.label}</span>
                    {item.shortcut && <span className="font-mono text-[10px] text-[var(--text-muted)]">{item.shortcut}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        

        {/* <button
          type="button"
          onClick={() => void pickFolder()}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
          title="Open project folder"
        >
          <IoFolderOpenOutline size={14} />
          <span>Open Folder</span>
        </button> */}
          <input
          placeholder={root ?? "No folder open"}
          className=" bg-(--fill-2) py-1 rounded-lg ml-auto w-76 truncate px-2 text-center font-mono text-[11px] text-[var(--text-muted)] "
          />
        {/* <span className="min-w-0 flex-1 truncate px-2 text-center font-mono text-[11px] text-[var(--text-muted)]">
          {root ?? "No folder open"}
        </span> */}

        {!showTerminal && (
          <button
            type="button"
            onClick={() => setShowTerminal(true)}
            className="rounded  ml-auto p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--fill-2)] hover:text-[var(--text-primary)]"
          >
            <BiDockTop size={19} />
          </button>
        )}

        {showTerminal && (
          <button
            type="button"
            onClick={() => setShowTerminal(false)}
            className="rounded ml-auto p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--fill-2)] hover:text-[var(--text-primary)]"
          >
            <BiDockBottom size={19} />
          </button>
        )}

        {/* <button
          type="button"
          disabled={!activePath}
          onClick={() => activePath && void saveFile(activePath)}
          className="flex items-center gap-1.5 rounded-md bg-(--fill-1) px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-40"
        >
          <IoSaveOutline size={13} /> {saving ? "Saving…" : "Save"}
        </button> */}
      </header>

      {error && (
        <div className="flex shrink-0 items-center justify-between gap-3 bg-red-950/60 px-3 py-1.5 text-[11.5px] text-red-200">
          <span className="min-w-0 break-words">{error}</span>
          <button type="button" onClick={() => setError(null)} className="shrink-0 rounded p-0.5 hover:bg-white/10">
            <IoClose size={12} />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden px-1 py-2">
        {/* Sidebar */}
        {!sidebarCollapsed ? (
          <>
            <aside
              className="flex shrink-0 flex-col overflow-hidden bg-(--fill-2) rounded-lg py-1 px-3"
              style={{ width: sidebarWidth, minWidth: 180, maxWidth: 600 }}
            >
              <div
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
                style={{ display: sidebarView === "explorer" ? "flex" : "none" }}
              >
              <div className="flex shrink-0 items-center gap-1 px-2 py-1.5" >
                <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {root ? basename(root): "Explorer"}
                </span>
                <button
                  type="button"
                  disabled={!root}
                  onClick={() => setSidebarView("scm")}
                  className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="Show Source Control"
                >
                  <VscSourceControl size={17} />
                </button>
                <button
                  type="button"
                  disabled={!root}
                  onClick={() => { if (root) { setCreatingItem({ type: "file", parentPath: root }); setNewItemName(""); } }}
                  className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="New file"
                >
                  <FaFileCirclePlus size=  {17}/>
                </button>
                <button
                  type="button"
                  disabled={!root}
                  onClick={() => { if (root) { setCreatingItem({ type: "folder", parentPath: root }); setNewItemName(""); } }}
                  className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="New folder"
                >
                  <VscNewFolder size = {17}/>
                </button>
                <button
                  type="button"
                  disabled={!root}
                  onClick={() => void refreshTree()}
                  className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="Refresh"
                >
                  <IoRefreshOutline size={17} />
                </button>
                <button
                  type="button"
                  disabled={!root}
                  onClick={() => void closeFolder()}
                  className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35 hover:text-red-400"
                  title="Close folder"
                >
                  <IoClose size={20} />
                </button>
              </div>

              <div className="shrink-0  p-2">
                <div className="flex items-center gap-1.5 rounded-md  bg-(--fill-1) px-2 py-1.5 focus-within:border-(--accent)">
                  <IoSearchOutline size={12} className="shrink-0 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter files..."
                    className="min-w-0 flex-1 border-none bg-transparent text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery("")} className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                      <IoClose size={11} />
                    </button>
                  )}
                </div>
              </div>

              {creatingItem && (
                <div className="shrink-0  px-2 py-1.5">
                  <input
                    type="text"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newItemName.trim()) void createItem();
                      else if (e.key === "Escape") { setCreatingItem(null); setNewItemName(""); }
                    }}
                    placeholder={creatingItem.type === "file" ? "File name..." : "Folder name..."}
                    className="w-full rounded-md bg-(--fill-1) px-2 py-1.5 text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-(--accent)"
                    autoFocus
                  />
                </div>
              )}

              <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
                {root ? (
                  searchQuery.trim() ? (
                    <div className="px-1.5">
                      {searchResults.length > 0 ? (
                        searchResults.map((path) => (
                          <button
                            key={path}
                            type="button"
                            onClick={() => void openFile(path)}
                            className="flex w-full items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
                            title={path}
                          >
                            <FileIcon path={path} size={14} />
                            <span className="truncate">{path.startsWith(root) ? path.slice(root.length).replace(/^[\\/]+/, "") : path}</span>
                          </button>
                        ))
                      ) : (
                        <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">No matches</div>
                      )}
                    </div>
                  ) : (
                    renderDir(root, 0)
                  )
                ) : (
                  <div className="px-3 py-2 text-[12px] leading-relaxed text-[var(--text-muted)]">
                    <p>Open a project folder to browse and edit files.</p>
                    {/* <button
                      type="button"
                      onClick={() => void pickFolder()}
                      className="mt-2 rounded-md border border-(--border) bg-(--fill-1) px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
                    >
                      Open folder
                    </button> */}
                  </div>
                )}
              </div>

              {/* <div className="flex shrink-0 items-center justify-between border-t border-(--border) px-2.5 py-1 text-[10.5px] text-[var(--text-muted)]">
                <span>{root && entriesByDir.get(root) ? `${entriesByDir.get(root)!.length} items` : "0 items"}</span>
                <button
                  type="button"
                  onClick={() => setShowTerminal((v) => !v)}
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] ${showTerminal ? "text-[var(--accent)]" : ""}`}
                  title="Toggle terminal"
                >
                  <IoTerminalOutline size={12} /> Terminal
                </button>
              </div> */}
              </div>
              <div
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
                style={{ display: sidebarView === "scm" ? "flex" : "none" }}
              >
                <GitPanel
                  root={root}
                  refreshKey={gitRefreshKey}
                  onOpenFile={(path) => void openFile(path)}
                  onStatusChange={setGitStatus}
                  onShowExplorer={() => setSidebarView("explorer")}
                  onChanged={() => {
                    setGitRefreshKey((k) => k + 1);
                    void refreshTree();
                  }}
                />
              </div>
            </aside>

            {/* Resize handle */}
            <div
              className="w-px shrink-0 cursor-col-resize transition-colors active:bg-(--accent)"
              style={{ minWidth: 4 }}
              onMouseDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startWidth = sidebarWidth;
                const onMove = (ev: MouseEvent) => {
                  setSidebarWidth(Math.max(180, Math.min(600, startWidth + (ev.clientX - startX))));
                };
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
              }}
              aria-label="Resize sidebar"
            />
          </>
        ) : (
          <div className="flex w-12 shrink-0 flex-col items-center gap-2 bg-(--fill-2) py-2 rounded-lg ">
            <button type = "button"
            onClick = {()=> void setShowTerminal(true)}
              className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
            
            >
              <IoTerminalOutline size = {20}/>
            </button>
            {/* <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
              title="Expand sidebar"
            >
              <IoChevronForwardOutline size={15} />
            </button> */}
            <button
              type="button"
              onClick={() => void pickFolder()}
              className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
              title="Open folder"
            >
              <IoFolderOpenOutline size={20} />
            </button>
            <button
              type="button"
              onClick={() => { setSidebarView("scm"); setSidebarCollapsed(false); }}
              className={`rounded p-1 transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] ${
                sidebarView === "scm" ? "text-(--accent)" : "text-[var(--text-secondary)]"
              }`}
              title="Source Control"
            >
              <IoIosGitNetwork size={21} />
            </button>
            <button
              type="button"
              onClick={() => { setSidebarView("explorer"); setSidebarCollapsed(false); }}
              className={`rounded p-1 transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] ${
                sidebarView === "explorer" ? "text-(--accent)" : "text-[var(--text-secondary)]"
              }`}
              title="Explorer"
            >
              <VscFiles size={19} />
            </button>
            <button
              className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"

            ></button>
          </div>
        )}

        {/* Main editor area */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-editor)]">
          {tabs.length > 0 && (
            <div className="flex shrink-0 items-end gap-0.5 overflow-x-auto bg-[var(--bg-base)] px-2 pt-1.5">
              {tabs.map((t) => (
                <div
                  key={t.path}
                  className={`group flex shrink-0 items-center gap-1.5 rounded-t-md px-2.5 py-1.5 text-[12px] transition-colors ${
                    t.path === activePath
                      ? "border-b-2 border-(--accent) bg-(--bg-active) pb-[calc(0.375rem-1px)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const m = modelsRef.current.get(t.path);
                      if (m) editorRef.current?.setModel(m);
                      setActivePath(t.path);
                    }}
                    className="flex max-w-[220px] items-center gap-1.5"
                    title={t.path}
                  >
                    <FileIcon path={t.path} size={13} />
                    <span className="truncate">{t.name}</span>
                    {t.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-(--accent)" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => closeTab(t.path)}
                    className="rounded-md p-0.5 opacity-60 transition-colors hover:bg-(--fill-2) hover:opacity-100"
                    aria-label={`Close ${t.name}`}
                  >
                    <IoClose size={12} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {activePath && (
            <div className="flex h-7 shrink-0 items-center gap-1 truncate bg-[var(--bg-base)] px-3 font-mono text-[10.5px] text-[var(--text-muted)]">
              {root && activePath.startsWith(root) ? (
                <>
                  <span className="truncate">{basename(root)}</span>
                  {activePath
                    .slice(root.length)
                    .replace(/^[\\/]+/, "")
                    .split(/[\\/]/)
                    .map((part, index, arr) => (
                      <span key={`${part}-${index}`} className="flex min-w-0 items-center gap-1">
                        <IoChevronForward size={10} className="shrink-0 opacity-60" />
                        <span className={index === arr.length - 1 ? "truncate text-[var(--text-primary)]" : "truncate"}>{part}</span>
                      </span>
                    ))}
                </>
              ) : (
                <span className="truncate">{activePath}</span>
              )}
            </div>
          )}

          <div ref={editorHostRef} className="min-h-0 flex-1" />

          {tabs.length === 0 && (
            <div className=" top-90 pointer-events-none absolute inset-x-0 flex justify-center">
              {/* <ScrambledText
                className="scrambled-text-demo"
                effect="scramble"
                radius={100}
                strength={1}
                trail={0.6}
                duration={1.2}
                speed={0.5}
                scrambleChars=".:."
                clickBurst
                intro
              >
                Open folder/files
              </ScrambledText> */}
            </div>
          )}

          {/* Terminal resize handle */}
          {showTerminal && (
            <div
              className="h-px shrink-0 cursor-row-resize border-t border-(--fill-2) transition-colors active:bg-(--accent)"
              style={{ minHeight: 4 }}
              onMouseDown={(e) => {
                e.preventDefault();
                const startY = e.clientY;
                const startHeight = terminalHeight;
                const onMove = (ev: MouseEvent) => {
                  setTerminalHeight(Math.max(100, Math.min(500, startHeight - (ev.clientY - startY))));
                };
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
              }}
              aria-label="Resize terminal"
            />
          )}
          {/* Terminal panel */}
          <div
            className="shrink-0 flex-col rounded-lg bg-(--fill-2)"
            style={{ height: terminalHeight, display: showTerminal ? "flex" : "none" }}
          >
            <div className="flex shrink-0 items-center justify-between bg-[var(--bg-base)] px-2 ">
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Terminal{terminalCwd ? ` — ${terminalCwd}` : ""}
                {!terminalRunning && root ? " · starting…" : ""}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => xtermRef.current?.clear()}
                  className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
                  title="Clear terminal"
                >
                  <IoTrashOutline size={18} />
                </button>
                <button
                  type="button"
                  disabled={!root}
                  onClick={() => { terminalRootRef.current = root; xtermRef.current?.reset(); void startTerminal(root || terminalCwd || undefined); }}
                  className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-35"
                  title="Restart terminal"
                >
                  <IoRefreshOutline size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowTerminal(false)}
                  className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
                  title="Close terminal"
                >
                  <BiDockBottom size = {18}/>
                </button>
              </div>
            </div>
            <div
              ref={terminalHostRef}
              onClick={() => xtermRef.current?.focus()}
              className="min-h-0 flex-1 overflow-hidden py-1 px-2 "
            />
          </div>

        </main>
      </div>
      {/* Status bar */}
      <footer className="flex h-6 shrink-0 items-center justify-between gap-3 bg-(--accent) px-3 font-mono text-[10.5px] text-white">
        <span className="min-w-0 truncate">
          {activeTab ? `${activeTab.name}${activeTab.dirty ? " • unsaved" : ""}` : root ? basename(root) : ""}
        </span>
        <div className="flex shrink-0 items-center gap-3">
          {root && gitStatus?.isRepo && (
            <button
              type="button"
              onClick={() => { setSidebarView("scm"); setSidebarCollapsed(false); }}
              className="flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-white/15"
              title="Show Source Control"
            >
              <VscGitBranch size={12} />
              <span>{gitBranchLabel(gitStatus)}</span>
              {gitStatus.ahead > 0 && (
                <span className="flex items-center">
                  <VscArrowUp size={10} />
                  {gitStatus.ahead}
                </span>
              )}
              {gitStatus.behind > 0 && (
                <span className="flex items-center">
                  <VscArrowDown size={10} />
                  {gitStatus.behind}
                </span>
              )}
            </button>
          )}
          {activePath && <span>Ln {cursor.line}, Col {cursor.column}</span>}
          {activePath && <span>{langFor(activePath)}</span>}
          <span>{root && entriesByDir.get(root) ? `${entriesByDir.get(root)!.length} items` : "0 items"}</span>

          {/* <span>Spaces: 2</span> */}
          <span>UTF-8</span>
        </div>
      </footer>
    </div>
  );
}