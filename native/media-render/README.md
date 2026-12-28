# struct-media-render — Struct's native video compositor (Rust)

Owns the picture for Media Editor video exports: whole-clip effect presets
and the timed overlay track (text, shapes, stickers, image picture-in-picture
with enter/exit animations), rendered frame-by-frame in Rust.

ffmpeg is still used for what it's genuinely best at — decoding any codec and
hardware-accelerated encoding/muxing (NVENC/VideoToolbox/VAAPI/QSV via
libx264 today). The pipeline is just pipes:

```
ffmpeg decode (+base adjustments) ── raw RGBA ──▶ struct-media-render ── raw RGBA ──▶ ffmpeg encode (+speed/fades)
```

## Build

```sh
npm run build:media-render   # cargo build --release, copies binary to dist/
```

Packaged builds ship `dist/` via electron-builder `extraResources`
(`package.json` → `media-render/` in resources). Dev builds are found in
`target/release/` too. The app probes `media_render_path` (Electron main) and
falls back to the pure-ffmpeg filter path when the binary is absent
(Windows PowerShell pipelines are v1-excluded).

## Protocol

- **stdin**: raw RGBA frames, `width*height*4` bytes each, no headers.
- **stdout**: composited raw RGBA frames, same size.
- **plan**: `--plan <plan.json>`
  `{width, height, fps, effects:[ids], overlays:[VideoOverlay…]}` — the same
  shapes as `MediaEditorVideoState` in `src/mediaEditorState.ts`; overlay
  times are seconds relative to the trimmed clip start.
- **font**: `--font <path.ttf>` optional; otherwise a built-in search list
  (DejaVu/Liberation/Noto on Linux, Arial/Segoe on Windows, Arial on macOS).

Effects implemented natively: vignette, film grain (deterministic per
frame/pixel), glitch RGB-split + row displacement, pixelate, warm/cool grade,
vintage (sepia matrix + vignette + grain), sharpen (3×3), letterbox 2.35:1.
Animations: fade (alpha ramp), slide_up/slide_left (decaying offsets), pop
(scale), bounce (decaying sine) — mirroring the editor's CSS preview.

Known v1 limits: sticker glyphs render only if the system font has them
(monochrome fonts lack color emoji — CapCut-style emoji stickers need a
color-font rasterizer, planned); effects are scalar CPU (a wgpu GPU pass is
the planned v2); the plan's text uses a single font weight (bold = the bold
font file when found).

## Smoke test

```sh
ffmpeg -f lavfi -i "testsrc2=size=320x180:rate=30:duration=2" -pix_fmt rgba -f rawvideo - \
  | ./target/release/struct-media-render --plan /tmp/plan.json \
  | ffmpeg -f rawvideo -pix_fmt rgba -s 320x180 -r 30 -i - -c:v libx264 out.mp4
```
