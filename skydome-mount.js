// skydome-mount.js — mounts the 4B hybrid skybox (skydome_raw.glb + sky texture)
// into the SuperSplat viewer. Loaded as a module script AFTER createViewer.
// Uses only window.app (exposed by the viewer) + the GLB's own materials.
//
// 4B-2 (Neon fix (c), 2/12): Pure Y-180 rigid rotation.
//   - The viewer bundle now rotates gsplat entities (0,180,0) (patched
//     index.js: loadGsplat + GsafPlayer paths); the skydome gets the same
//     (0,180,0) so it stays aligned. (0,0,180) was SuperSplat's COLMAP
//     Y-down default and flipped the already-Y-up Blender scene upside-down.
//   - Hero camera (new frame): pos [13,-6,30], target [17,-1,0],
//     pitch +9.38, yaw -7.59, roll 0, dist 30.68, fov 84.87. No roll hack:
//     PlayCanvas orbit locks world-up to +Y, so roll in state did nothing.
//   - Orbit clamps (patched index.js, 4B-4): yawRange [-38.0,14.0],
//     pitchRange [-1.5,12.0] (Neon c3 final: yaw max +14 after seeing c3 image; pitch floor -1.5 kills bot-left triangle).
//   - Fix 2 (Earth crispness): 4096px texture (no silent SwiftShader
//     downscale), mipmaps OFF, min/mag FILTER_LINEAR, useTonemap FALSE
//     (plate is already display-referred sRGB; ACES was washing Earth out).
//   - 4B-5 (Neon streak fix): texture wrap ADDRESS_MIRRORED_REPEAT on U+V
//     (was CLAMP_TO_EDGE, which smeared the outermost pixel column into
//     grey horizontal streaks + a white zigzag at wide-FOV yaw extremes)
//     + 4px border feather on the 2304x4096 ap plate (lossless WebP, core
//     bit-identical). Beat 2 kept at +16 (contingency +8 / FOV 74 only if
//     the mirror seam is distracting at t10).
//   - ?tex=4096 -> sky-4096.webp (4096x4096, Neon's literal — SQUASHES the
//     9:16 plate vertically, UVs span [0,1]^2; kept for A/B only).
//     ?tex=ap (default) -> sky-4096-ap.webp (2304x4096, exact 9:16,
//     both dims <=4096, no squash). ?tex=8k -> sky-8k.webp (original).
(function () {
    var texParam = null, skyParam = null, hasSettings = false;
    try {
        var sp = new URLSearchParams(location.search);
        texParam = sp.get('tex');
        skyParam = sp.get('sky');
        hasSettings = sp.has('settings');
    } catch (e) {}
    var GLB_URL = (skyParam === 'yup') ? './skydome_yup.glb' : './skydome_raw.glb';
    var TEX_URL = (texParam === '4096') ? './sky-4096.webp'
        : (texParam === '8k') ? './sky-8k.webp'
        : './sky-4096-ap.webp';
    var LOG = function () { console.log.apply(console, ['[skydome]'].concat([].slice.call(arguments))); };

    function waitForApp(timeoutMs) {
        return new Promise(function (resolve) {
            var t0 = Date.now();
            (function tick() {
                if (window.app) return resolve(window.app);
                if (Date.now() - t0 > (timeoutMs || 60000)) return resolve(null);
                setTimeout(tick, 200);
            })();
        });
    }
    function loadAsset(app, url, type) {
        return new Promise(function (resolve, reject) {
            app.assets.loadFromUrl(url, type, function (err, asset) {
                if (err) reject(new Error('load ' + url + ': ' + err));
                else resolve(asset);
            });
        });
    }
    // Chunked-binary loader (GitHub Pages, Step 7): push_files is UTF-8
    // text only, so sky-4096-ap.webp + skydome_raw.glb are stored as base64
    // chunks (tex/part-NN.b64, glb/part-NN.b64 — same 1,048,575-byte split
    // as the index.sog chunks) and reassembled here into blob URLs before
    // PlayCanvas loads them. PlayCanvas's Http layer is XHR-based, so the
    // index.html fetch interceptor cannot serve these two — the blob URL
    // works for both the texture (Image / createImageBitmap paths) and the
    // GLB container. Bytes are SHA-verified at build time (chunk_binary.sh)
    // and the length is re-checked here, so PlayCanvas receives
    // byte-identical data to the direct-file load. Only the DEFAULT paths
    // are chunked; the ?tex=4096 / ?tex=8k / ?sky=yup debug params still
    // point at direct files that are NOT in the published payload.
    function loadChunkedBlob(dir, byteLength, mimeType) {
        return (async function () {
            var parts = [];
            for (var i = 0; ; i++) {
                var res = await fetch(dir + '/part-' + String(i).padStart(2, '0') + '.b64', { cache: 'no-store' });
                if (!res.ok) break;
                parts.push(await res.text());
            }
            var b64 = parts.join('').replace(/\s+/g, '');
            var bin = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
            if (bin.length !== byteLength) {
                throw new Error('chunk reassembly mismatch for ' + dir + ': got ' + bin.length + ', expected ' + byteLength);
            }
            return URL.createObjectURL(new Blob([bin], { type: mimeType }));
        })();
    }
    async function mount() {
        var app = await waitForApp();
        if (!app) { LOG('window.app never appeared'); return; }
        // Camera far plane must clear the 500 m dome. The viewer's
        // applyCamera rewrites farClip EVERY frame from the .sog bounds
        // (~85-106 m), so a one-time set is overwritten: re-assert it on
        // every update (our handler is registered after the viewer's, so it
        // runs after applyCamera in the same frame) + a slow interval backup.
        var farOverride = function () {
            try {
                var cs = app.root.findComponents ? app.root.findComponents('camera') : [];
                cs.forEach(function (c) { if (c.farClip !== 2000) c.farClip = 2000; });
            } catch (e) {}
        };
        try { app.on('update', farOverride); } catch (e) { LOG('update hook failed:', e); }
        try { setInterval(farOverride, 250); } catch (e) {}
        farOverride();
        LOG('farClip override installed (2000, per-frame)');
        var texAsset, glbAsset;
        try {
            var texUrl = TEX_URL, glbUrl = GLB_URL;
            if (texParam !== '4096' && texParam !== '8k') {
                texUrl = await loadChunkedBlob('./tex', 4516466, 'image/webp');
            }
            if (skyParam !== 'yup') {
                glbUrl = await loadChunkedBlob('./glb', 105904, 'model/gltf-binary');
            }
            var results = await Promise.all([
                loadAsset(app, texUrl, 'texture'),
                loadAsset(app, glbUrl, 'container')
            ]);
            texAsset = results[0];
            glbAsset = results[1];
        } catch (e) { LOG('asset load failed:', e); return; }
        var tex = texAsset.resource;
        // 4B-5 (Neon streak fix, 2/12): ADDRESS_MIRRORED_REPEAT on U and V.
        // The [0,1] UV core stays bit-identical; beyond u=0 / v=1 the GPU
        // mirrors the nebula instead of smearing the outermost pixel column
        // into grey horizontal streaks (CLAMP_TO_EDGE did that). NPOT is
        // fine in WebGL2 with mipmaps:false. `pc` is not referenced anywhere
        // else in this file, so fall back to the numeric constant (2) if the
        // global is unavailable.
        var MIRRORED_REPEAT = (typeof pc !== 'undefined' && pc.ADDRESS_MIRRORED_REPEAT !== undefined)
            ? pc.ADDRESS_MIRRORED_REPEAT : 2;
        tex.addressU = MIRRORED_REPEAT;
        tex.addressV = MIRRORED_REPEAT;
        tex.anisotropy = 16;
        // Fix 2: no mipmaps, pure linear filtering (never samples mip levels,
        // so no mipmap blur on Earth at the hero angle).
        try { tex.mipmaps = false; } catch (e) { LOG('mipmaps set failed:', e); }
        tex.minFilter = 1; // FILTER_LINEAR
        tex.magFilter = 1; // FILTER_LINEAR
        try { tex.srgb = true; } catch (e) { LOG('srgb set failed:', e); }
        LOG('sky texture: ' + TEX_URL + ' ' + tex.width + 'x' + tex.height +
            ' mipmaps=' + tex.mipmaps + ' minFilter=' + tex.minFilter + ' magFilter=' + tex.magFilter +
            ' addressU=' + tex.addressU + ' addressV=' + tex.addressV);
        var entity = glbAsset.resource.instantiateRenderEntity({});
        var n = 0;
        entity.findComponents('render').forEach(function (rc) {
            rc.meshInstances.forEach(function (mi) {
                var m = mi.material;
                m.emissiveMap = tex;
                m.emissive.set(1, 1, 1);
                m.emissiveIntensity = 1.0;
                m.useLighting = false;
                // Fix 2: stop double tone mapping — the plate is already
                // display-referred sRGB; ACES Filmic was washing Earth's
                // bright continents into flat cyan clouds.
                try { m.useTonemap = false; } catch (e) { LOG('useTonemap set failed:', e); }
                m.cull = 0; // CULLFACE_NONE
                m.depthWrite = true;
                m.update();
                n++;
            });
        });
        // 4B-2 Fix 1: rigid Y-180 — same as the patched .sog rotation.
        entity.setLocalEulerAngles(0, 180, 0);
        app.root.addChild(entity);
        LOG('mounted skydome: ' + n + ' mesh instance(s), texture ' + tex.width + 'x' + tex.height + ' (rotated (0,180,0) to match .sog)');
        window.__skydomeMounted = true;
        window.__skydomeEntity = entity;
        window.__skydomeTexture = tex;
        // 4B-2 fix: the static hero is applied ONLY on the plain (noanim)
        // load. On a ?settings= URL the animTrack owns the camera — calling
        // applyHero there sets mode 'orbit' + snaps the pose, which cancels
        // the track (measured 2/12: reel URL stuck at the hero pose for 20 s,
        // t1 == t4 pixel-identical). So: no applyHero on settings URLs.
        if (!hasSettings) {
            applyHero();
        } else {
            LOG('settings URL: camera left to animTrack (applyHero skipped)');
        }
    }
    // 4B-2 hero (Neon): pos [13,-6,30], target [17,-1,0], pitch +9.38,
    // yaw -7.59, roll 0, dist 30.68, fov 84.87. setCameraState exists only
    // while the debug panel is shown (Ctrl+Shift+D; exposeGlobals is on in
    // this standalone page): show, set, hide — synchronously, so the panel
    // never paints. State persists after the panel is hidden.
    var HERO = { position: [13, -6, 30], angles: [9.38, -7.59, 0], distance: 30.68, fov: 84.87, mode: 'orbit' };
    function applyHero() {
        try {
            // Toggle the debug panel with a matched keydown AND keyup.
            // (4B-2 lesson: a keydown-only synthetic event leaves the 'D'
            // key stuck in PlayCanvas KeyboardMouseSource (_setKey uses
            // event.code), the stuck D feeds the WASD axis, and the next
            // input frame fires requestFirstPerson -> cameraMode 'fly' and
            // the orbit clamps stop applying. The keyup clears it.)
            var toggle = function () {
                var init = { code: 'KeyD', key: 'D', shiftKey: true, ctrlKey: true, bubbles: true, cancelable: true };
                window.dispatchEvent(new KeyboardEvent('keydown', init));
                window.dispatchEvent(new KeyboardEvent('keyup', init));
            };
            toggle();
            if (typeof window.setCameraState === 'function') {
                window.setCameraState(HERO);
                LOG('hero applied (4B-2, roll 0)');
            } else {
                LOG('hero NOT applied (no setCameraState)');
            }
            toggle();
        } catch (e) { LOG('hero failed:', e); }
    }
    mount();
})();
