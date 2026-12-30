// Build the Blood fs-search sidecar (native/blood/fs-search) and copy the
// binary to dist/ for electron-builder extraResources (see package.json).
// Usage: npm run build:blood-fs-search  (requires the Blood toolchain;
// no-op with a warning when absent so other builds keep working.)
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "native", "blood", "fs-search");
const exeName = process.platform === "win32" ? "struct-fs-search.exe" : "struct-fs-search";

const candidates = [
  process.env.BLOOD_BIN,
  join(homedir(), ".blood", "bin", "blood"),
  "blood",
].filter(Boolean);
let blood = null;
for (const c of candidates) {
  const probe = spawnSync(c, ["--version"], { encoding: "utf8" });
  if (!probe.error && probe.status === 0) { blood = c; break; }
}
if (!blood) {
  console.warn("[blood-fs-search] blood toolchain not found — skipping (JS fallback will be used).");
  process.exit(0);
}
const dist = join(pkg, "dist");
mkdirSync(dist, { recursive: true });
const built = join(pkg, exeName);
const build = spawnSync(blood, ["build", "--release", "-o", join(dist, exeName)], { cwd: pkg, stdio: "inherit" });
if (build.status !== 0) {
  console.error("[blood-fs-search] blood build failed.");
  process.exit(build.status ?? 1);
}
if (!existsSync(join(dist, exeName))) {
  console.error("[blood-fs-search] binary not produced in dist/");
  process.exit(1);
}
console.log(`[blood-fs-search] built ${exeName} -> native/blood/fs-search/dist/`);
void built;
