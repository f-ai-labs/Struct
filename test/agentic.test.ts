import { describe, expect, it } from "vitest";
import {
  hasTruncatedToolMarkup,
  parseToolCalls,
  stripToolCalls,
  toolTimeoutMs,
  validateToolArgs,
  withToolTimeout,
} from "../src/agentic";

describe("tool-call parsing", () => {
  it("parses JSON tool_call blocks", () => {
    const calls = parseToolCalls('<tool_call>{"name":"read_file","arguments":{"path":"a.ts"}}</tool_call>');
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe("read_file");
    expect(calls[0].arguments.path).toBe("a.ts");
  });

  it("strips markup from displayed text", () => {
    expect(stripToolCalls('hi <tool_call>{"name":"x"}</tool_call>')).toBe("hi");
  });
});

describe("validateToolArgs (anti-hallucination gate)", () => {
  it("rejects calls missing required arguments", () => {
    expect(validateToolArgs("read_file", {})).toMatch(/Missing required argument\(s\) for "read_file": path/);
    expect(validateToolArgs("write_file", { path: "a.ts" })).toMatch(/content/);
    expect(validateToolArgs("read_file", { path: "  " })).toMatch(/path/);
  });

  it("accepts complete calls, including legitimately empty content/replace", () => {
    expect(validateToolArgs("read_file", { path: "a.ts" })).toBeNull();
    expect(validateToolArgs("write_file", { path: "a.ts", content: "" })).toBeNull();
    expect(validateToolArgs("replace_in_file", { path: "a.ts", search: "x", replace: "" })).toBeNull();
    expect(validateToolArgs("get_open_files", {})).toBeNull();
  });

  it("rejects unparseable argument blobs (_raw from lenient JSON parsing)", () => {
    expect(validateToolArgs("read_file", { _raw: "{path: a.ts" })).toMatch(/not valid JSON/);
  });

  it("does not gate dynamic MCP tools (server validates)", () => {
    expect(validateToolArgs("mcp_docs_search", {})).toBeNull();
  });
});

describe("hasTruncatedToolMarkup", () => {
  it("detects a tool_call cut off mid-stream", () => {
    expect(hasTruncatedToolMarkup('ok <tool_call>{"name":"read_file","arguments":{"path":"a')).toBe(true);
    expect(hasTruncatedToolMarkup("<function=read_file><parameter=path>a.ts")).toBe(true);
  });

  it("accepts closed calls and plain prose/code", () => {
    expect(hasTruncatedToolMarkup('<tool_call>{"name":"read_file"}</tool_call> done')).toBe(false);
    expect(hasTruncatedToolMarkup("Here is code:\n```ts\nconst x = 1;\n```")).toBe(false);
    expect(hasTruncatedToolMarkup("plain answer, no tools")).toBe(false);
  });
});

describe("tool timeouts", () => {
  it("gives run_command its requested timeout plus a grace buffer", () => {
    expect(toolTimeoutMs("run_command", { timeout_secs: 60 })).toBe(90_000);
    expect(toolTimeoutMs("run_command", {})).toBe(150_000);
  });

  it("withToolTimeout resolves fast tools and rejects hung ones", async () => {
    await expect(withToolTimeout(Promise.resolve("ok"), 1000, "read_file")).resolves.toBe("ok");
    const hung = new Promise<string>(() => {});
    await expect(withToolTimeout(hung, 20, "read_file")).rejects.toThrow(/timed out after 0s/);
  });

  it("withToolTimeout rejects with __ABORTED__ when the signal fires", async () => {
    const ctrl = new AbortController();
    const hung = new Promise<string>(() => {});
    const p = withToolTimeout(hung, 60_000, "read_file", ctrl.signal);
    ctrl.abort();
    await expect(p).rejects.toThrow("__ABORTED__");
  });
});
