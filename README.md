# Cosmic Tower — 3D Gaussian Splatting Viewer

Interactive 3D viewer of the **Cosmic Tower** — a nebula-vortex glass tower world
built from a single 16K hero image (DNA Merge #5, "The Tower Beneath the Nebula
Wall"). Open the viewer: GitHub Pages serves `index.html` from this repository
root. Plain URL = static hero lock; `?settings=settings-reel.json` = the 20 s
camera reel.

## What is in here

- `index.html` / `index.js` / `index.css` — PlayCanvas SuperSplat viewer
  (unbundled). `index.html` reassembles `index.sog` from base64 chunks
  (`sog/part-*.b64`) because the deploy path cannot carry binary files.
- `settings.json` — viewer settings; hero camera position `[13,-6,30]`,
  target `[17,-1,0]`, vertical FOV `84.87°`. Orbit clamps (in `index.js`):
  yaw `[-38.0, +14.0]`, pitch `[-1.5, +12.0]`.
- `settings-reel.json` — the 20 s reel (`cosmic-tower-reel-20s`, 6 keyframes
  @60 fps): push-in on the ledge man → pull-back + right arc → left arc +
  tilt-up → hero lock. A 3-act reveal: human scale → architectural scale →
  cosmic scale (the Earth disc is deliberately hidden in beats 1–2).
- `skydome-mount.js` — mounts the hybrid skybox: `skydome_raw.glb`
  (500 m dome patch, ±60°/±55°) + the sky plate texture. Both binaries are
  stored as base64 chunks (`glb/part-00.b64`, `tex/part-00..04.b64`) and
  reassembled in the mount into blob URLs — same pattern as the `.sog`
  chunks, because the deploy path cannot carry binary files.
- `sky-4096-ap.webp` — the sky plate, 2304×4096 lossless WebP (4,516,466 B),
  aspect-preserved 9:16. Texture wrap is `ADDRESS_MIRRORED_REPEAT` (4B-5
  streak fix), mipmaps off, min/mag `FILTER_LINEAR`, `useTonemap` false.
- `sog/part-*.b64` — the scene (`index.sog`, 3,596,122 B, 215,916 Gaussians,
  3 SH bands) split into 1 MiB base64 chunks. Reassembly is SHA-256 verified
  at build time (`chunk_binary.sh`, `swap_sog.sh`).

Decoded asset payload: 7.84 MB (sog 3.60 + GLB 0.11 + texture 4.52) — under
the 25 MB gate. Repository snapshot is ~15.1 MB (base64 chunk overhead).

## Pipeline (free, GitHub only)

1. Depth-Anything-V2 (Stage 0, Gate 0 PASS)
2. ViewCrafter multi-view diffusion (Stage 1, Gate 1 PASS, 106/150 frames)
3. COLMAP (Stage 2, Gate 2 PARTIAL: 106/106 registered, 10,846 points)
4. gaussian-splatting train, 30k iters (Stage 3, Gate 3 FAIL: PSNR 22.63 dB —
   single-pass 3DGS cannot reproduce the detailed sky plate at any tested
   point density; see below)
5. Blender multi-view renders (108 train + 12 test, 1080×1920, 64sp + OIDN)
   + retrain (Stage 5/6, Gate 3 FAIL at iter-7000: 24.00 dB; Max-Detail
   235k-point run: 26.67 dB — the 500 m sky dome still smears)
6. **Stage 4B Hybrid Skybox (the fix that shipped):** strip the Zone B dome
   Gaussians (r > 150 m from the Zone A centroid + opacity < 0.06 →
   215,916 splats kept), mount the verified 16K plate as a skydome mesh
   behind the splats. Tower sharp, zero halo fringes, plate sky.
7. Gates 4B-2 → 4B-5 (all local, 0 Colab units): orientation fix (pure
   Y-180 rigid rotation, `(0,180,0)` on splats + skydome), clamp tightening
   for frame edges (Neon boundary decision: yaw `[-38,14]`, pitch
   `[-1.5,12]`), reel re-authored onto the true 4B hero, UV-streak fix
   (mirrored-repeat wrap + 4 px border clean).

## Verified numbers (Gate 4B-5, 2 Dec 2026)

- All 4 clamp corners: **0.0% black void** (c3 triangle 25.5% → 12.75% →
  0.45% dark-cliff residual across 4B-2 → 4B-3 → 4B-4).
- Hero: PSNR **15.74 dB** vs the Blender hero; bit-identical to the 4B-4
  hero except 5 pixels at the extreme left edge (border clean).
- Reel probes (t = 0/5/10/15/19.9 s): **0% black void** at all 5; the
  white zigzag + grey smear streaking at t10 is gone (mirrored nebula
  clouds instead, no mirror seam visible).
- 60 FPS / <4 s load are **not measured on this VM** (SwiftShader throttles
  to ~0.1 FPS) — verify on a real GPU after publish.

## Known limits (honest numbers)

- **Hero PSNR 15.74 dB vs the Blender render.** The splat tower is sharp
  and the plate sky is the 16K original, but the splat side is a
  reconstruction, not the render — expect softness on close inspection.
- The Earth disc is soft/pale at hero (~60 px on screen) though continents
  are visible; it is deliberately out of frame in reel beats 1–2.
- The nebula plate's own painted horizontal cloud structure is visible on
  the far left at wide-FOV yaw extremes (mirrored, soft — not an artifact).
- `?tex=4096`, `?tex=8k`, `?sky=yup` debug params reference files that are
  NOT in this payload (kept out deliberately); they will fail to load on
  the published site. Default path (`?tex=ap`, `skydome_raw.glb`) is fully
  chunked and verified.
- The `viewer/` directory in the build workspace (not in this repo) is the
  local direct-load reference copy; `gh-pages/` is the deployable chunked
  form. They differ only in how binaries are delivered.
