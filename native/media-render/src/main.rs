//! struct-media-render — Struct's native video compositor.
//!
//! Pipeline contract (used by the Media Editor export):
//!   ffmpeg (decode + base adjustments) ──rawvideo RGBA──▶ struct-media-render
//!   struct-media-render ──rawvideo RGBA──▶ ffmpeg (speed/fades + encode/mux)
//!
//! stdin : raw RGBA frames, exactly width*height*4 bytes each, no headers.
//! stdout: composited raw RGBA frames, same size, written as processed.
//! stderr: diagnostics only (stdout is pure frame data).
//! plan  : --plan <path.json> with {width,height,fps,effects[],overlays[]}
//!         (the same VideoOverlay shapes the editor state carries; times are
//!         seconds relative to the trimmed clip start).
//!         Optional --font <path.ttf> overrides the system font search.
//!
//! This owns the picture: effect presets, timed text/shape/sticker/image
//! overlays and their enter/exit animations are rendered here, per frame,
//! instead of being expressed as ffmpeg filter strings. GPU (wgpu) is the
//! planned v2 for the per-pixel effects; v1 is optimized scalar Rust.

use std::io::{self, Read, Write};
use std::process::exit;

use image::{DynamicImage, GenericImageView, ImageReader};
use serde::Deserialize;

// ── Plan types (mirror MediaEditorVideoState in mediaEditorState.ts) ───────

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub width: u32,
    pub height: u32,
    #[serde(default = "default_fps")]
    pub fps: f32,
    #[serde(default)]
    pub effects: Vec<String>,
    #[serde(default)]
    pub overlays: Vec<Overlay>,
}
fn default_fps() -> f32 {
    30.0
}

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Overlay {
    pub kind: String,
    // text / sticker
    pub text: Option<String>,
    pub emoji: Option<String>,
    // image
    pub path: Option<String>,
    // shape
    pub shape: Option<String>,
    pub filled: Option<bool>,
    pub thickness: Option<f32>,
    pub opacity: Option<f32>,
    // shared
    pub x: f32,
    pub y: f32,
    pub width: Option<f32>,
    pub height: Option<f32>,
    pub size: Option<f32>,
    pub color: Option<String>,
    pub bg_color: Option<String>,
    pub bg_opacity: Option<f32>,
    pub start_secs: f32,
    pub end_secs: f32,
    pub anim_in: Option<String>,
    pub anim_out: Option<String>,
}

impl Overlay {
    fn bg(&self) -> Option<(String, f32)> {
        let c = self.bg_color.clone()?;
        let o = self.bg_opacity.unwrap_or(0.55);
        Some((c, o.clamp(0.0, 1.0)))
    }
    fn anim_in(&self) -> &str {
        self.anim_in.as_deref().unwrap_or("none")
    }
    fn anim_out(&self) -> &str {
        self.anim_out.as_deref().unwrap_or("none")
    }
}

fn parse_color(s: &str) -> (u8, u8, u8) {
    let h = s.trim().trim_start_matches('#');
    if h.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&h[0..2], 16),
            u8::from_str_radix(&h[2..4], 16),
            u8::from_str_radix(&h[4..6], 16),
        ) {
            return (r, g, b);
        }
    }
    (255, 255, 255)
}

fn prog(t: f32, s: f32, e: f32, is_in: bool) -> f32 {
    let d = 0.5f32;
    if is_in {
        ((t - s) / d).clamp(0.0, 1.0)
    } else {
        ((e - t) / d).clamp(0.0, 1.0)
    }
}

struct AnimFactors {
    alpha: f32,
    dx: f32,
    dy: f32,
    scale: f32,
}

fn anim_factors(ov: &Overlay, t: f32, w: f32, h: f32) -> AnimFactors {
    let s = ov.start_secs;
    let e = ov.end_secs;
    let pin = prog(t, s, e, true);
    let pout = prog(t, s, e, false);
    let mut alpha = 1.0f32;
    if ov.anim_in() == "fade" {
        alpha *= pin;
    }
    if ov.anim_out() == "fade" {
        alpha *= pout;
    }
    let mut dx = 0.0f32;
    let mut dy = 0.0f32;
    if ov.anim_in() == "slide_left" {
        dx -= (1.0 - pin) * 0.25 * w;
    }
    if ov.anim_out() == "slide_left" {
        dx -= (1.0 - pout) * 0.25 * w;
    }
    if ov.anim_in() == "slide_up" {
        dy += (1.0 - pin) * 0.12 * h;
    }
    if ov.anim_out() == "slide_up" {
        dy -= (1.0 - pout) * 0.12 * h;
    }
    if ov.anim_in() == "bounce" {
        let dt = (t - s).max(0.0);
        dy -= ((t - s) * 7.0).sin().abs() * 14.0 * (h / 720.0) / (1.0 + dt * 1.5);
    }
    let mut scale = 1.0f32;
    if ov.anim_in() == "pop" {
        scale *= 0.4 + 0.6 * pin;
    }
    if ov.anim_out() == "pop" {
        scale *= 0.4 + 0.6 * pout;
    }
    AnimFactors { alpha: alpha.clamp(0.0, 1.0), dx, dy, scale }
}

// ── Frame helpers ───────────────────────────────────────────────────────────

fn blend_px(frame: &mut [u8], w: u32, x: i32, y: i32, src: (u8, u8, u8), a: f32) {
    if x < 0 || y < 0 || x as u32 >= w {
        return;
    }
    let idx = ((y as u32 * w + x as u32) * 4) as usize;
    if idx + 4 > frame.len() {
        return;
    }
    let ia = 1.0 - a;
    frame[idx] = (src.0 as f32 * a + frame[idx] as f32 * ia).round().clamp(0.0, 255.0) as u8;
    frame[idx + 1] = (src.1 as f32 * a + frame[idx + 1] as f32 * ia).round().clamp(0.0, 255.0) as u8;
    frame[idx + 2] = (src.2 as f32 * a + frame[idx + 2] as f32 * ia).round().clamp(0.0, 255.0) as u8;
}

fn fill_rect(frame: &mut [u8], w: u32, h: u32, x0: i32, y0: i32, rw: i32, rh: i32, c: (u8, u8, u8), a: f32) {
    let x_lo = x0.max(0);
    let y_lo = y0.max(0);
    let x_hi = (x0 + rw).min(w as i32);
    let y_hi = (y0 + rh).min(h as i32);
    for yy in y_lo..y_hi {
        for xx in x_lo..x_hi {
            blend_px(frame, w, xx, yy, c, a);
        }
    }
}

// ── Effects ─────────────────────────────────────────────────────────────────

struct EffectCtx {
    vignette_map: Vec<f32>,
}

impl EffectCtx {
    fn new(w: u32, h: u32) -> Self {
        let mut map = Vec::with_capacity((w * h) as usize);
        let cx = w as f32 / 2.0;
        let cy = h as f32 / 2.0;
        let maxd = (cx * cx + cy * cy).sqrt().max(1.0);
        for y in 0..h {
            for x in 0..w {
                let dx = x as f32 - cx;
                let dy = y as f32 - cy;
                let d = (dx * dx + dy * dy).sqrt() / maxd; // 0 center → 1 corner
                let interior = ((d - 0.55) / 0.45).clamp(0.0, 1.0);
                map.push(1.0 - 0.65 * interior * interior);
            }
        }
        EffectCtx { vignette_map: map }
    }
}

fn rng_hash(mut x: u32) -> u32 {
    // xorshift32 finalizer — deterministic per (frame, pixel, channel)
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    x.wrapping_mul(0x9E3779B1)
}

fn apply_effects(frame: &mut [u8], w: u32, h: u32, frame_idx: u64, effects: &[String], ctx: &EffectCtx) {
    let np = (w * h) as usize;
    let has = |id: &str| effects.iter().any(|e| e == id);
    // Channel-grade effects first (cheap, independent per pixel).
    let vintage = has("vintage");
    let warm = has("warm") || vintage;
    let cool = has("cool");
    if warm || cool || vintage {
        for px in frame.chunks_exact_mut(4) {
            let (mut r, mut g, mut b) = (px[0] as f32, px[1] as f32, px[2] as f32);
            if vintage {
                let (or_, og, ob) = (r, g, b);
                r = 0.393 * or_ + 0.769 * og + 0.189 * ob;
                g = 0.349 * or_ + 0.686 * og + 0.172 * ob;
                b = 0.272 * or_ + 0.534 * og + 0.131 * ob;
            }
            if warm && !vintage {
                r += 14.0;
                g += 6.0;
                b -= 14.0;
            }
            if cool {
                r -= 12.0;
                g -= 3.0;
                b += 14.0;
            }
            px[0] = r.clamp(0.0, 255.0) as u8;
            px[1] = g.clamp(0.0, 255.0) as u8;
            px[2] = b.clamp(0.0, 255.0) as u8;
        }
    }
    if has("pixelate") {
        let block = 6usize;
        let mut small: Vec<(u32, u32, u32, u32)> = Vec::new();
        let sw = (w as usize).div_ceil(block);
        small.resize(sw * (h as usize).div_ceil(block), (0, 0, 0, 0));
        for by in 0..(h as usize).div_ceil(block) {
            for bx in 0..sw {
                let (mut sr, mut sg, mut sb, mut n) = (0u32, 0u32, 0u32, 0u32);
                for yy in by * block..((by + 1) * block).min(h as usize) {
                    for xx in bx * block..((bx + 1) * block).min(w as usize) {
                        let i = (yy * w as usize + xx) * 4;
                        sr += frame[i] as u32;
                        sg += frame[i + 1] as u32;
                        sb += frame[i + 2] as u32;
                        n += 1;
                    }
                }
                if n > 0 {
                    small[by * sw + bx] = (sr / n, sg / n, sb / n, 1);
                }
            }
        }
        for y in 0..h as usize {
            for x in 0..w as usize {
                let s = small[(y / block) * sw + x / block];
                let i = (y * w as usize + x) * 4;
                frame[i] = s.0 as u8;
                frame[i + 1] = s.1 as u8;
                frame[i + 2] = s.2 as u8;
            }
        }
    }
    if has("glitch") {
        // RGB channel split + occasional displaced row bands (deterministic).
        let src = frame.to_vec();
        let wu = w as usize;
        for y in 0..h as usize {
            let row_off: i32 = if (y + (frame_idx as usize * 3)) % 47 < 6 { 12 } else { 0 };
            for x in 0..wu {
                let i = (y * wu + x) * 4;
                let clamp_x = |v: i32| v.clamp(0, w as i32 - 1) as usize;
                frame[i] = src[(y * wu + clamp_x(x as i32 + 7 + row_off)) * 4];
                frame[i + 2] = src[(y * wu + clamp_x(x as i32 - 7 + row_off)) * 4];
                frame[i + 1] = src[(y * wu + clamp_x(x as i32 + row_off)) * 4 + 1];
            }
        }
    }
    if has("sharpen") {
        let src = frame.to_vec();
        let wu = w as usize;
        let hu = h as usize;
        for y in 0..hu {
            for x in 0..wu {
                let xm = x.saturating_sub(1);
                let xp = (x + 1).min(wu - 1);
                let ym = y.saturating_sub(1);
                let yp = (y + 1).min(hu - 1);
                let at = |xx: usize, yy: usize, c: usize| src[(yy * wu + xx) * 4 + c] as i32;
                let i = (y * wu + x) * 4;
                for c in 0..3 {
                    let center = at(x, y, c);
                    let blur = (at(xm, y, c) + at(xp, y, c) + at(x, ym, c) + at(x, yp, c)) / 4;
                    frame[i + c] = (center + (center - blur)).clamp(0, 255) as u8;
                }
            }
        }
    }
    if has("vignette") || vintage {
        let strength = if vintage { 0.55 } else { 1.0 };
        for (i, px) in frame.chunks_exact_mut(4).enumerate() {
            let f = 1.0 - (1.0 - ctx.vignette_map[i]) * strength;
            px[0] = (px[0] as f32 * f) as u8;
            px[1] = (px[1] as f32 * f) as u8;
            px[2] = (px[2] as f32 * f) as u8;
        }
    }
    if has("grain") || vintage {
        let amp = if vintage { 9.0 } else { 15.0 };
        let seed_base = (frame_idx as u32).wrapping_mul(0x85EBCA6B) ^ 0x27D4EB2F;
        for (i, px) in frame.chunks_exact_mut(4).enumerate() {
            for c in 0..3 {
                let n = rng_hash(seed_base ^ ((i as u32) << 3) ^ c as u32) % 1000;
                let delta = (n as f32 / 1000.0 - 0.5) * 2.0 * amp;
                px[c] = (px[c] as f32 + delta).clamp(0.0, 255.0) as u8;
            }
        }
    }
    if has("letterbox") {
        let target_h = ((w as f32) / 2.35).round() as i32;
        let bar = ((h as i32 - target_h) / 2).max(0);
        if bar > 0 {
            for y in 0..bar {
                for x in 0..w as i32 {
                    blend_px(frame, w, x, y, (0, 0, 0), 1.0);
                    blend_px(frame, w, x, h as i32 - 1 - y, (0, 0, 0), 1.0);
                }
            }
        }
    }
    let _ = np;
}

// ── Overlays ────────────────────────────────────────────────────────────────

fn find_font(explicit: Option<&str>) -> Option<Vec<u8>> {
    let mut candidates: Vec<String> = Vec::new();
    if let Some(p) = explicit {
        candidates.push(p.to_string());
    }
    // Linux
    for p in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
        "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    ] {
        candidates.push(p.to_string());
    }
    // Windows
    for p in [
        "C:\\Windows\\Fonts\\arialbd.ttf",
        "C:\\Windows\\Fonts\\arial.ttf",
        "C:\\Windows\\Fonts\\segoeui.ttf",
    ] {
        candidates.push(p.to_string());
    }
    // macOS
    for p in [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial.ttf",
    ] {
        candidates.push(p.to_string());
    }
    // $HOME/.fonts and friends
    if let Ok(home) = std::env::var("HOME") {
        for rel in [
            ".fonts/DejaVuSans-Bold.ttf",
            ".local/share/fonts/DejaVuSans-Bold.ttf",
            ".fonts/NotoSans-Bold.ttf",
        ] {
            candidates.push(format!("{home}/{rel}"));
        }
    }
    candidates.iter().find_map(|p| std::fs::read(p).ok())
}

struct PreparedImage {
    idx: usize,
    rgba: Vec<u8>,
    w: u32,
    h: u32,
}

fn draw_text_overlay(
    frame: &mut [u8],
    w: u32,
    h: u32,
    font: &fontdue::Font,
    text: &str,
    cx: i32,
    cy: i32,
    px: f32,
    color: (u8, u8, u8),
    alpha: f32,
    bg: Option<((u8, u8, u8), f32)>,
) {
    // Measure
    let mut line_w = 0.0f32;
    let mut glyphs: Vec<(fontdue::Metrics, f32)> = Vec::new();
    for ch in text.chars() {
        if ch == ' ' {
            let m = font.metrics('M', px);
            let adv = m.advance_width;
            glyphs.push((font.metrics(ch, px), line_w));
            line_w += adv;
            continue;
        }
        let m = font.metrics(ch, px);
        glyphs.push((m, line_w));
    }
    // Rasterize each glyph and blend; track bounds for the backing box.
    let mut bounds: Option<(i32, i32, i32, i32)> = None;
    let start_x = cx - (line_w / 2.0) as i32;
    let mut drawn: Vec<(i32, i32, fontdue::Metrics, Vec<u8>)> = Vec::new();
    for (ch, (m, xoff)) in text.chars().zip(glyphs.iter()) {
        if ch == ' ' {
            continue;
        }
        let (gm, bitmap) = font.rasterize(ch, px);
        let gx = start_x + (*xoff as i32) + gm.xmin;
        let gy = cy - gm.ymin - gm.height as i32;
        drawn.push((gx, gy, gm, bitmap));
        let b = (gx, gy, gx + gm.width as i32, gy + gm.height as i32);
        bounds = Some(match bounds {
            None => b,
            Some((x0, y0, x1, y1)) => (x0.min(b.0), y0.min(b.1), x1.max(b.2), y1.max(b.3)),
        });
        let _ = m;
    }
    if let (Some((bc, ba)), Some((x0, y0, x1, y1))) = (bg, bounds) {
        let pad = (px * 0.35) as i32;
        fill_rect(frame, w, h, x0 - pad, y0 - pad, (x1 - x0) + pad * 2, (y1 - y0) + pad * 2, bc, ba * alpha);
    }
    for (gx, gy, gm, bitmap) in drawn {
        for row in 0..gm.height {
            for col in 0..gm.width {
                let cov = bitmap[row * gm.width + col] as f32 / 255.0;
                if cov > 0.0 {
                    blend_px(frame, w, gx + col as i32, gy + row as i32, color, cov * alpha);
                }
            }
        }
    }
    let _ = h;
}

fn draw_image_overlay(
    frame: &mut [u8],
    w: u32,
    h: u32,
    img: &PreparedImage,
    x: i32,
    y: i32,
    alpha: f32,
) {
    for row in 0..img.h {
        let yy = y + row as i32;
        if yy < 0 || yy as u32 >= h {
            continue;
        }
        for col in 0..img.w {
            let xx = x + col as i32;
            if xx < 0 || xx as u32 >= w {
                continue;
            }
            let i = ((row * img.w + col) * 4) as usize;
            let sa = img.rgba[i + 3] as f32 / 255.0 * alpha;
            if sa <= 0.0 {
                continue;
            }
            blend_px(frame, w, xx, yy, (img.rgba[i], img.rgba[i + 1], img.rgba[i + 2]), sa);
        }
    }
}

// ── Main loop ───────────────────────────────────────────────────────────────

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut plan_path: Option<String> = None;
    let mut font_path: Option<String> = None;
    let mut it = args.iter().skip(1).peekable();
    while let Some(a) = it.next() {
        match a.as_str() {
            "--plan" => plan_path = it.next().cloned(),
            "--font" => font_path = it.next().cloned(),
            other => eprintln!("warning: ignoring unknown argument {other}"),
        }
    }
    let Some(plan_path) = plan_path else {
        eprintln!("usage: struct-media-render --plan <plan.json> [--font <font.ttf>]");
        exit(2);
    };
    let plan_text = match std::fs::read_to_string(&plan_path) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("cannot read plan {plan_path}: {e}");
            exit(2);
        }
    };
    let plan: Plan = match serde_json::from_str(&plan_text) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("bad plan JSON: {e}");
            exit(2);
        }
    };
    let (w, h) = (plan.width.max(1), plan.height.max(1));
    let fps = if plan.fps > 0.0 { plan.fps } else { 30.0 };
    let frame_bytes = (w * h * 4) as usize;

    // Font (fontdue) — loaded once; text/sticker overlays need it.
    let font = find_font(font_path.as_deref()).and_then(|bytes| fontdue::Font::from_bytes(bytes, fontdue::FontSettings::default()).ok());
    if font.is_none() && plan.overlays.iter().any(|o| o.kind == "text" || o.kind == "sticker") {
        eprintln!("warning: no usable font found; text/sticker overlays will be skipped");
    }

    // Image overlays: load + scale once.
    let mut images: Vec<PreparedImage> = Vec::new();
    for (idx, ov) in plan.overlays.iter().enumerate() {
        if ov.kind != "image" {
            continue;
        }
        let Some(path) = &ov.path else { continue };
        let target_w = ((w as f32) * ov.width.unwrap_or(0.3)).round().max(2.0) as u32;
        match ImageReader::open(path).map_err(|e| image::ImageError::IoError(e)).and_then(|r| r.decode()) {
            Ok(img) => {
                let (iw, ih) = img.dimensions();
                let target_h = ((ih as f32) * (target_w as f32 / iw.max(1) as f32)).round().max(1.0) as u32;
                let resized: DynamicImage = img.resize_exact(target_w, target_h, image::imageops::FilterType::Triangle);
                let rgba = resized.to_rgba8();
                images.push(PreparedImage { idx, w: rgba.width(), h: rgba.height(), rgba: rgba.into_raw() });
            }
            Err(e) => eprintln!("warning: image overlay {idx} ({path}) failed to load: {e}"),
        }
    }

    let ctx = EffectCtx::new(w, h);
    let stdin = io::stdin();
    let mut reader = io::BufReader::with_capacity(1 << 20, stdin.lock());
    let stdout = io::stdout();
    let mut writer = io::BufWriter::with_capacity(1 << 20, stdout.lock());
    let mut frame = vec![0u8; frame_bytes];
    let mut frame_idx: u64 = 0;

    loop {
        // Read exactly one frame; clean EOF at a frame boundary ends the run.
        let mut filled = 0usize;
        while filled < frame_bytes {
            match reader.read(&mut frame[filled..frame_bytes]) {
                Ok(0) => break,
                Ok(n) => filled += n,
                Err(e) => {
                    eprintln!("stdin read error: {e}");
                    exit(1);
                }
            }
        }
        if filled == 0 {
            break;
        }
        if filled < frame_bytes {
            eprintln!("warning: trailing partial frame ({filled}/{frame_bytes} bytes) dropped");
            break;
        }

        let t = frame_idx as f32 / fps;
        apply_effects(&mut frame, w, h, frame_idx, &plan.effects, &ctx);

        for (idx, ov) in plan.overlays.iter().enumerate() {
            if t < ov.start_secs || t > ov.end_secs {
                continue;
            }
            let af = anim_factors(ov, t, w as f32, h as f32);
            if af.alpha <= 0.0 {
                continue;
            }
            match ov.kind.as_str() {
                "text" | "sticker" => {
                    let Some(font) = &font else { continue };
                    let (text, color) = if ov.kind == "text" {
                        (ov.text.clone().unwrap_or_default(), parse_color(ov.color.as_deref().unwrap_or("#ffffff")))
                    } else {
                        (ov.emoji.clone().unwrap_or_default(), (255, 255, 255))
                    };
                    if text.trim().is_empty() {
                        continue;
                    }
                    let size_frac = ov.size.unwrap_or(0.055);
                    let px = ((w as f32) * size_frac * af.scale).max(6.0);
                    let cx = ((ov.x * w as f32) + af.dx).round() as i32;
                    let cy = ((ov.y * h as f32) + af.dy).round() as i32;
                    // Emoji are often missing from monochrome fonts; fontdue
                    // returns an empty glyph for unknowns, so they no-op.
                    draw_text_overlay(
                        &mut frame, w, h, font, &text, cx, cy, px, color, af.alpha,
                        if ov.kind == "text" { ov.bg().map(|(c, o)| (parse_color(&c), o)) } else { None },
                    );
                }
                "shape" => {
                    let color = parse_color(ov.color.as_deref().unwrap_or("#ff3b30"));
                    let opacity = ov.opacity.unwrap_or(1.0).clamp(0.0, 1.0) * af.alpha;
                    let is_line = ov.shape.as_deref() == Some("line");
                    let ow = ov.width.unwrap_or(0.3);
                    let oh = if is_line { (ov.thickness.unwrap_or(0.008) * w as f32 / h as f32).max(0.001) } else { ov.height.unwrap_or(0.2) };
                    let rw = (ow * w as f32 * af.scale).round() as i32;
                    let rh = (oh * h as f32 * af.scale).round() as i32;
                    let x0 = (ov.x * w as f32 + af.dx + (ow * w as f32 - rw as f32) / 2.0).round() as i32;
                    let y0 = (ov.y * h as f32 + af.dy + (oh * h as f32 - rh as f32) / 2.0).round() as i32;
                    let filled = ov.filled.unwrap_or(true) || is_line;
                    if filled {
                        fill_rect(&mut frame, w, h, x0, y0, rw, rh, color, opacity);
                    } else {
                        let th = (((ov.thickness.unwrap_or(0.006) * w as f32) * af.scale).round() as i32).max(1);
                        fill_rect(&mut frame, w, h, x0, y0, rw, th, color, opacity);
                        fill_rect(&mut frame, w, h, x0, y0 + rh - th, rw, th, color, opacity);
                        fill_rect(&mut frame, w, h, x0, y0, th, rh, color, opacity);
                        fill_rect(&mut frame, w, h, x0 + rw - th, y0, th, rh, color, opacity);
                    }
                }
                "image" => {
                    if let Some(img) = images.iter().find(|im| im.idx == idx) {
                        let x = ((ov.x * w as f32) + af.dx).round() as i32;
                        let y = ((ov.y * h as f32) + af.dy).round() as i32;
                        draw_image_overlay(&mut frame, w, h, img, x, y, af.alpha * ov.opacity.unwrap_or(1.0).clamp(0.0, 1.0));
                    }
                }
                _ => {}
            }
        }

        if writer.write_all(&frame).is_err() {
            // Downstream (encoder) closed the pipe — normal early end.
            break;
        }
        frame_idx += 1;
    }
    let _ = writer.flush();
    eprintln!("struct-media-render: composited {frame_idx} frames at {w}x{h}@{fps}");
}
