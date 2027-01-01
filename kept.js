/* =====================================================================================================================
   KEPT: coming back shows what was there
   Jellyfin throws the home page away when it is left. On the way back it builds it anew: empty rows first, then posters
   that blur in again, although nothing changed. This keeps how the rows looked and puts them back at once. Jellyfin's
   own answer replaces them as soon as it is there, so what was watched meanwhile is right a moment later.
   Posters that were already on the screen once are put in place without the blur, on every page.
   Kept in memory only, for this tab and this person. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfKept) return;
    window.__jfKept = true;

    var MOST = 240;                 // posters held ready, the newest
    var LONG = 30 * 60e3;           // rows older than this are not shown again
    var rows = {}, owner = '', posters = new Map(), banner = null;

    function user() { var a = window.ApiClient; return a && a.getCurrentUserId && a.getCurrentUserId() || ''; }
    /* A row is known by its place and its name */
    function key(row) {
        var title = row.querySelector('.sectionTitle'), box = row.closest('[class*="section"]:not(.verticalSection)') || row;
        if (!title) return '';
        var words = [].map.call(title.childNodes, function (n) { return n.nodeType === 3 || !n.matches('button') ? n.textContent : ''; }).join('').trim();
        return words && (/\bsection\d+/.exec(box.className) || [''])[0] + '|' + words;
    }
    function eachRow(page, use) {
        page.querySelectorAll('.homeSectionsContainer .verticalSection').forEach(function (row) {
            var box = row.querySelector('.itemsContainer');
            if (box) use(row, box);
        });
    }

    /* Requested titles (on-the-way.js) are live and put themselves in again. A copy would be dead and stand there twice. */
    function plain(box) {
        var c = box.cloneNode(true);
        c.querySelectorAll('.jf-way, .jf-way-chip').forEach(function (e) { e.remove(); });
        c.querySelectorAll('.jf-way-twin').forEach(function (e) { e.classList.remove('jf-way-twin'); });
        return c.innerHTML;
    }

    function leave(page) {
        page.querySelectorAll('.card .cardImageContainer[style*="url("]').forEach(function (e) {
            var src = (/url\("?([^")]+)/.exec(e.style.backgroundImage) || [])[1], held = posters.get(src);
            if (!src) return;
            posters.delete(src);
            if (!held) { held = new Image(); held.src = src; }
            posters.set(src, held);
        });
        for (var it = posters.keys(); posters.size > MOST;) posters.delete(it.next().value);
        if (!page.querySelector('.homeSectionsContainer')) return;
        owner = user();
        eachRow(page, function (row, box) {
            var k = key(row);
            if (!k) return;
            if (box.querySelector('.card') && !row.classList.contains('hide')) rows[k] = { html: plain(box), at: Date.now() };
            else delete rows[k];
        });
    }
    function fill(page) {
        if (owner && owner !== user()) { rows = {}; owner = ''; posters.clear(); banner = null; }
        eachRow(page, function (row, box) {
            if (box.firstElementChild || box.dataset.jfKept) return;
            var kept = rows[key(row)];
            if (!kept || Date.now() - kept.at > LONG) return;
            box.dataset.jfKept = '';
            box.innerHTML = kept.html;
            row.classList.remove('hide');
        });
    }
    function ready(box) {
        box.querySelectorAll('.cardImageContainer[data-src]').forEach(function (e) {
            if (e.style.backgroundImage || !posters.has(e.dataset.src)) return;
            e.style.backgroundImage = 'url("' + e.dataset.src + '")';
            e.dataset.jfThere = '';
        });
    }

    /* The banner plugin takes its slides away too and loads them anew. The last one stands there until the new one is up. */
    function stand() {
        var box = document.getElementById('slides-container');
        if (!banner || !box || box.querySelector('.slide.active')) return;
        var old = banner.cloneNode(true), t0 = Date.now();
        box.appendChild(old);
        (function look() {
            if (!old.isConnected) return;
            var next = box.querySelector('.slide.active:not(.jf-kept-slide)');
            var art = next && next.querySelector('img.backdrop, .backdrop img, img');
            if (next && (!art || art.complete) || Date.now() - t0 > 15e3) { old.classList.add('jf-out'); setTimeout(function () { old.remove(); }, 1100); }
            else setTimeout(look, 150);
        }());
    }
    function keepSlide(slide) {
        banner = slide.cloneNode(true);
        banner.classList.add('jf-kept-slide');
        ['id', 'data-item-id'].forEach(function (x) { banner.removeAttribute(x); });
        banner.querySelectorAll('video, iframe, [id*="youtube"], .video-backdrop').forEach(function (v) { v.remove(); });
        banner.inert = true;
    }

    /* (Runs before the browser draws, so nothing empty is seen) */
    new MutationObserver(function (all) {
        var home = null;
        all.forEach(function (m) {
            m.removedNodes.forEach(function (n) {
                if (n.nodeType !== 1 || n.isConnected) return;
                if (n.matches('.slide.active:not(.jf-kept-slide)') && m.target.id === 'slides-container') keepSlide(n);
                else if (n.matches('.page') || n.firstElementChild && n.querySelector('.page')) leave(n);
            });
            m.addedNodes.forEach(function (n) {
                if (n.nodeType !== 1 || !n.isConnected) return;
                if (posters.size && (n.matches('.card') || n.firstElementChild)) ready(n);
                if (!home) home = n.closest('.homeSectionsContainer') || n.querySelector('.homeSectionsContainer');
            });
        });
        if (home) { fill(home.parentNode); if (!/tab=[1-9]/.test(location.hash)) stand(); }
    }).observe(document.body, { childList: true, subtree: true });
}());
