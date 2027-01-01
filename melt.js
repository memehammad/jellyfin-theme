/* =====================================================================================================================
   Jellyfin theme: the picture of a title page melts into the page (phones and tablets)
   Past its edges the picture goes on as its own mirror image, and the blur grows with every step away from it: up behind
   Jellyfin's bar, and down into the page's colour. Painted once into a canvas that lies over the picture (.jf-melt in
   theme.css), so nothing has to be blurred while the page scrolls. Without this script the picture fades out as before.
   Loaded by glass/glass.js. Others can use window.jfMelt(box): box has the picture as its background and a parent that
   lets it stick out. The canvas comes right after it. (box.jfScrolled: how far a box has moved that does not scroll with the page.)
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfMelt) return;
    var root = document.documentElement;

    function urlOf(e) { return (/url\(["']?([^"')]+)/.exec(e ? e.style.backgroundImage : '') || [])[1] || ''; }
    function sheet(w, h) {
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w));
        c.height = Math.max(1, Math.round(h));
        return c;
    }
    function pen(c) {
        var p = c.getContext('2d');
        p.imageSmoothingQuality = 'high';
        return p;
    }
    /* stops: [[place, strength], ...] with places in the canvas's own points */
    function keep(p, h, stops) {
        var g = p.createLinearGradient(0, 0, 0, h);
        stops.forEach(function (s) { g.addColorStop(Math.min(1, Math.max(0, s[0] / h)), 'rgba(0,0,0,' + s[1] + ')'); });
        p.globalCompositeOperation = 'destination-in';
        p.fillStyle = g;
        p.fillRect(0, 0, p.canvas.width, h);
        p.globalCompositeOperation = 'source-over';
    }

    /* The picture as its box shows it ("cover"), with its mirror images above and below */
    function laid(image, box, w, high, above, below) {
        var c = sheet(w, above + high + below), p = pen(c), at = getComputedStyle(box).backgroundPosition.split(' ').map(parseFloat);
        var big = Math.max(w / image.naturalWidth, high / image.naturalHeight), sw = w / big, sh = high / big;
        var sx = (image.naturalWidth - sw) * (isNaN(at[0]) ? 50 : at[0]) / 100, sy = (image.naturalHeight - sh) * (isNaN(at[1]) ? 50 : at[1]) / 100;
        function lay() { p.drawImage(image, sx, sy, sw, sh, 0, 0, w, high); }
        p.translate(0, above);
        lay();
        p.save(); p.scale(1, -1); lay(); p.restore();
        p.translate(0, 2 * high);
        p.scale(1, -1);
        lay();
        return c;
    }

    /* Halved again and again (once for all), then doubled as often: a soft blur every browser can do, and quick.
       Back up to half the size only: nothing in it is fine enough to need more */
    function halves(c, times) {
        var all = [c];
        while (times--) {
            var half = sheet(c.width / 2, c.height / 2);
            pen(half).drawImage(c, 0, 0, half.width, half.height);
            all.push(c = half);
        }
        return all;
    }
    function blurred(steps, times) {
        for (var c = steps[times], i = times - 1; i > 0; i--) {
            var twice = sheet(steps[i].width, steps[i].height);
            pen(twice).drawImage(c, 0, 0, twice.width, twice.height);
            c = twice;
        }
        return c;
    }

    /* How bright the brightest part of a strip is, 0 to 1 */
    function bright(c, y, h) {
        var small = sheet(8, 1), p = small.getContext('2d', { willReadFrequently: true });
        p.drawImage(c, 0, y, c.width, h, 0, 0, 8, 1);
        var most = 0, d;
        try { d = p.getImageData(0, 0, 8, 1).data; } catch (e) { return 1; }      // from another server
        for (var i = 0; i < d.length; i += 4) {
            var l = [0, 1, 2].reduce(function (s, n) { return s + Math.pow(d[i + n] / 255, 2.2) * [0.2126, 0.7152, 0.0722][n]; }, 0);
            most = Math.max(most, l);
        }
        return most;
    }

    /* Painted in small steps with a breath between them, so that nothing on the page has to wait. done(canvas or null) */
    function paint(box, image, done) {
        var w = box.clientWidth, high = box.clientHeight;
        if (!w || !high || !image.naturalWidth) return done(null);
        var above = Math.max(0, Math.round(box.getBoundingClientRect().top + (box.jfScrolled ? box.jfScrolled() : window.scrollY)));
        if (above > 140) above = 0;
        var below = Math.round(Math.min(high * 0.5, 220)), all = above + high + below;
        var fine = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1.2e6 / (w * all)));
        var base, c = sheet(w * fine, all * fine), p = pen(c), todo = [];
        /* The sharp one is only needed where the picture itself begins to go */
        todo.push(function () { base = laid(image, box, w, high, above, below); }, function () {
            p.drawImage(fine > 1 ? laid(image, box, w * fine, high * fine, above * fine, below * fine) : base, 0, 0, c.width, c.height);
        });

        var end = above + high, soft = null, steps;
        todo.push(function () { steps = halves(base, 5); });
        [[1, 0.5, 0.64], [2, 0.6, 0.78], [3, 0.7, 0.92], [4, 0.82, 1.08], [5, 0.96, 1.3]].forEach(function (s) { todo.push(function () {
            soft = blurred(steps, s[0]);
            var copy = sheet(soft.width, soft.height), k = pen(copy), top = above + (5 - s[0]) * 15;
            k.drawImage(soft, 0, 0);
            keep(k, copy.height, (above ? [[top - 34, s[0] < 5 ? 1 : 0.9], [top + 14, 0]] : []).concat([[above + high * s[1], 0], [above + high * s[2], 1]])
                .map(function (q) { return [q[0] * copy.height / all, q[1]]; }));
            p.drawImage(copy, 0, 0, c.width, c.height);
        }); });

        todo.push(function () {
            /* Words stand on the lower part: the brighter it is there, the sooner it gives way to the page's colour */
            var light = bright(soft, (end - high * 0.1) / 2, (high * 0.1 + below * 0.4) / 2), most = Math.min(0.62, Math.pow(0.085 / Math.max(light, 0.02), 1 / 2.2));
            keep(p, c.height, (above ? [[0, 1], [above + 46, 1], [above + 80, 0]] : [[0, 0]]).concat([
                [above + high * 0.44, 0], [above + high * 0.56, 1], [above + high * 0.7, 1], [above + high * 0.88, most + (1 - most) * 0.25],
                [end, most], [end + below * 0.4, most * 0.62], [end + below * 0.72, most * 0.22], [all, 0]
            ]).map(function (s) { return [s[0] * fine, s[1]]; }));
            c.style.top = box.offsetTop - above + 'px';
            c.style.height = all + 'px';
            c.jfShade = above ? Math.min(0.9, Math.max(0.12, 1 - Math.pow(0.16 / Math.max(bright(base, 0, above), 0.01), 1 / 2.2))) : 0;
        });
        (function next() {
            todo.shift()();
            if (todo.length) setTimeout(next, 0); else done(c);
        }());
    }

    function canvasOf(box) { var n = box.nextElementSibling; return n && n.classList.contains('jf-melt') ? n : null; }

    function put(box, c, url, key) {
        var old = canvasOf(box);
        if (box.jfMelting === key) box.jfMelting = '';
        if (!c || urlOf(box) !== url || !box.isConnected) return;
        c.className = 'jf-melt' + (old ? ' jf-still' : '');
        c.setAttribute('aria-hidden', 'true');
        c.jfKey = key;
        c.jfUrl = url;
        if (old) old.remove();
        box.after(c);
        if (!box.jfScrolled) root.style.setProperty('--jf-shade', c.jfShade.toFixed(2));
    }

    function melt(box) {
        var url = urlOf(box), now = canvasOf(box), key = url + ' ' + box.clientWidth + 'x' + box.clientHeight;
        if (!box.clientWidth || now && now.jfKey === key || box.jfMelting === key) return;
        if (now && now.jfUrl !== url) now.remove();
        if (!url) return;
        box.jfMelting = key;
        var image = new Image();
        image.onerror = function () {
            if (image.crossOrigin) { image.removeAttribute('crossorigin'); image.src = url; } else box.jfMelting = '';
        };
        image.onload = function () {
            (image.decode ? image.decode().catch(function () {}) : Promise.resolve()).then(function () {
                if (urlOf(box) !== url || !box.isConnected) { if (box.jfMelting === key) box.jfMelting = ''; return; }
                paint(box, image, function (c) { put(box, c, url, key); });
            });
        };
        /* (Another server's picture can only be looked at, for its brightness, when that server allows it) */
        if (new URL(url, location.href).origin !== location.origin) image.crossOrigin = 'anonymous';
        image.src = url;
    }
    window.jfMelt = melt;

    /* ---------- Jellyfin's own pages ---------- */
    var watch = new MutationObserver(function (all) { all.forEach(function (m) { melt(m.target); }); });
    function see() {
        var page = document.querySelector('#itemDetailPage:not(.hide)'), box = page && page.querySelector(':scope > .itemBackdrop');
        if (!box || !root.classList.contains('layout-mobile')) return;
        if (!box.jfSeen) { box.jfSeen = true; watch.observe(box, { attributeFilter: ['style'] }); }
        var c = canvasOf(box);
        if (c) root.style.setProperty('--jf-shade', c.jfShade.toFixed(2));
        melt(box);
    }
    ['viewbeforeshow', 'viewshow'].forEach(function (n) {
        document.addEventListener(n, function (e) { if (e.target.id === 'itemDetailPage') see(); });
    });
    var timer = 0;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(see, 200); });
    see();
}());
