/* =====================================================================================================================
   The search page also finds what is not in the library yet: below Jellyfin's own results, with a button to ask for it.
   Loaded by glass/glass.js. Looks are in theme.css ("SEARCH, AND ASK"). It asks Seerr through seerr.js, and only with our
   add-on. Without it Jellyfin Enhanced's own row stays as it is.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfSearchMore) return;
    window.__jfSearchMore = true;
    var MOST = 12, root = document.documentElement, box = null, shownFor = null, typed = '', since = 0, round = 0, stop = null, two = null, other = null, asked = '', cards = [];

    function user() { var a = window.ApiClient; return a && a.getCurrentUserId && a.getCurrentUserId(); }
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text) e.textContent = text;
        return e;
    }
    function seerr() { var S = window.jfSeerr && window.jfSeerr.now(); return S && S.ours ? S : null; }
    function choice() { return 'jfRequestTwo.' + user(); }

    /* Which language, for those who have both: the same choice as in the Request window */
    function languages() {
        if (!window.jfOnTheWay || asked === user()) return;
        asked = user();
        window.jfOnTheWay.other().then(function (o) {
            other = o && o.Account ? o : null;
            shownFor = null;
        }, function () { asked = ''; });
    }
    function inTwo() {
        if (!other) return false;
        if (two !== null) return two;
        var last = other.Start;
        if (!last) try { last = localStorage.getItem(choice()); } catch (e) { /* the usual one */ }
        return !!last;
    }

    function away() {
        round++;
        if (stop) stop.abort();
        stop = null;
        shownFor = null;
        cards = [];
        if (box) box.remove();
        box = null;
    }
    function ask(card) {
        /* A show: on its own page, with its seasons to choose from. Back leads to this one */
        if (card.item.mediaType === 'tv') {
            window.jfSeerr.open('tv', card.item.id, card.item, card.two).then(function () {
                var b = document.querySelector('.jf-page.active .jf-page-do.jf-ask');
                if (b) b.click();
            });
            return;
        }
        window.jfSeerr.wish({ item: card.item, two: card.two, second: other && other.Name, busy: function (on) { card.item.asking = on; card.dress(); } });
    }
    function watch(id) { location.hash = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId(); }

    function search(page, q) {
        var S = seerr(), mine = ++round, second = inTwo();
        if (stop) stop.abort();
        stop = new AbortController();
        shownFor = q;
        S.search(q, 1, second, stop.signal).then(function (r) {
            if (mine !== round || !page.isConnected) return;
            var seen = {}, list = ((r && r.results) || []).filter(function (i) {
                var k = i.mediaType + i.id, way = window.jfOnTheWay && window.jfOnTheWay.get(i.mediaType, i.id, second), s = (i.mediaInfo || {}).status;
                /* What is there stands above already, also if Seerr has not noticed yet */
                if (!/^(movie|tv)$/.test(i.mediaType) || seen[k] || s === 5 || (s === 4 && i.mediaInfo.jellyfinMediaId) || (way && way.state === 'ready')) return false;
                return seen[k] = true;
            });
            draw(page, q, list, second);
        }, function (e) {
            /* Jellyfin's own results are what the page is for: no complaint below them */
            if (mine === round && !(e && e.name === 'AbortError')) draw(page, q, [], second);
        });
    }
    function draw(page, q, list, second) {
        cards = [];
        if (!box || box.parentNode !== page) { if (box) box.remove(); box = el('div', 'jf-more verticalSection'); page.appendChild(box); }
        box.textContent = '';
        box.hidden = !list.length && !other;
        /* In line with the titles above, wherever a plugin has put them */
        var above = [].filter.call(page.querySelectorAll('.verticalSection:not(.jf-more) .sectionTitle'), function (h) { return h.offsetWidth; })[0];
        if (above) box.style.setProperty('--jf-more-side', Math.round(above.getBoundingClientRect().left + parseFloat(getComputedStyle(above).paddingLeft)) - Math.round(page.getBoundingClientRect().left) + 'px');
        var head = box.appendChild(el('div', 'jf-more-head'));
        head.appendChild(el('h2', 'sectionTitle', 'Not in your library yet'));
        if (other) {
            var pick = head.appendChild(el('div', 'jf-request-pick' + (second !== !!other.Start ? ' jf-second' : '')));
            pick.setAttribute('role', 'group');
            pick.setAttribute('aria-label', 'Language');
            (other.Start ? [true, false] : [false, true]).forEach(function (t) {
                var b = pick.appendChild(el('button', '', t ? other.Name : other.First));
                b.type = 'button';
                b.setAttribute('aria-pressed', String(t === second));
                b.addEventListener('click', function () {
                    if (t === inTwo()) return;
                    two = t;
                    try { localStorage.setItem(choice(), t ? '1' : ''); } catch (e) { /* not allowed: only for now */ }
                    [].forEach.call(pick.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
                    pick.classList.toggle('jf-second', pick.lastChild === b);
                    /* The old ones would be asked for in the language that was left */
                    [].forEach.call(box.querySelectorAll('.jf-request-grid'), function (g) { g.inert = true; });
                    search(page, q);
                });
            });
        }
        if (!list.length) { box.appendChild(el('p', 'jf-more-none', 'Nothing else found' + (second ? ' in ' + other.Name : '') + '.')); return; }
        var grid = box.appendChild(el('div', 'jf-request-grid'));
        list.slice(0, MOST).forEach(function (item, i) {
            var c = window.jfSeerr.card(item, second, ask, watch);
            c.box.style.setProperty('--n', i);
            cards.push(c);
            grid.appendChild(c.box);
        });
        /* The library's own posters, a few at a time */
        var line = cards.slice(), mine = round;
        function next() { var c = mine === round && line.shift(); if (c) c.better().then(next, next); }
        for (var i = 0; i < 4; i++) next();
        if (list.length > MOST && window.jfRequest) {
            var all = box.appendChild(el('button', 'jf-more-all', 'Show more'));
            all.type = 'button';
            all.addEventListener('click', function () { window.jfRequest.open(q); });
        }
    }

    document.addEventListener('jf-requested', function (e) {
        var d = e.detail;
        cards.forEach(function (c) {
            if (c.two !== !!d.two || c.item.mediaType !== d.type || String(c.item.id) !== String(d.id)) return;
            var info = Object.assign({}, c.item.mediaInfo);
            if (info.status !== 4) info.status = d.status;
            c.item.mediaInfo = info;
            c.dress();
        });
    });

    setInterval(function () {
        var page = /^#\/search/.test(location.hash) && document.querySelector('#searchPage:not(.hide)'), S = page && user() && seerr();
        root.classList.toggle('jf-more-on', !!S);
        if (!S) { if (box) away(); two = null; return; }
        languages();
        var input = page.querySelector('#searchTextInput'), tab = page.querySelector('.smart-search-btn.active'), q = input ? input.value.trim() : '';
        if (q.length < 2 || (tab && tab.textContent.trim() === 'Music')) { if (box || shownFor) away(); typed = ''; return; }
        /* Once the typing has paused */
        if (q !== typed) { typed = q; since = Date.now(); return; }
        if (Date.now() - since < 350) return;
        if (q !== shownFor) search(page, q);
        /* Coming back fills the page anew, and drops what is not Jellyfin's */
        else if (box && box.parentNode !== page) page.appendChild(box);
    }, 200);
}());
