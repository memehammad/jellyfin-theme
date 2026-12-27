/* =====================================================================================================================
   LIGHT for Jellyfin (off by default): one light that goes where you go, and shows when Jellyfin is busy.
   "Light" in the user settings menu turns it on and off, for that browser only. It works with and without the glass.

   It is always the outline of one thing, a rounded box of light, and it moves from one thing to the next:
     browsing   behind the poster under the mouse, or in focus with a remote
     search     around the search field while you type, then down to the results
     Play       from the button out to the edges of the screen: the film's screen opens out of the button
     waiting    along the edges of the screen for as long as the film loads or buffers, in place of the spinner
   When there is nothing to say it is gone. The colours are those of the poster or picture it comes from.
   The small stars in it mean "not there yet": they show while it moves or waits, and are gone once it has arrived.

   One small WebGL picture behind the page (over the player while a film loads). Nothing is drawn while nothing moves.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfLight) return;

    var KEY = 'jfThemeLight';
    var SRC = document.currentScript && document.currentScript.src;
    var root = document.documentElement;
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    var PLAY = '.slide .btnPlay, .mainDetailButtons > .btnPlay, .card [data-action="play"], .card [data-action="resume"], .btnResume';
    /* glass that lies on the page itself, so that it can bend the light (on the banner it only sees the banner's picture) */
    var GLASS = '.mainDetailButtons > .jf-glass-round, .mainDetailButtons > .jf-glass-main';
    var FIELD = '.searchfields-txtSearch, .searchFields input, #searchPage input';

    var style = document.createElement('style');
    style.textContent = [
        '.jf-light { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }',
        '.jf-light.jf-light-over { z-index: 1001; }',
        /* the light says that something loads, so the spinner does not have to */
        'html.jf-light-waits .docspinner, html.jf-light-waits .mdl-spinner { visibility: hidden !important; }',
        /* Jellyfin zooms its player in; here the light opens it. (Short and not none: Jellyfin waits for its end) */
        'html.jf-light-waits .videoPlayerContainer { animation-duration: 1ms !important; }',
        /* nothing lies over the film's screen while it opens */
        'html.jf-light-opens :is(header.MuiAppBar-root, .skinHeader) { visibility: hidden !important; }'
    ].join('\n');
    document.head.appendChild(style);

    /* ---------- the picture ---------- */
    var FRAG = 'precision highp float;' +
        'uniform vec2 size; uniform float dpr, t, amount, outside, inside, grain, radius, radiusT; uniform vec4 box, tail; uniform vec3 a, b, c;' +
        'float sd(vec2 p, vec4 k, float r){ vec2 h = k.zw; r = min(r, min(h.x, h.y)); vec2 q = abs(p - k.xy) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }' +
        'float blend(float x, float y, float k){ float h = max(k - abs(x - y), 0.) / k; return min(x, y) - h * h * k * .25; }' +
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }' +
        /* how bright it is at a place: soft on the outside, and a tail that thins out on the inside */
        'float at(vec2 p){' +
        '  float d = blend(sd(p, box, radius), sd(p, tail, radiusT), 90.);' +
        '  vec2 q = (p - box.xy) / (box.zw + 1.); float w = atan(q.y, q.x);' +
        '  float wide = 1. + .30 * sin(w * 2. + t * .9) + .22 * sin(w * 3. - t * 1.3 + 1.);' +
        '  return d > 0. ? exp(-d / (outside * wide)) : exp(d / (inside * wide + .5)); }' +
        'vec3 tone(vec2 p){ vec2 q = (p - box.xy) / (box.zw + 60.); float k = .5 + .5 * sin(atan(q.y, q.x) + t * .7), m = .5 + .5 * sin(q.x * 1.6 - t * .5);' +
        '  return mix(mix(a, b, smoothstep(.1, .9, k)), c, .55 * smoothstep(.35, 1., m)); }' +
        'void main(){' +
        '  vec2 p = vec2(gl_FragCoord.x, 0.) / dpr; p.y = size.y - gl_FragCoord.y / dpr;' +
        '  float l = at(p); vec3 col = tone(p) * l * l * (1. - .45 * grain);' +
        '  if (grain > .01) {' +
        '    const mat2 R = mat2(.70711, .70711, -.70711, .70711); const float S = 7.3;' +
        '    vec2 q = R * (p + vec2(4. * sin(p.y / 42.), 4. * sin(p.x / 47.))) / S, id = floor(q) + .5, d = (q - id) * S * R, mid = p - d;' +
        '    float s = at(mid), r = mix(.5, 3.9, s) * (.85 + .15 * sin(t * 2.4 + hash(id) * 6.28)), e = mix(1.6, .68, smoothstep(1., 2.6, r));' +
        '    vec2 k = pow(abs(d) + .001, vec2(e)); float on = 1. - smoothstep(r - .5, r + .5, pow(k.x + k.y, 1. / e));' +
        '    col += (tone(mid) * .5 + .06) * on * smoothstep(.12, .7, s) * grain;' +
        '  }' +
        '  col = col * amount + (hash(gl_FragCoord.xy) - .5) / 255. * step(.004, amount * l);' +
        /* alpha 0: the light is added to what lies behind it */
        '  gl_FragColor = vec4(max(col, 0.), 0.); }';

    var canvas = document.createElement('canvas');
    canvas.className = 'jf-light';
    canvas.setAttribute('aria-hidden', 'true');
    /* (kept, because the glass takes its picture of the page at a time of its own) */
    var gl = null;
    var U = {}, ready = false;
    function build() {
        var pr = gl.createProgram();
        [[gl.VERTEX_SHADER, 'attribute vec2 v;void main(){gl_Position=vec4(v,0.,1.);}'], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (k) {
            var s = gl.createShader(k[0]);
            gl.shaderSource(s, k[1]); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
            gl.attachShader(pr, s);
        });
        gl.bindAttribLocation(pr, 0, 'v');
        gl.linkProgram(pr); gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        ['size', 'dpr', 't', 'amount', 'outside', 'inside', 'grain', 'radius', 'radiusT', 'box', 'tail', 'a', 'b', 'c'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
    }
    function prepare() {
        if (ready) return true;
        gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
        try { if (gl) { build(); ready = true; } } catch (e) { console.warn('Light:', e); }
        return ready;
    }
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', build);

    /* ---------- the one light ---------- */
    function spring(value, stiff, damp) { return { x: value, v: 0, to: value, k: stiff, d: damp }; }
    function step(s, dt) {
        for (var n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n > 0; n--) { s.v += ((s.to - s.x) * s.k - s.v * s.d) * h; s.x += s.v * h; }
        return Math.abs(s.to - s.x) > .3 || Math.abs(s.v) > 2;
    }
    var AXES = ['x', 'y', 'w', 'h', 'r'];
    var head = {}, tail = {};
    AXES.forEach(function (k) { head[k] = spring(0, 210, 25); tail[k] = spring(0, 95, 19); });
    var amount = spring(0, 60, 15), outside = spring(50, 90, 19), inside = spring(1, 60, 15), grain = spring(0, 50, 14);
    var colours = [[.93, .6, .63], [.75, .45, .8], [.4, .5, .9]], target = colours;
    var enabled = false, time = 0, last = 0, raf = 0, mode = 'off', followed = null, frameHook = null, frames = 0, still = 0;

    function boxOf(el) {
        var r = el.getBoundingClientRect(), round = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12;
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width / 2, h: r.height / 2, r: Math.min(round, r.height / 2) };
    }
    function screenBox() { return { x: innerWidth / 2, y: innerHeight / 2, w: innerWidth / 2, h: innerHeight / 2, r: 6 }; }
    function go(b, jump) {
        AXES.forEach(function (k) {
            head[k].to = tail[k].to = b[k];
            if (jump) { head[k].x = tail[k].x = b[k]; head[k].v = tail[k].v = 0; }
        });
    }
    function look(o) {
        amount.to = o.amount; outside.to = o.outside; inside.to = o.inside; grain.to = o.grain;
        wake();
    }
    function wake() { if (!ready) return; still = 0; if (!raf) { last = 0; raf = requestAnimationFrame(draw); } }

    function draw(now) {
        raf = 0;
        var dt = last ? Math.min((now - last) / 1000, .05) : .016;
        last = now; time += calm.matches ? 0 : dt;
        /* what it lies behind may grow or scroll */
        if (followed && followed.isConnected) go(boxOf(followed));
        var moves = false;
        AXES.forEach(function (k) {
            if (calm.matches) { head[k].x = tail[k].x = head[k].to; return; }
            var one = step(head[k], dt), two = step(tail[k], dt);
            moves = one || two || moves;
        });
        [amount, outside, inside, grain].forEach(function (s) { step(s, dt); });
        for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) colours[i][j] += (target[i][j] - colours[i][j]) * Math.min(1, dt * 7);
        if (frameHook) frameHook();

        /* (Light is soft: no more points than a full HD screen has) */
        var ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.1e6 / (innerWidth * innerHeight))), W = Math.round(innerWidth * ratio), H = Math.round(innerHeight * ratio);
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        gl.viewport(0, 0, W, H);
        /* only the part of the screen that it reaches */
        var far = 5 * Math.max(1, outside.x) + 24, x0 = innerWidth, y0 = innerHeight, x1 = 0, y1 = 0;
        [head, tail].forEach(function (s) {
            x0 = Math.min(x0, s.x.x - s.w.x - far); x1 = Math.max(x1, s.x.x + s.w.x + far);
            y0 = Math.min(y0, s.y.x - s.h.x - far); y1 = Math.max(y1, s.y.x + s.h.x + far);
        });
        gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(x0 * ratio), Math.floor(H - y1 * ratio), Math.max(0, Math.ceil((x1 - x0) * ratio)), Math.max(0, Math.ceil((y1 - y0) * ratio)));
        /* the glass looks again at what is behind it, less often once the light has arrived */
        if (mode === 'card' && frames++ % (moves ? 2 : 8) === 0) document.querySelectorAll('.itemDetailPage:not(.hide) .mainDetailButtons > [data-glass-host]').forEach(function (g) { g.dispatchEvent(new Event('glass-measure')); });
        /* stars while it is on its way */
        var speed = Math.min(1, Math.hypot(head.x.v, head.y.v, head.w.v) / 900);
        gl.uniform2f(U.size, innerWidth, innerHeight); gl.uniform1f(U.dpr, ratio); gl.uniform1f(U.t, time);
        gl.uniform1f(U.amount, Math.max(0, amount.x)); gl.uniform1f(U.outside, Math.max(1, outside.x)); gl.uniform1f(U.inside, Math.max(.5, inside.x));
        gl.uniform1f(U.grain, Math.min(1, Math.max(0, grain.x) + speed * .7));
        gl.uniform1f(U.radius, Math.max(1, head.r.x)); gl.uniform1f(U.radiusT, Math.max(1, tail.r.x));
        gl.uniform4f(U.box, head.x.x, head.y.x, Math.max(1, head.w.x), Math.max(1, head.h.x));
        gl.uniform4f(U.tail, tail.x.x, tail.y.x, Math.max(1, tail.w.x * .8), Math.max(1, tail.h.x * .8));
        gl.uniform3fv(U.a, colours[0]); gl.uniform3fv(U.b, colours[1]); gl.uniform3fv(U.c, colours[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        /* at rest behind something it stops after a while; the picture stays */
        still = mode === 'card' && !moves ? still + dt : 0;
        if (still > 5) return;
        if (amount.to > 0 || amount.x > .004 || moves) raf = requestAnimationFrame(draw);
        else { mode = 'off'; followed = null; }
    }

    function put(over) {
        var home = over ? document.body : document.querySelector('.backgroundContainer') || document.body;
        if (canvas.parentNode !== home) home.appendChild(canvas);
        canvas.classList.toggle('jf-light-over', over);
    }

    /* ---------- colours of a picture ---------- */
    var seen = new Map(), small = document.createElement('canvas');
    small.width = small.height = 24;
    var pen = small.getContext('2d', { willReadFrequently: true });
    function hue(r, g, b) {
        var max = Math.max(r, g, b), d = max - Math.min(r, g, b);
        if (!d) return 0;
        var h = max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return (h * 60 + 360) % 360;
    }
    function colour(h, s, v) {
        return [5, 3, 1].map(function (n) { var k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); });
    }
    function read(img) {
        pen.clearRect(0, 0, 24, 24); pen.drawImage(img, 0, 0, 24, 24);
        var d = pen.getImageData(0, 0, 24, 24).data, bins = [], i;
        for (i = 0; i < 24; i++) bins.push({ n: 0, h: i * 15 + 7, s: 0 });
        for (i = 0; i < d.length; i += 4) {
            var max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]), s = max ? (max - min) / max : 0;
            var bin = bins[Math.floor(hue(d[i], d[i + 1], d[i + 2]) / 15) % 24], w = s * (max / 255) * (max / 255);
            bin.n += w; bin.s += w * s;
        }
        bins.sort(function (x, y) { return y.n - x.n; });
        var first = bins[0], sat = first.n > 2 ? Math.min(.78, .25 + first.s / first.n * .6) : .12;
        var second = bins.find(function (x) { return x !== first && x.n > first.n * .12 && Math.abs((x.h - first.h + 540) % 360 - 180) > 25; });
        var h2 = second ? second.h : first.h + 32;
        return [colour(first.h, sat, .92), colour((h2 + 360) % 360, sat * .95, .9), colour((first.h + 330) % 360, sat * .8, 1)];
    }
    function picture(url) {
        if (!url) return Promise.resolve(null);
        if (!seen.has(url)) {
            if (seen.size > 200) seen.clear();
            seen.set(url, new Promise(function (ok) {
                var img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = function () { try { ok(read(img)); } catch (e) { ok(null); } };
                img.onerror = function () { ok(null); };
                img.src = url;
            }));
        }
        return seen.get(url);
    }
    function address(el) {
        if (!el) return '';
        if (el.tagName === 'IMG') return el.currentSrc || el.src;
        var m = /url\("?([^")]+)/.exec(getComputedStyle(el).backgroundImage);
        return m ? m[1] : '';
    }
    function pictureOf(el) {
        var card = el.closest('.card'), slide = el.closest('.slide');
        if (card) { var box = card.querySelector('.cardImageContainer'); return address(box && box.querySelector('img') || box); }
        if (slide) return address(slide.querySelector('img.backdrop, .backdrop img, .backdrop'));
        var page = document.querySelector('.itemDetailPage:not(.hide)'), found = '';
        [page && page.querySelector('.detailImageContainer .cardImageContainer'), page && page.querySelector('.itemBackdrop'), document.querySelector('.displayingBackdropImage'), document.querySelector('.backdropImage')]
            .forEach(function (e) { found = found || address(e); });
        return found;
    }
    var asked = 0;
    function take(el) {
        var id = ++asked;
        picture(pictureOf(el)).then(function (c) { if (c && id === asked) { target = c; wake(); } });
    }

    /* ---------- browsing ---------- */
    var leaving = 0, resting = 0;
    function on(card) {
        clearTimeout(leaving); clearTimeout(resting);
        var face = card.querySelector('.cardScalable') || card;
        if (mode === 'card' && followed === face) return;
        put(false);
        if (mode === 'off' || amount.x < .05) { go(boxOf(face), true); target.forEach(function (c, i) { colours[i] = c.slice(); }); }
        mode = 'card'; followed = face;
        take(card);
        var glass = card.matches(GLASS);
        look(glass ? { amount: .8, outside: 20, inside: 14, grain: 0 } : { amount: .78, outside: 54, inside: 40, grain: 0 });
        /* it has arrived: it steps back */
        resting = setTimeout(function () { if (mode === 'card') look(glass ? { amount: .62, outside: 16, inside: 14, grain: 0 } : { amount: .5, outside: 44, inside: 40, grain: 0 }); }, 1100);
    }
    function thing(el) {
        if (!el.closest) return null;
        var card = el.closest('.card');
        return card ? (card.querySelector('.cardScalable') ? card : null) : el.closest(GLASS);
    }
    function off(ms) {
        clearTimeout(leaving);
        leaving = setTimeout(function () { if (mode === 'card' || mode === 'search') look({ amount: 0, outside: 24, inside: 20, grain: 0 }); }, ms);
    }
    document.addEventListener('mouseover', function (e) {
        if (!enabled || mode === 'play' || mode === 'wait') return;
        var card = thing(e.target);
        if (card) on(card); else if (mode === 'card') off(160);
    }, { passive: true, capture: true });
    document.addEventListener('scroll', function () { if (mode === 'card') wake(); }, { passive: true, capture: true });
    root.addEventListener('mouseleave', function () { if (mode === 'card') off(160); });
    document.addEventListener('focusin', function (e) {
        if (!enabled || mode === 'play' || mode === 'wait') return;
        var card = thing(e.target);
        if (card && e.target.matches(':focus-visible')) on(card); else if (mode === 'card') off(120);
    }, true);

    document.addEventListener('viewshow', function () { if (enabled) setTimeout(function () { if (document.querySelector('.itemDetailPage:not(.hide)')) picture(pictureOf(root)); }, 900); });

    /* ---------- search ---------- */
    var answered = 0;
    document.addEventListener('input', function (e) {
        if (!enabled || mode === 'play' || !e.target.matches || !e.target.matches(FIELD)) return;
        clearTimeout(leaving); clearTimeout(resting); clearTimeout(answered);
        var field = e.target.closest('.searchFieldsInner, .searchFields') || e.target.closest('.inputContainer') || e.target;
        put(false);
        if (mode !== 'search' || amount.x < .05) go(boxOf(field), true);
        mode = 'search'; followed = field;
        look({ amount: .9, outside: 26, inside: 8, grain: .9 });
        /* each key gives it a push */
        outside.v += 260;
        root.classList.add('jf-light-waits');
        waitForResults(e.target.value);
    }, true);
    function waitForResults(asks) {
        var until = performance.now() + 6000, before = resultsKey();
        (function check() {
            if (mode !== 'search') { if (mode !== 'play') root.classList.remove('jf-light-waits'); return; }
            var row = document.querySelector('.searchResults .verticalSection:not(.hide) .itemsContainer, #searchPage:not(.hide) .verticalSection .itemsContainer');
            if (asks && row && row.querySelector('.card') && resultsKey() !== before) {
                /* the answer is there: the light goes to it, and goes out */
                followed = null;
                root.classList.remove('jf-light-waits');
                var first = boxOf(row.querySelector('.cardScalable') || row);
                go(first); look({ amount: .8, outside: 40, inside: 30, grain: 0 });
                off(900);
            } else if (performance.now() < until) answered = setTimeout(check, 90); else { root.classList.remove('jf-light-waits'); off(0); }
        })();
    }
    function resultsKey() {
        return Array.prototype.map.call(document.querySelectorAll('#searchPage .card'), function (c) { return c.dataset.id; }).join();
    }

    /* ---------- Play ---------- */
    var opening = null, giveUp = 0, barBack = 0;
    /* Jellyfin has something to say or to ask, an error most likely */
    function asking() { return !!document.querySelector('.dialogContainer .dialog'); }
    function player() { return document.querySelector('.videoPlayerContainer'); }
    function done(amountLeft) {
        clearTimeout(giveUp);
        root.classList.remove('jf-light-waits');
        /* (Jellyfin takes a moment to put its own bar away once the film runs) */
        clearTimeout(barBack);
        barBack = setTimeout(function () { root.classList.remove('jf-light-opens'); }, player() ? 900 : 0);
        var p = player();
        if (p) p.style.clipPath = '';
        frameHook = null; opening = null;
        look({ amount: 0, outside: 10, inside: amountLeft || 30, grain: 0 });
    }
    function pressed(e) {
        var button = e.target.closest && e.target.closest(PLAY);
        if (!enabled || !button || mode === 'play') return;
        clearTimeout(leaving); clearTimeout(resting); clearTimeout(answered);
        take(button);
        if (amount.x < .05) go(boxOf(button), true); else go(boxOf(button));
        mode = 'play'; followed = null; opening = { open: false, runs: false, since: performance.now(), asked: asking() };
        put(true);
        root.classList.add('jf-light-waits');
        /* first it gathers at the button */
        look({ amount: 1, outside: 20, inside: 10, grain: .3 });
        frameHook = open;
        clearTimeout(giveUp);
        giveUp = setTimeout(finish, 20000);
    }
    /* The film's screen opens out of the button, with the light on its edge */
    function open() {
        if (!opening) return;
        var p = player();
        if (!opening.asked && asking()) { finish(); return; }
        if (p && !opening.open) {
            opening.open = true;
            clearTimeout(barBack);
            root.classList.add('jf-light-opens');
            AXES.forEach(function (k) { head[k].k = 62; head[k].d = 14.5; tail[k].k = 40; tail[k].d = 12; });
            go(screenBox());
            look({ amount: .9, outside: 5, inside: 84, grain: .9 });
        }
        if (!p) {
            if (opening.open) finish();                                // stopped, or it failed
            else if (performance.now() - opening.since > 5000) done(); // music, or an error message
            return;
        }
        var x = head.x.x, y = head.y.x, w = head.w.x, h = head.h.x;
        var full = innerWidth / 2 - w < 2 && innerHeight / 2 - h < 2;
        p.style.clipPath = full ? '' : 'inset(' + [y - h, innerWidth - x - w, innerHeight - y - h, x - w].map(function (v) { return Math.max(0, v).toFixed(1) + 'px'; }).join(' ') + ' round ' + Math.max(0, head.r.x).toFixed(1) + 'px)';
        if (full && opening.runs) finish();
    }
    function finish() {
        AXES.forEach(function (k) { head[k].k = 210; head[k].d = 25; tail[k].k = 95; tail[k].d = 19; });
        done(24);
    }
    addEventListener('click', pressed, true);
    document.addEventListener('playing', function (e) {
        if (!opening) { if (mode === 'wait') { clearTimeout(stalled); done(24); } return; }
        if (e.target.tagName === 'AUDIO') done(); else opening.runs = true;
        wake();
    }, true);

    /* ---------- the film has to wait ---------- */
    var stalled = 0;
    document.addEventListener('waiting', function (e) {
        if (!enabled || opening || e.target.tagName !== 'VIDEO') return;
        clearTimeout(stalled);
        stalled = setTimeout(function () {
            if (e.target.readyState > 2 || !player()) return;
            mode = 'wait'; followed = null;
            put(true); go(screenBox(), true);
            root.classList.add('jf-light-waits');
            look({ amount: .7, outside: 5, inside: 60, grain: .9 });
        }, 350);
    }, true);
    document.addEventListener('emptied', function () { clearTimeout(stalled); if (mode === 'wait') done(); }, true);

    /* ---------- the switch ---------- */
    function chosen() {
        try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
    }
    function update() {
        var yes = chosen() && prepare();
        if (yes === enabled) return;
        enabled = yes;
        /* (The experimental glass leaves Play to the light while it is on) */
        root.classList.toggle('jf-light-on', enabled);
        if (enabled) return;
        [leaving, resting, answered, stalled].forEach(clearTimeout);
        finish();
        root.classList.remove('jf-light-opens');
    }
    /* On the user settings menu, not on the pages below it */
    function addSwitch() {
        var section = document.querySelector('#myPreferencesMenuPage:not(.hide) .verticalSection');
        if (!section || section.querySelector('.jfLightSwitch') || !window.WebGLRenderingContext) return;
        var row = document.createElement('a');
        row.className = 'emby-button listItem-border jfLightSwitch';
        row.href = '#';
        row.style.cssText = 'display:block;margin:0;padding:0';
        row.setAttribute('role', 'switch');
        row.innerHTML = '<div class="listItem"><span class="material-icons listItemIcon listItemIcon-transparent flare" aria-hidden="true"></span>'
            + '<div class="listItemBody"><div class="listItemBodyText"></div></div></div>';
        function label() {
            row.querySelector('.listItemBodyText').textContent = 'Light: ' + (chosen() ? 'On' : 'Off');
            row.setAttribute('aria-checked', String(chosen()));
        }
        row.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            try { localStorage.setItem(KEY, chosen() ? '0' : '1'); } catch (err) { /* storage blocked: stays off */ }
            label();
            update();
        });
        label();
        section.appendChild(row);
    }
    var timer = 0;
    function check() { update(); addSwitch(); }
    function soon() {
        clearTimeout(timer);
        check();
        timer = setTimeout(check, 1000);
    }
    document.addEventListener('viewshow', soon);
    window.addEventListener('hashchange', soon);
    soon();

    /* Browsers keep this file for 10 minutes. Ask for a newer one once the page is up, so that a change shows on the next reload. */
    if (SRC) setTimeout(function () { fetch(SRC, { cache: 'no-cache' }).catch(function () { /* offline: keep the old one */ }); }, 5000);

    window.__jfLight = { state: function () { return { on: enabled, mode: mode, amount: amount.x, box: AXES.map(function (k) { return Math.round(head[k].x); }), drawing: !!raf }; } };
})();
