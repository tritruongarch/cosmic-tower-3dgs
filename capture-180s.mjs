#!/usr/bin/env node
/**
 * Cosmic Tower 180s studio reel — frame-by-frame capture for Trí's laptop.
 *
 * Method (Neon-confirmed 3/12/2026): animTrack + window.scrubTo(t) + screenshot.
 * setCameraState is NOT used — it silently drops FOV in orbit mode.
 * Runs HEADED (visible window) so the real GPU renders and Trí can
 * screen-record the session (OBS) for the BTS cut.
 *
 *   node capture-180s.mjs --check            # 1-pose rAF convergence check, locks raf-count.json
 *   node capture-180s.mjs --shot 2           # capture one shot (resumable: existing frames are skipped)
 *   node capture-180s.mjs --all              # capture all 6 shots (~5,550 frames, ~14-19 min on a real GPU)
 *   node capture-180s.mjs --all --format jpeg# same, JPEG q95 (~2 GB total instead of ~12 GB PNG)
 *   node capture-180s.mjs --all --raf 8      # force a settle count (default: locked value, else 8)
 *   node capture-180s.mjs --all --chrome     # use installed Google Chrome instead of Playwright Chromium
 *
 * Requires: node >= 18, `npm install playwright pngjs`, `npx playwright install chromium`.
 * Track files live on the site: settings-shot01.json .. settings-shot06.json
 * (https://tritruongarch.github.io/cosmic-tower-3dgs/).
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const BASE = 'https://tritruongarch.github.io/cosmic-tower-3dgs/';
const VIEWPORT = { width: 1080, height: 1920 };
const FPS = 30;
const DEFAULT_RAF = 8;

const args = process.argv.slice(2);
const opt = {
  check: args.includes('--check'),
  all: args.includes('--all'),
  shot: (() => { const i = args.indexOf('--shot'); return i >= 0 ? parseInt(args[i + 1], 10) : 0; })(),
  raf: (() => { const i = args.indexOf('--raf'); return i >= 0 ? parseInt(args[i + 1], 10) : 0; })(),
  format: (() => { const i = args.indexOf('--format'); return i >= 0 ? args[i + 1] : 'png'; })(),
  out: (() => { const i = args.indexOf('--out'); return i >= 0 ? args[i + 1] : 'frames'; })(),
  chrome: args.includes('--chrome'),
};

function log(...a) { console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a); }

function loadRafCount() {
  if (opt.raf > 0) return opt.raf;
  try {
    const v = JSON.parse(fs.readFileSync('raf-count.json', 'utf8')).raf;
    if (v > 0) return v;
  } catch (_) { /* no locked value yet */ }
  return DEFAULT_RAF;
}

// PSNR between two PNG buffers (RGB channels). Infinity when identical.
function psnr(bufA, bufB) {
  const a = PNG.sync.read(bufA);
  const b = PNG.sync.read(bufB);
  if (a.width !== b.width || a.height !== b.height) throw new Error('size mismatch');
  let sse = 0;
  const n = a.width * a.height * 3;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a.data[i + c] - b.data[i + c];
      sse += d * d;
    }
  }
  const mse = sse / n;
  if (mse === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / mse);
}

async function waitRafs(page, n) {
  await page.evaluate((count) => new Promise((res) => {
    let c = 0;
    const tick = () => { if (++c >= count) res(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), n);
}

async function openShot(browser, shotNo) {
  const page = await browser.newPage({ viewport: VIEWPORT });
  const url = `${BASE}?settings=settings-shot${String(shotNo).padStart(2, '0')}.json&noui`;
  log(`shot ${shotNo}: loading ${url}`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => typeof window.scrubTo === 'function', { timeout: 60000 });
  await page.waitForTimeout(3000); // let SOG chunks + first frame settle
  return page;
}

async function shotFrameCount(shotNo) {
  const res = await fetch(`${BASE}settings-shot${String(shotNo).padStart(2, '0')}.json`);
  if (!res.ok) throw new Error(`track settings-shot${String(shotNo).padStart(2, '0')}.json not on site (HTTP ${res.status}) — wait for Pages rebuild (~2 min)`);
  const doc = await res.json();
  const track = doc.animTracks[0];
  return Math.round(track.duration * track.frameRate);
}

async function runCheck(browser) {
  const page = await openShot(browser, 1);
  const counts = [2, 4, 6, 8, 10];
  const shots = [];
  for (const n of counts) {
    await page.evaluate(() => window.scrubTo(0));
    await waitRafs(page, n);
    const buf = await page.screenshot({ type: 'png' });
    shots.push({ n, buf });
    log(`check: captured t=0 after ${n} rAFs (${(buf.length / 1024).toFixed(0)} KB)`);
  }
  log('check: PSNR between consecutive captures (converged when > 50 dB):');
  let locked = DEFAULT_RAF;
  for (let i = 1; i < shots.length; i++) {
    const p = psnr(shots[i - 1].buf, shots[i].buf);
    const label = Number.isFinite(p) ? p.toFixed(2) + ' dB' : 'inf dB (identical)';
    log(`  ${shots[i - 1].n} -> ${shots[i].n} rAFs: ${label}`);
    if (p > 50 && locked === DEFAULT_RAF) locked = shots[i].n;
  }
  fs.writeFileSync('raf-count.json', JSON.stringify({ raf: locked, checkedAt: new Date().toISOString() }, null, 2));
  log(`check: LOCKED settle = ${locked} rAFs (saved to raf-count.json)`);
  await page.close();
  return locked;
}

async function runShot(browser, shotNo, rafCount) {
  const total = await shotFrameCount(shotNo);
  const dir = path.join(opt.out, `shot${String(shotNo).padStart(2, '0')}`);
  fs.mkdirSync(dir, { recursive: true });
  const page = await openShot(browser, shotNo);
  const ext = opt.format === 'jpeg' ? 'jpg' : 'png';
  const t0 = Date.now();
  let done = 0;
  for (let i = 0; i < total; i++) {
    const file = path.join(dir, `frame_${String(i).padStart(5, '0')}.${ext}`);
    if (fs.existsSync(file)) { done++; continue; } // resume: skip captured frames
    await page.evaluate((t) => window.scrubTo(t), i / FPS);
    await waitRafs(page, rafCount);
    await page.screenshot({ path: file, type: opt.format === 'jpeg' ? 'jpeg' : 'png', ...(opt.format === 'jpeg' ? { quality: 95 } : {}) });
    done++;
    if (done % 50 === 0 || done === total) {
      const el = (Date.now() - t0) / 1000;
      const eta = done > 0 ? (el / done) * (total - done) : 0;
      log(`shot ${shotNo}: ${done}/${total} frames (${(100 * done / total).toFixed(1)}%, ${(done / el).toFixed(2)} fps, ETA ${Math.round(eta / 60)}m ${Math.round(eta % 60)}s)`);
    }
  }
  const mins = ((Date.now() - t0) / 60000).toFixed(1);
  log(`shot ${shotNo}: DONE ${total} frames in ${mins} min -> ${dir}`);
  await page.close();
}

(async () => {
  if (!opt.check && !opt.all && !opt.shot) {
    console.log('Usage: node capture-180s.mjs --check | --shot N | --all [--raf N] [--format png|jpeg] [--out dir] [--chrome]');
    process.exit(1);
  }
  if (opt.format !== 'png' && opt.format !== 'jpeg') throw new Error('--format must be png or jpeg');
  const browser = await chromium.launch({
    headless: false, // HEADED: real GPU + screen-recordable (OBS)
    channel: opt.chrome ? 'chrome' : undefined,
    args: ['--window-size=1080,1920'],
  });
  try {
    let rafCount = loadRafCount();
    if (opt.check) rafCount = await runCheck(browser);
    const shots = opt.all ? [1, 2, 3, 4, 5, 6] : opt.shot ? [opt.shot] : [];
    for (const n of shots) await runShot(browser, n, rafCount);
    log('ALL DONE. Next: eye-check the first frames of each shot (esp. shot02 frame_00000: tight 58-degree shot, seated figure large), then zip the frames/ folder and send it to Muse for assembly.');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
