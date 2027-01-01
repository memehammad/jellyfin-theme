/* =====================================================================================================================
   FROM PAGE TO PAGE: the old page stays on the screen until the next one has something to show, then one melts into the
   other. Without this Jellyfin takes the old page away first, shows an empty one, and fills it bit by bit.
   The browser does the picture work (View Transitions). It photographs the screen just before the change, so a click
   on a link, and the way back, wait for that one frame. Browsers that can't do it change pages as before.
   It never holds the old page longer than HOLD (and for posters no longer than PICTURES): a slow server shows the new page while it still fills.
   Looks are in theme.css ("FROM PAGE TO PAGE"). Loaded by glass/glass.js. Works without the glass.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfMoves || !document.startViewTransition) return;
    window.__jfMoves = true;

    var HOLD = 420, PICTURES = 240;
    var root = document.documentElement;
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var again = false, run = null, pass = '';

    /* The player opens in its own way, the server's pages are left alone */
    var NOT = /^#\/(dashboard|wizard|login|selectserver|configurationpage)/;
    function able(from, to) { return !again && !still.matches && !document.hidden && from !== to && !NOT.test(from) && !NOT.test(to) && !/^#\/video/.test(to) && !root.hasAttribute('data-sweep'); }

    function page() {
        var all = document.querySelectorAll('.page:not(.hide), .mainAnimatedPage:not(.hide)');
        for (var i = all.length; i--;) if (all[i].offsetWidth) return all[i];
        return null;
    }
    /* Something to look at: posters, rows of a list, a form, the parts of a title, or the outlines that say "loading" */
    function filled(p) {
        if (p.id === 'itemDetailPage') return !!p.dataset.jfIn;
        if (p.id === 'searchPage') return !!p.querySelector('.jf-search-tiles > a, .card') || !!p.querySelector('#searchTextInput') && !p.querySelector('.searchSuggestions');
        /* (On TVs the home page first lies where the last focus was, then goes to its top) */
        if (root.classList.contains('layout-tv') && /^#\/home/.test(location.hash) && window.scrollY > 4) return false;
        /* (The plugin's banner on the home page) */
        var banner = /^#\/home(?!.*tab=1)/.test(location.hash) && document.querySelector('#slides-container');
        if (banner && banner.querySelector('.slide') && !banner.querySelector('.slide.active')) return false;
        return !!p.querySelector('.card, .listItem, form, .MuiListItem-root, .MuiPaper-root, .noItemsMessage, .programCell');
    }
    /* Put in place at once, not after the page is shown: Jellyfin does the same a moment later, with a flash of grey */
    function picture(el, src) {
        return new Promise(function (r) {
            var img = new Image();
            img.onerror = r;
            img.onload = function () {
                if (el.dataset.src === src && el.matches('.cardImageContainer') && !el.style.backgroundImage) {
                    el.style.backgroundImage = 'url("' + src + '")';
                    el.dataset.jfThere = '';
                }
                r();
            };
            img.src = src;
        });
    }
    /* The posters in view, fetched while the old page still stands */
    function pictures(p) {
        var wait = [], h = window.innerHeight, w = window.innerWidth, all = p.querySelectorAll('.lazy[data-src], [data-src].cardImageContainer');
        for (var i = 0; i < all.length && i < 60; i++) {
            var r = all[i].getBoundingClientRect();
            if (!r.width || r.top > h || r.bottom < 0 || r.left > w || r.right < 0) continue;
            wait.push(picture(all[i], all[i].dataset.src));
        }
        return Promise.all(wait);
    }
    function settled(old) {
        var t0 = performance.now(), words = old && old.textContent.length;
        return new Promise(function (done) {
            var end = setTimeout(done, HOLD);
            (function look() {
                var p = page();
                if (p && (p !== old || p.textContent.length !== words) && filled(p)) {
                    Promise.race([pictures(p), new Promise(function (r) { setTimeout(r, Math.min(PICTURES, Math.max(0, HOLD - performance.now() + t0))); })]).then(function () { clearTimeout(end); done(); });
                } else if (performance.now() - t0 < HOLD) setTimeout(look, 12);
            }());
        });
    }
    function move(go, way) {
        var old = page(), mine;
        root.dataset.jfMove = way;
        mine = run = document.startViewTransition(function () {
            again = true;
            try { go(); } finally { again = false; }
            return settled(old);
        });
        mine.ready.catch(function () { /* another change came in between */ });
        mine.finished.catch(function () {}).then(function () { if (run === mine) { run = null; delete root.dataset.jfMove; } });
    }

    /* A click that leads to another page: once more, after the photograph */
    window.addEventListener('click', function (e) {
        if (!e.isTrusted || again || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented || !e.target.closest) return;
        var t = e.target.closest('a[href], button, [data-action], input, select'), to;
        if (!t) return;
        var act = t.closest('[data-action]');
        if (t.matches('.jf-dock-search, .jf-dock-tab')) to = { home: '#/home', favorites: '#/home?tab=1' }[t.dataset.tab] || (t.dataset.tab ? '' : '#/search');
        else if (t.matches('a[href*="#/"]') && t.origin === location.origin && t.pathname === location.pathname && t.target !== '_blank' && !(t.dataset.action && t.dataset.action !== 'link')) to = t.hash;
        else if (act && act === t && act.dataset.action === 'link') to = '#/details?of=' + (act.dataset.id || (act.closest('[data-id]') || { dataset: {} }).dataset.id);
        if (!to || !able(location.hash, to)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        var from = e.target;
        move(function () {
            (from.isConnected ? from : t).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: e.clientX, clientY: e.clientY }));
        }, 'on');
    }, true);

    /* Back and forward, and pages opened by a script: stopped before they begin, and done after the photograph. (At
       "popstate" it is too late, Jellyfin's listener is the first.) A browser lets a page stop the way back only once
       per tap: otherwise, and where there is no navigation API, it happens as before. */
    if (window.navigation && navigation.traverseTo) navigation.addEventListener('navigate', function (e) {
        var to = e.destination, back = e.navigationType === 'traverse';
        if (back && to.key === pass) { pass = ''; return; }
        if (again || !e.cancelable || !to.sameDocument || e.hasUAVisualTransition || !back && !(e.hashChange && e.navigationType === 'push')) return;
        var hash = new URL(to.url).hash;
        if (!able(location.hash, hash)) return;
        e.preventDefault();
        move(function () {
            if (!back) { location.hash = hash; return; }
            pass = to.key;
            var trip = navigation.traverseTo(to.key);
            trip.committed.catch(function () { pass = ''; });
            trip.finished.catch(function () { /* another change came in between */ });
        }, back ? 'back' : 'on');
    });
}());
