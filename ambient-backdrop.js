/* =====================================================================================================================
   AMBIENT HOME BACKDROP for Jellyfin
   Colours the home page background with the dominant colours of the last card you hovered/focused.
   Falls back to the theme palette (accent / mauve / blue) until the first card is hovered.
   Companion to the CSS block "AMBIENT HOME BACKDROP v2".

   Performance: the glow is painted ONCE per colour change into a small dithered canvas that the browser just
   stretches to full screen. Colour changes are a crossfade between two finished images (or an instant swap on
   software rendering), so nothing is recomputed per frame.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__ambientHomeBackdrop) return;

    var HOVER_DELAY = 280;   // ms a card must stay hovered before the colour switches (keeps gliding cheap)
    var FADE = 'on';         // 'on' = smooth crossfade (cheap, even without GPU), 'off' = instant swap
    var FADE_MS = 900;       // crossfade length (keep in sync with --hb-fade in the CSS)
    var MAX_RES = 1920;      // the glow image is painted at screen resolution, capped at this width
    var SAMPLE = 40;         // images are downsampled to SAMPLE x SAMPLE for analysis
    var BINS = 24;           // hue buckets (15 deg each)
    var CACHE_MAX = 250;

    var root = document.documentElement;
    var cache = new Map();
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = SAMPLE;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });

    var current = null;      // palette currently shown
    var hoverCard = null;
    var hoverTimer = 0;
    var requestId = 0;

    /* ---------- colour helpers ---------- */
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        var l = (max + min) / 2, d = max - min, h = 0, s = 0;
        if (d > 0) {
            s = clamp(d / (1 - Math.abs(2 * l - 1)), 0, 1);
            if (max === r) h = ((g - b) / d) % 6;
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h *= 60;
            if (h < 0) h += 360;
        }
        return [h, s, l];
    }

    function hslToRgb(h, s, l) {
        h = (((h % 360) + 360) % 360) / 360;
        if (s === 0) { var v = Math.round(l * 255); return [v, v, v]; }
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        var p = 2 * l - q;
        function f(t) {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        }
        return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
    }

    function rgba(h, s, l, a) {
        var c = hslToRgb(h, s, l);
        return [c[0], c[1], c[2], a];
    }

    // Perceptual correction: yellows/greens look much brighter than blues at the same HSL lightness.
    function adjL(h, l) {
        h = ((h % 360) + 360) % 360;
        var yellow = Math.max(0, 1 - Math.abs(h - 75) / 55);
        var blue = Math.max(0, 1 - Math.abs(h - 235) / 45);
        return l - 0.1 * yellow + 0.05 * blue;
    }

    /* ---------- palettes ---------- */
    function makePalette(h1, s1, h2, s2) {
        var sa = clamp(s1 * 1.05, 0.38, 0.88);
        var sb = clamp(s2 * 1.05, 0.35, 0.85);
        return {
            a: rgba(h1, sa, adjL(h1, 0.55), 0.26),                       // main glow, top left
            b: rgba(h2, sb, adjL(h2, 0.52), 0.17),                       // secondary glow, top right
            c: rgba(h1, clamp(sa * 0.9, 0.35, 0.8), adjL(h1, 0.40), 0.21), // deep glow, bottom
            base: rgba(h1, clamp(sa * 0.38, 0.12, 0.30), 0.088, 1)        // tinted near-black base
        };
    }

    function neutralPalette(h) {                                         // black & white / grey posters
        return {
            a: rgba(h, 0.10, 0.70, 0.10),
            b: rgba(h + 30, 0.08, 0.60, 0.07),
            c: rgba(h, 0.10, 0.42, 0.11),
            base: rgba(h, 0.10, 0.085, 1)
        };
    }

    function themeRGB(name, fallback) {
        var v = getComputedStyle(root).getPropertyValue(name).split(',').map(function (x) { return parseFloat(x); });
        return v.length === 3 && v.every(function (x) { return x >= 0 && x <= 255; }) ? v : fallback;
    }

    function themePalette() {
        var acc = themeRGB('--accent', [238, 153, 160]);
        var dk = themeRGB('--darkest', [24, 24, 37]);
        return {
            a: [acc[0], acc[1], acc[2], 0.23],
            b: [203, 166, 247, 0.15],
            c: [137, 180, 250, 0.13],
            base: [dk[0], dk[1], dk[2], 1]
        };
    }

    /* ---------- image analysis ---------- */
    function analysePixels(d) {
        var w = new Float64Array(BINS), rs = new Float64Array(BINS), gs = new Float64Array(BINS);
        var bs = new Float64Array(BINS), ss = new Float64Array(BINS);
        var n = 0, vivid = 0, ar = 0, ag = 0, ab = 0;

        for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 128) continue;
            var r = d[i], g = d[i + 1], b = d[i + 2];
            n++; ar += r; ag += g; ab += b;
            var max = Math.max(r, g, b), min = Math.min(r, g, b);
            var c = (max - min) / 255, v = max / 255;
            if (c < 0.12 || v < 0.15) continue;                 // skip greys and near-black
            var hsl = rgbToHsl(r, g, b);
            var wt = c * c * (0.4 + v);                         // favour vivid, reasonably bright pixels
            var k = Math.floor(hsl[0] / (360 / BINS)) % BINS;
            w[k] += wt; rs[k] += r * wt; gs[k] += g * wt; bs[k] += b * wt; ss[k] += hsl[1] * wt;
            vivid += wt;
        }

        if (!n) return null;
        var avg = rgbToHsl(ar / n, ag / n, ab / n);
        if (vivid / n < 0.012) return neutralPalette(avg[0]);

        var score = new Float64Array(BINS), best = 0, j;
        for (j = 0; j < BINS; j++) {
            score[j] = w[j] + 0.5 * (w[(j + BINS - 1) % BINS] + w[(j + 1) % BINS]);
            if (score[j] > score[best]) best = j;
        }

        function bucket(k) {                                    // weighted colour of a bin and its neighbours
            var r = 0, g = 0, b = 0, s = 0, t = 0;
            for (var o = -1; o <= 1; o++) {
                var q = (k + o + BINS) % BINS, f = o ? 0.5 : 1;
                r += rs[q] * f; g += gs[q] * f; b += bs[q] * f; s += ss[q] * f; t += w[q] * f;
            }
            return { h: rgbToHsl(r / t, g / t, b / t)[0], s: s / t };
        }

        var second = -1;
        for (j = 0; j < BINS; j++) {
            var dist = Math.min(Math.abs(j - best), BINS - Math.abs(j - best));
            if (dist >= 3 && score[j] >= 0.22 * score[best] && (second < 0 || score[j] > score[second])) second = j;
        }

        var A = bucket(best);
        var B = second >= 0 ? bucket(second) : { h: A.h + 32, s: A.s * 0.9 };
        return makePalette(A.h, A.s, B.h, B.s);
    }

    function analyse(source) {
        ctx.clearRect(0, 0, SAMPLE, SAMPLE);
        ctx.drawImage(source, 0, 0, SAMPLE, SAMPLE);
        return analysePixels(ctx.getImageData(0, 0, SAMPLE, SAMPLE).data); // throws if canvas is tainted
    }

    function loadImage(url) {
        return new Promise(function (resolve, reject) {
            var img = new Image(), done = false;
            var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, 5000);
            try {
                if (new URL(url, location.href).origin !== location.origin) img.crossOrigin = 'anonymous';
            } catch (e) { /* relative or odd URL: treat as same origin */ }
            img.onload = function () { if (!done) { done = true; clearTimeout(timer); resolve(img); } };
            img.onerror = function () { if (!done) { done = true; clearTimeout(timer); reject(new Error('load')); } };
            img.decoding = 'async';
            img.src = url;
        });
    }

    var URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/;
    function bgUrl(el) {
        var m = el && el.style && el.style.backgroundImage ? el.style.backgroundImage.match(URL_RE) : null;
        return m && m[2] ? m[2] : null;
    }

    function imageUrlFor(card) {
        var scope = card.querySelector('.cardScalable') || card;
        var box = scope.querySelector('.cardImageContainer');
        var url = bgUrl(box) || (box && box.getAttribute('data-src'));
        if (url) return url;
        var img = scope.querySelector('img');
        if (img && (img.currentSrc || img.src)) return img.currentSrc || img.src;
        url = bgUrl(scope.querySelector('[style*="background-image"]'));
        if (url) return url;
        var lazy = scope.querySelector('[data-src]');
        return lazy ? lazy.getAttribute('data-src') : null;
    }

    function remember(key, pal) {
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
        cache.set(key, pal);
    }

    function paletteForCard(card) {
        var url = imageUrlFor(card);
        if (url && cache.has(url)) return Promise.resolve(cache.get(url));
        var job = url ? loadImage(url).then(analyse) : Promise.reject(new Error('no image'));
        return job
            .catch(function () {                                // fallback: Jellyfin's blurhash canvas
                var cv = card.querySelector('canvas');
                if (cv && cv.width > 0 && cv.height > 0) return analyse(cv);
                throw new Error('no source');
            })
            .then(function (pal) {
                if (pal && url) remember(url, pal);
                return pal;
            });
    }

    /* ---------- painting ---------- */
    // Eased falloff of each glow (offset, strength): no visible blob edges.
    var EASE = [[0, 1], [0.12, 0.82], [0.25, 0.58], [0.40, 0.34], [0.55, 0.16], [0.70, 0.06], [0.85, 0.01], [1, 0]];

    function css(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(4) + ')'; }

    // Elliptical radial gradient; cx/cy/rx/ry are fractions of the canvas size (same as the old CSS version).
    function radial(g, W, H, cx, cy, rx, ry, stops) {
        g.save();
        g.translate(cx * W, cy * H);
        g.scale(rx * W, ry * H);
        var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
        g.fillStyle = gr;
        g.fillRect(-20, -20, 40, 40);
        g.restore();
    }

    function glowStops(c) {
        return EASE.map(function (e) { return [e[0], css(c, c[3] * e[1])]; });
    }

    var tile = null;
    function noise() {
        if (tile) return tile;
        tile = document.createElement('canvas');
        tile.width = tile.height = 256;
        var t = tile.getContext('2d'), img = t.createImageData(256, 256), d = img.data;
        for (var i = 0; i < d.length; i += 4) {
            d[i] = d[i + 1] = d[i + 2] = Math.max(0, 1 + Math.round((Math.random() + Math.random() - 1) * 1.6));
            d[i + 3] = 255;
        }
        t.putImageData(img, 0, 0);
        return tile;
    }

    function paint(cv, pal) {
        var W = cv.width, H = cv.height;
        var g = cv.getContext('2d');
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = css(pal.base, 1);
        g.fillRect(0, 0, W, H);
        radial(g, W, H, 0.08, -0.05, 0.95, 1.10, glowStops(pal.a));   // main glow, top left
        radial(g, W, H, 0.98, 0.12, 0.85, 1.00, glowStops(pal.b));    // secondary glow, top right
        radial(g, W, H, 0.50, 1.15, 1.20, 0.85, glowStops(pal.c));    // deep glow, bottom
        // vignette + bottom fade for readability
        radial(g, W, H, 0.50, 0.30, 1.20, 0.90, [[0, 'rgba(0,0,0,0)'], [0.5, 'rgba(0,0,0,0)'], [0.75, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0.4)']]);
        var dk = themeRGB('--darkest', [24, 24, 37]);
        var lg = g.createLinearGradient(0, 0, 0, H);
        lg.addColorStop(0.6, css(dk, 0));
        lg.addColorStop(1, css(dk, 0.5));
        g.fillStyle = lg;
        g.fillRect(0, 0, W, H);
        // Dither (replaces the old film-grain layer): breaks up gradient banding, costs nothing at display time.
        // The noise is made once, as a tile that raises each colour by 0 to 3 steps, and the mean of 1 is taken off
        // again. Reading and writing every pixel of the screen instead held up the page with each new colour.
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = g.createPattern(noise(), 'repeat');
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'difference';
        g.fillStyle = 'rgb(1,1,1)';
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-over';
    }

    /* ---------- layers & crossfade ---------- */
    var wrap = null, layers = [], front = -1, fading = false, queued = null, fadeTimer = 0, sizeKey = '';

    function container() { return document.querySelector('.backgroundContainer'); }

    // Painted 1:1 with the screen (CSS pixels), so it is just as sharp as a CSS gradient.
    function canvasSize() {
        var vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
        var w = Math.min(MAX_RES, Math.max(640, Math.round(vw)));
        return [w, Math.max(1, Math.round(w * vh / vw))];
    }

    function ensureLayers() {
        var host = container();
        if (!host) return false;
        if (wrap && wrap.parentNode === host) return true;
        wrap = document.createElement('div');
        wrap.className = 'hb-ambient';
        wrap.setAttribute('aria-hidden', 'true');
        var sz = canvasSize();
        sizeKey = sz.join('x');
        layers = [0, 1].map(function () {
            var c = document.createElement('canvas');
            c.className = 'hb-layer';
            c.width = sz[0]; c.height = sz[1];
            wrap.appendChild(c);
            return c;
        });
        host.appendChild(wrap);
        front = -1; fading = false; queued = null;
        clearTimeout(fadeTimer);
        return true;
    }

    function show(pal) {
        if (!pal) return;
        current = pal;
        if (!ensureLayers()) return;
        if (fading) { queued = pal; return; }        // the newest colour waits for the running fade
        var next = front < 0 ? 0 : 1 - front;
        var old = front < 0 ? null : layers[front];
        var nc = layers[next];
        paint(nc, pal);
        nc.style.zIndex = 2;
        if (old) old.style.zIndex = 1;
        front = next;
        nc.classList.add('hb-on');                       // end state: new image visible on top

        var canFade = old && !root.classList.contains('hb-nofade') && typeof nc.animate === 'function';
        if (!canFade) {
            if (old) old.classList.remove('hb-on');
            return;
        }

        // Explicit 0 -> 1 animation: always runs, however quickly colours change (CSS transitions can get skipped).
        fading = true;
        var done = false, anim = null;
        function finish() {
            if (done) return;
            done = true;
            clearTimeout(fadeTimer);
            old.classList.remove('hb-on');               // old image disappears underneath the new one
            fading = false;
            if (queued) { var q = queued; queued = null; show(q); }
        }
        try { anim = nc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease' }); } catch (e) { anim = null; }
        if (!anim) { finish(); return; }
        anim.onfinish = finish;
        anim.oncancel = finish;
        fadeTimer = setTimeout(finish, FADE_MS + 300);   // safety net (background tab etc.)
    }

    function apply(pal) { show(pal); }

    // Repaint at the new aspect ratio after a resize (no fade).
    var resizeTimer = 0;
    window.addEventListener('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            if (!wrap || front < 0) return;
            var sz = canvasSize();
            if (sz.join('x') === sizeKey) return;
            sizeKey = sz.join('x');
            layers.forEach(function (c) { c.width = sz[0]; c.height = sz[1]; });
            paint(layers[front], current || themePalette());
        }, 250);
    });

    /* ---------- fade decision ---------- */
    function decideFade() {
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        root.classList.toggle('hb-nofade', FADE === 'off' || !!reduce);
    }

    function pick(card) {
        var id = ++requestId;
        paletteForCard(card).then(function (pal) {
            if (id === requestId && pal) apply(pal);
        }, function () { /* no usable image: keep current colours */ });
    }

    function isHome() {
        // Jellyfin keeps visited pages in the DOM and hides inactive ones with .hide (no layout read needed)
        return !!document.querySelector('#indexPage:not(.hide)');
    }

    function updateHome() {
        var on = isHome();
        var was = root.classList.contains('hb-home');
        if (on !== was) root.classList.toggle('hb-home', on);
        if (on && (!was || !wrap || !wrap.isConnected || front < 0)) {
            if (!wrap || !wrap.isConnected) wrap = null;
            show(current || themePalette());
        }
    }

    function homeCard(target) {
        if (!root.classList.contains('hb-home') || !target || !target.closest) return null;
        var card = target.closest('.card');
        return card && card.closest('#indexPage') ? card : null;
    }

    /* ---------- events ---------- */
    document.addEventListener('mouseover', function (e) {
        var card = homeCard(e.target);
        if (!card || card === hoverCard) return;
        hoverCard = card;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () { if (hoverCard === card) pick(card); }, HOVER_DELAY);
    }, true);

    document.addEventListener('mouseout', function (e) {
        if (!hoverCard || !hoverCard.contains(e.target)) return;
        if (e.relatedTarget && hoverCard.contains(e.relatedTarget)) return;
        hoverCard = null;
        clearTimeout(hoverTimer);
    }, true);

    document.addEventListener('focusin', function (e) {             // keyboard / remote / TV navigation
        var card = homeCard(e.target);
        if (!card) return;
        hoverCard = card;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () { if (hoverCard === card) pick(card); }, 90);
    }, true);

    function soon() { requestAnimationFrame(updateHome); }
    document.addEventListener('viewshow', soon, true);
    window.addEventListener('hashchange', soon);
    window.addEventListener('popstate', soon);
    setInterval(updateHome, 1500);    // safety net; navigation events above do the real work

    decideFade();
    updateHome();

    window.__ambientHomeBackdrop = { analysePixels: analysePixels, apply: apply, themePalette: themePalette };
})();
