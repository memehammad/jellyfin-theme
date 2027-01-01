/* =====================================================================================================================
   "It's here": a card with a Play button, once, when something this person asked for can be watched. Loaded by
   glass/glass.js. Looks are in theme.css ("ARRIVED").
   on-the-way.js follows the requests and says here what is asked for and what has come. This remembers it in the browser,
   also for films that come out months later, and waits for a good moment: not during a video, and not over a window.
   A browser that never saw a title on its way says nothing about it, so the same news does not come on every device.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfArrived) return;
    var STAY = 14e3, OLD = 90 * 864e5, owner = null, news = {}, box = null, clock = 0, loading = false;

    function user() { var a = window.ApiClient; return a && a.getCurrentUserId && a.getCurrentUserId(); }
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text) e.textContent = text;
        return e;
    }
    /* news[key of a title] = { s: 'wait' | 'here' | 'told', at, id: Jellyfin's } */
    function read() {
        if (owner === user()) return;
        owner = user();
        away();
        try { news = JSON.parse(localStorage.getItem('jfArrived.' + owner)) || {}; } catch (e) { news = {}; }
        /* (A film can take a year to come out. What was told is only kept for as long as Seerr may still list it as on its way) */
        Object.keys(news).forEach(function (k) { if (Date.now() - news[k].at > (news[k].s === 'wait' ? 8 : 1) * OLD) delete news[k]; });
    }
    function keep() { try { localStorage.setItem('jfArrived.' + owner, JSON.stringify(news)); } catch (e) { /* full or not allowed */ } }

    /* Asked for at this time. Seerr can go on listing it as on its way after it was told: that is not a new request */
    function wait(k, at, known) {
        read();
        var n = news[k];
        if (n && (n.s !== 'told' || at <= n.at)) return;
        news[k] = { s: 'wait', at: at || Date.now() };
        if (!known) news[k].met = Date.now();
        keep();
    }
    /* seen: its page is open, or was: no need to say it. Nor for what turns out to be there already when this browser first
       hears of it: Seerr only notices some minutes later */
    function here(k, id, seen, name) {
        read();
        var n = news[k];
        if (!n || n.s !== 'wait' || !id) return;
        news[k] = { s: seen || Date.now() - n.met < 12e3 ? 'told' : 'here', at: Date.now(), id: id, name: name };
        keep();
    }
    function gone(k) { read(); if (news[k] && news[k].s === 'wait') { delete news[k]; keep(); } }

    function busy() {
        return document.hidden || document.querySelector('.jf-request, .jf-page, .je-more-info-modal, .dialogContainer, .jf-sheet.jf-on, #loginPage:not(.hide), #videoOsdPage:not(.hide), .videoPlayerContainer:not(.hide)')
            || !document.querySelector('.page:not(.hide), .mainAnimatedPage:not(.hide), #reactRoot main');
    }
    function pageOf(id) { return location.hash.indexOf('id=' + id) > 0; }

    function away() {
        clearTimeout(clock);
        if (!box) return;
        var b = box;
        box = null;
        b.classList.remove('jf-on');
        setTimeout(function () { b.remove(); }, 400);
    }
    function later() {
        clearTimeout(clock);
        clock = setTimeout(function () {
            /* Somebody is at it: on TVs the remote may just have got there */
            if (box && (box.matches(':hover') || box.contains(document.activeElement))) later(); else away();
        }, STAY);
    }
    function show(list) {
        var a = window.ApiClient, one = list.length === 1, first = list[0].item, b = el('div', 'jf-arrived'), pile = el('span', 'jf-request-pile');
        pile.style.setProperty('--many', Math.min(3, list.length) - 1);
        list.slice(0, 3).forEach(function (n, i) {
            var t = pile.appendChild(el('span', 'jf-request-thumb')), tag = (n.item.ImageTags || {}).Primary;
            t.style.setProperty('--at', i);
            t.style.zIndex = 3 - i;
            if (tag) t.style.backgroundImage = 'url("' + a.getScaledImageUrl(n.item.Id, { type: 'Primary', tag: tag, maxHeight: 240 }) + '")';
        });
        var words = el('span', 'jf-request-words');
        words.appendChild(el('b', '', one ? first.Name : list.length + ' new to watch'));
        words.appendChild(el('small', '', one ? 'Ready to watch' : list.map(function (n) { return n.item.Name; }).join(', ')));
        var go = el('button', 'jf-arrived-go', one ? 'Play' : 'Show'), x = el('button', 'jf-arrived-close');
        go.type = x.type = 'button';
        if (one) go.setAttribute('aria-label', 'Play ' + first.Name);
        x.setAttribute('aria-label', 'Close');
        x.appendChild(el('span', 'material-icons close')).setAttribute('aria-hidden', 'true');
        b.setAttribute('role', 'status');
        [pile, words, go, x].forEach(function (e) { b.appendChild(e); });
        function open() {
            away();
            if (one) location.hash = '#/details?id=' + first.Id + '&serverId=' + a.serverId();
            else window.jfOnTheWay.reveal(list.map(function (n) { return n.k; }));
        }
        pile.addEventListener('click', open);
        words.addEventListener('click', open);
        go.addEventListener('click', function () { if (!one) { open(); return; } away(); window.jfOnTheWay.play(list[0].k, first.Id); });
        x.addEventListener('click', away);
        b.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); away(); } });
        box = b;
        document.body.appendChild(b);
        b.getBoundingClientRect();
        b.classList.add('jf-on');
        later();
    }
    setInterval(function () {
        if (!user()) { if (box) away(); return; }
        read();
        if (box && busy()) { away(); return; }
        if (box || loading) return;
        var list = Object.keys(news).filter(function (k) { return news[k].s === 'here'; });
        if (!list.length || busy()) return;
        /* Several at once come as one. Whoever is on its page already knows */
        loading = true;
        var mine = owner;
        Promise.all(list.map(function (k) {
            return window.ApiClient.getItem(mine, news[k].id).then(function (item) { return { k: k, item: item }; }, function (e) { return { k: k, gone: !e || e.status === 404 || e.status === 400 || Date.now() - news[k].at > 864e5 }; });
        })).then(function (all) {
            loading = false;
            if (mine !== user() || busy()) return;
            /* Jellyfin has the file before it has the poster and the name: a moment more */
            all = all.filter(function (n) { return !n.item || (n.item.ImageTags || {}).Primary || Date.now() - news[n.k].at > 25e3; });
            all.forEach(function (n) { if (n.item && /\[\w*id[-=]/.test(n.item.Name) && news[n.k].name) n.item.Name = news[n.k].name; });
            all.forEach(function (n) { if (n.item || n.gone) { news[n.k].s = 'told'; news[n.k].at = Date.now(); } });
            keep();
            all = all.filter(function (n) { return n.item && !pageOf(n.item.Id) && !(n.item.Type === 'Movie' && (n.item.UserData || {}).Played); });
            if (all.length) show(all);
        });
    }, 1000);

    window.jfArrived = { wait: wait, here: here, gone: gone };
}());
