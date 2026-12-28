// Build Struct's native Rust video compositor (native/media-render) and copy
// the binary to native/media-render/dist/ where electron-builder picks it up
// as an extraResource (see package.json "build.extraResources").
// Usage: npm run build:media-render   (requires cargo; no-op with a warning
// when cargo is absent so unrelated builds keep working.)
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const crate = join(root, "native", "media-render");
const exeName = process.platform === "win32" ? "struct-media-render.exe" : "struct-media-render";

const cargo = spawnSync("cargo", ["--version"], { encoding: "utf8" });
if (cargo.error || cargo.status !== 0) {
  console.warn("[media-render] cargo not found — skipping native compositor build (ffmpeg fallback will be used).");
  process.exit(0);
}
const build = spawnSync("cargo", ["build", "--release"], { cwd: crate, stdio: "inherit" });
if (build.status !== 0) {
  console.error("[media-render] cargo build failed.");
  process.exit(build.status ?? 1);
}
const src = join(crate, "target", "release", exeName);
const dist = join(crate, "dist");
mkdirSync(dist, { recursive: true });
if (existsSync(src)) {
  cpSync(src, join(dist, exeName));
  console.log(`[media-render] copied ${exeName} -> native/media-render/dist/`);
} else {
  console.error("[media-render] built binary not found at", src);
  process.exit(1);
}
