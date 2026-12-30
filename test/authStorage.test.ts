import { afterEach, describe, expect, it, vi } from "vitest";

function fakeLocalStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    map: m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

async function loadAdapter(opts: {
  shared: Record<string, string>;
  local: Record<string, string>;
}) {
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const ls = fakeLocalStorage(opts.local);
  vi.stubGlobal("window", {
    localStorage: ls,
    location: { search: "", origin: "http://127.0.0.1:5173", href: "http://127.0.0.1:5173/" },
    neoDesktop: {
      invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
        calls.push({ cmd, args });
        if (cmd === "auth_session_get") return opts.shared;
        return true;
      },
    },
  });
  vi.resetModules();
  const mod = await import("../src/lib/supabase");
  return { mod, calls, ls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shared auth storage", () => {
  it("restores the shared session over a stale per-origin copy", async () => {
    const { mod, ls } = await loadAdapter({
      shared: { "struct-auth-session": "SHARED_SESSION" },
      local: { "struct-auth-session": "STALE_SESSION" },
    });
    await expect(mod.authStorage.getItem("struct-auth-session")).resolves.toBe("SHARED_SESSION");
    // localStorage copy synced forward to the shared value
    expect(ls.getItem("struct-auth-session")).toBe("SHARED_SESSION");
  });

  it("does not wipe the shared store on internal removeItem (refresh failure)", async () => {
    const { mod, calls } = await loadAdapter({
      shared: { "struct-auth-session": "SHARED_SESSION" },
      local: {},
    });
    await mod.authStorage.removeItem("struct-auth-session");
    const wipes = calls.filter(
      (c) => c.cmd === "auth_session_set" && c.args.key === "struct-auth-session" && c.args.value === null,
    );
    expect(wipes).toHaveLength(0);
    // Non-session keys still persist removals (e.g. PKCE verifier cleanup).
    await mod.authStorage.removeItem("struct-auth-session-code-verifier");
    expect(
      calls.some((c) => c.cmd === "auth_session_set" && c.args.value === null),
    ).toBe(true);
  });

  it("wipes the shared store only after an explicit sign-out", async () => {
    const { mod, calls } = await loadAdapter({
      shared: { "struct-auth-session": "SHARED_SESSION" },
      local: {},
    });
    mod.markExplicitSignOut();
    await mod.authStorage.removeItem("struct-auth-session");
    const wipes = calls.filter(
      (c) => c.cmd === "auth_session_set" && c.args.key === "struct-auth-session" && c.args.value === null,
    );
    expect(wipes).toHaveLength(1);
    // Flag consumed: a later internal removal must not wipe again.
    await mod.authStorage.removeItem("struct-auth-session");
    expect(
      calls.filter(
        (c) => c.cmd === "auth_session_set" && c.args.key === "struct-auth-session" && c.args.value === null,
      ),
    ).toHaveLength(1);
  });

  it("migrates a legacy sb-<ref> session and deletes the legacy copy", async () => {
    const { mod, calls, ls } = await loadAdapter({
      shared: {},
      local: { "sb-ogwdqjqwbjyygpuqrmyf-auth-token": "LEGACY_SESSION" },
    });
    await expect(mod.authStorage.getItem("struct-auth-session")).resolves.toBe("LEGACY_SESSION");
    expect(
      calls.some(
        (c) => c.cmd === "auth_session_set" && c.args.key === "struct-auth-session" && c.args.value === "LEGACY_SESSION",
      ),
    ).toBe(true);
    expect(ls.getItem("sb-ogwdqjqwbjyygpuqrmyf-auth-token")).toBeNull();
  });
});
