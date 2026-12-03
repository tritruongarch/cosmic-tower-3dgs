/**
 * Cosmic Tower — 180s studio reel player.
 *
 * Two modes, both driven by the viewer's NATIVE animTrack playback
 * (settings-reel-180s.json). No camera math here, no setCameraState.
 *
 *  - Default page (no ?reel): injects one small "Play 180s Reel" button.
 *    The hero view, camera and first-load behaviour are untouched.
 *  - Reel mode (?settings=settings-reel-180s.json&reel=1&noanim&noui):
 *    a clean player overlay — Play/Pause, progress bar with mm:ss / 03:00,
 *    the 6 act names, fullscreen, and an H-key / button hide for clean
 *    screen recording. Canvas input is locked (inputEnabled=false) so a
 *    stray drag cannot knock the camera out of anim mode mid-reel.
 *
 * Playback state is read from viewer.state every frame, so the
 * viewer's own Space key (playPause) stays in sync with this UI.
 */
const REEL_SETTINGS = 'settings-reel-180s.json';
const REEL_TOTAL = 180;

const ACTS = [
    { start: 0, end: 25, name: '01 · Threshold' },
    { start: 25, end: 55, name: '02 · Human Scale' },
    { start: 55, end: 90, name: '03 · Cantilever Study' },
    { start: 90, end: 120, name: '04 · Cliff & Void' },
    { start: 120, end: 155, name: '05 · Cosmic Axis' },
    { start: 155, end: 180, name: '06 · Resolution' },
];

const fmt = (s) => {
    s = Math.max(0, Math.min(REEL_TOTAL, s));
    const m = Math.floor(s / 60);
    const ss = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};

const actAt = (t) => ACTS.find((a) => t >= a.start && t < a.end) ?? ACTS[ACTS.length - 1];

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

/* ---------------- default page: just the entry button ---------------- */
function injectEntryButton() {
    const url = new URL(location.href);
    url.searchParams.set('settings', REEL_SETTINGS);
    url.searchParams.set('reel', '1');
    url.searchParams.set('noanim', '');
    url.searchParams.set('noui', '');
    const a = el('a', 'ct-reel-entry', '▶  180s Reel');
    a.href = url.toString();
    a.title = 'Play the 180-second studio reel';
    document.body.appendChild(a);
}

/* ---------------- reel mode ---------------- */
async function initReelMode() {
    const params = new URLSearchParams(location.search);
    if (params.get('settings') !== REEL_SETTINGS) {
        // Reel mode requested without the reel track: reload with it.
        params.set('settings', REEL_SETTINGS);
        params.set('noanim', '');
        params.set('noui', '');
        location.replace(`${location.pathname}?${params.toString()}`);
        return;
    }

    // --- overlay DOM ---
    const root = el('div', 'ct-reel');
    const topbar = el('div', 'ct-reel-top');
    topbar.append(
        el('span', 'ct-reel-title', 'COSMIC TOWER — 180s STUDIO REEL'),
        el('span', 'ct-reel-act', '01 · Threshold'),
    );
    const exitBtn = el('button', 'ct-reel-exit', '✕  Exit reel');
    exitBtn.title = 'Back to the hero view';
    exitBtn.addEventListener('click', () => {
        location.href = location.pathname;
    });
    topbar.appendChild(exitBtn);
    root.appendChild(topbar);

    const center = el('button', 'ct-reel-center', '▶');
    center.title = 'Play the reel (or press Space)';
    root.appendChild(center);

    const loading = el('div', 'ct-reel-loading', 'Loading Cosmic Tower…');
    root.appendChild(loading);

    const bar = el('div', 'ct-reel-bar');
    const playBtn = el('button', 'ct-reel-play', '▶');
    playBtn.title = 'Play / Pause (Space)';
    const track = el('div', 'ct-reel-track');
    const fill = el('div', 'ct-reel-fill');
    const knob = el('div', 'ct-reel-knob');
    track.append(fill, knob);
    const time = el('span', 'ct-reel-time', '00:00 / 03:00');
    const actLabel = el('span', 'ct-reel-actlabel', '01 · Threshold');
    const hideBtn = el('button', 'ct-reel-mini', 'Hide UI (H)');
    hideBtn.title = 'Hide all interface for clean screen recording (H to bring back)';
    const fsBtn = el('button', 'ct-reel-mini', '⛶ Fullscreen');
    fsBtn.title = 'Fullscreen (F)';
    bar.append(playBtn, track, time, actLabel, hideBtn, fsBtn);
    root.appendChild(bar);

    const hint = el('div', 'ct-reel-hint', 'Space — play / pause · H — hide interface · F — fullscreen');
    root.appendChild(hint);
    document.body.appendChild(root);

    // --- viewer handle (createViewer returns a handle {app, state, events,
    // seek, ...} — NOT the Viewer instance; state is the observed state obj) ---
    let viewer = null;
    for (let i = 0; i < 150 && !viewer; i++) {
        const v = window.__ctViewer;
        if (v && v.state && typeof v.seek === 'function') viewer = v;
        if (!viewer) await new Promise((r) => setTimeout(r, 100));
    }
    if (!viewer) {
        loading.textContent = 'Reel player could not reach the viewer. Reload the page.';
        return;
    }
    const state = viewer.state;

    // Lock canvas input so a stray drag cannot knock the camera out of
    // anim mode (viewer fires 'interrupt' on canvas input). Our own DOM
    // controls and the H/F keys below are unaffected.
    state.inputEnabled = false;

    // wait for the first rendered frame (state.loaded flips on firstFrame)
    for (let i = 0; i < 300 && !state.loaded; i++) {
        await new Promise((r) => setTimeout(r, 100));
    }
    loading.remove();

    const isEnded = () => state.animationTime >= REEL_TOTAL - 0.05;
    const setPaused = (p) => {
        state.animationPaused = p;
    };

    const play = () => {
        if (isEnded()) viewer.seek(0);
        setPaused(false);
    };
    const pause = () => setPaused(true);
    const toggle = () => (state.animationPaused ? play() : pause());

    playBtn.addEventListener('click', (e) => {
        toggle();
        e.currentTarget.blur(); // keep Space from double-toggling via focus
    });
    center.addEventListener('click', (e) => {
        toggle();
        e.currentTarget.blur();
    });
    hideBtn.addEventListener('click', () => setChromeHidden(true));
    fsBtn.addEventListener('click', () => toggleFullscreen());

    track.addEventListener('pointerdown', (e) => {
        const r = track.getBoundingClientRect();
        const t = ((e.clientX - r.left) / r.width) * REEL_TOTAL;
        viewer.seek(Math.max(0, Math.min(REEL_TOTAL, t)));
    });

    let chromeHidden = false;
    function setChromeHidden(h) {
        chromeHidden = h;
        root.classList.toggle('ct-chrome-hidden', h);
    }
    function toggleFullscreen() {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'h' || e.key === 'H') setChromeHidden(!chromeHidden);
        else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
        else if (e.code === 'Space') {
            // Space is ours in reel mode: the viewer routes its own Space
            // shortcut through canvas/keyboard input, which we locked with
            // inputEnabled=false (so a stray drag can't knock the camera out
            // of anim mode). Prevent the browser's button-activation on Space
            // so a focused button can't double-toggle with this handler.
            e.preventDefault();
            if (document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            }
            toggle();
        }
    });

    // Auto-hide the bottom bar while playing (3.5 s without mouse move);
    // any mouse movement brings it back. The top bar stays for the act name.
    let idleTimer = null;
    const poke = () => {
        root.classList.remove('ct-idle');
        clearTimeout(idleTimer);
        if (!state.animationPaused) {
            idleTimer = setTimeout(() => root.classList.add('ct-idle'), 3500);
        }
    };
    document.addEventListener('mousemove', poke);
    document.addEventListener('pointerdown', poke);

    // --- clock loop: read the viewer's own animation time ---
    const actTop = root.querySelector('.ct-reel-act');
    let lastPaused = true;
    const tick = () => {
        const t = state.animationTime ?? 0;
        const dur = state.animationDuration || REEL_TOTAL;
        const paused = state.animationPaused;
        const ended = isEnded();
        time.textContent = `${fmt(t)} / ${fmt(dur)}`;
        const act = actAt(t);
        actLabel.textContent = act.name;
        actTop.textContent = act.name;
        fill.style.width = `${(t / dur) * 100}%`;
        knob.style.left = `${(t / dur) * 100}%`;
        playBtn.textContent = paused ? '▶' : '❚❚';
        center.textContent = ended ? '↻' : '▶';
        center.classList.toggle('ct-hidden', !paused);
        center.title = ended ? 'Replay the reel' : 'Play the reel (or press Space)';
        if (lastPaused !== paused) {
            lastPaused = paused;
            poke(); // any pause/play change restores the chrome (paused never hides)
        }
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

if (new URLSearchParams(location.search).has('reel')) {
    initReelMode();
} else {
    injectEntryButton();
}
