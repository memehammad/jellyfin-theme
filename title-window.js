/* =====================================================================================================================
   THE WINDOW OF A TITLE THAT IS NOT THERE YET, made to look like Jellyfin's own page of a title. The window is the one of
   the Jellyfin Enhanced plugin, which opens for requested films and shows and from the Request window.
   - Colour, picture and logo as on a title's page; year, stars, director, studio and genres where they stand there.
     Looks are in theme.css ("A TITLE'S WINDOW").
   - Once the title is in the library (on-the-way.js says so), Jellyfin's page of it loads behind a still of the window, and
     the still fades when that page is complete. What stands on both stays where it is. Back leads to where the window
     was opened.
   Loaded by glass/glass.js, used by on-the-way.js. Needs title-page.js for the colour.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfTitleWindow) return;

    var root = document.documentElement;
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var extras = {};              // what the plugin's window leaves out, per title
    var going = null;             // the title that is changing over
    var IMAGES = 'https://image.tmdb.org/t/p/';

    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function load(url, open) {
        return new Promise(function (done, fail) {
            var i = new Image();
            if (open) i.crossOrigin = 'anonymous';
            i.onload = function () { done(i); };
            i.onerror = fail;
            i.src = url;
        });
    }
    function urlOf(e) { return (/url\(["']?([^"')]+)/.exec(e ? e.style.backgroundImage : '') || [])[1]; }

    /* ---------- the looks ---------- */
    function more(type, id, two) {
        var k = type + id + (two ? 'two' : ''), JE = window.JellyfinEnhanced, api = JE && JE.jellyseerrAPI, a = window.ApiClient;
        if (extras[k]) return extras[k];
        /* (The plugin has just fetched the same and still has it) */
        var known = Promise.resolve(api && api[type === 'movie' ? 'fetchMovieDetails' : 'fetchTvShowDetails'](id)).then(function (d) { return d || {}; }, function () { return {}; });
        /* (Only where a TMDB key is entered in the plugin. Without a logo the name stands there in letters, as on Jellyfin's page) */
        function logo(language) {
            return a.ajax({ type: 'GET', dataType: 'json', url: a.getUrl('JellyfinEnhanced/tmdb/' + type + '/' + id + '/images', { language: language }) }).then(function (r) {
                var best = ((r && r.logos) || []).filter(function (l) { return /^\/[\w.-]+\.(png|svg)$/.test(l.file_path || ''); })[0];
                return best ? IMAGES + 'w500' + best.file_path.replace(/svg$/, 'png') : '';
            }, function () { return ''; });
        }
        var name = (two ? logo('de').then(function (l) { return l || logo('en'); }) : logo('en')).then(function (l) { return l ? load(l).then(function () { return l; }, function () { return ''; }) : ''; });
        return (extras[k] = { known: known, logo: name });
    }
    function fact(box, name, value) {
        value = (value || '').trim();
        if (!value) return;
        var row = box.appendChild(el('div'));
        row.appendChild(el('span', '', name));
        row.appendChild(el('b', '', value));
    }
    function words(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }

    function colour(modal, back) {
        var url = urlOf(back), small = url && url.replace(/\/t\/p\/\w+\//, '/t/p/w300/');
        modal.classList.toggle('jf-plain', !url);
        if (!url || !window.jfColours) return;
        window.jfColours(small).then(function (c) {
            if (urlOf(modal.querySelector('.modal-backdrop')) !== url) return;
            modal.style.setProperty('--jf-ground', c.ground);
            modal.style.setProperty('--jf-tint', c.tint);
        }, function () { /* the theme's own dark blue then */ });
    }

    /* The plugin writes the window twice: with what it knows at once, and when Seerr has answered */
    function dress(modal) {
        var content = modal.querySelector('.modal-content'), info = modal.querySelector('.header-info'), meta = modal.querySelector('.meta-info');
        if (!content || !info || !meta || content.querySelector('.jf-facts')) return;
        var busy = modal.hasAttribute('aria-busy'), back = modal.querySelector('.modal-backdrop');
        var type = modal.dataset.mediaType, id = modal.dataset.tmdbId;
        var bar = [].filter.call(document.querySelectorAll('header, .skinHeader'), function (h) { return h.offsetHeight && h.getBoundingClientRect().top === 0; })[0];
        modal.style.setProperty('--bar', (root.classList.contains('layout-tv') || !bar ? 0 : Math.round(bar.getBoundingClientRect().height)) + 'px');

        /* (A picture that is there already does not come in again) */
        if (urlOf(back) !== modal.jfPicture) {
            modal.jfPicture = urlOf(back);
            back.classList.add('jf-come');
            colour(modal, back);
        }
        var year = /\d{4}/.exec(words(modal.querySelector('.title .year')));
        if (year) meta.prepend(el('span', 'jf-year', year[0]));
        var age = meta.querySelector('.rating-badge'), long = meta.querySelector('.runtime');
        [age, long].forEach(function (e) { if (e && /^N\/A$/.test(words(e))) e.classList.add('jf-none'); });

        var facts = el('div', 'jf-facts'), text = modal.querySelector('.overview-section');
        if (text) text.after(facts); else content.querySelector('.modal-left').appendChild(facts);

        var extra = more(type, id, root.classList.contains('jf-request-two'));
        if (!busy) extra.known.then(function (d) {
            if (!meta.isConnected || facts.firstChild) return;
            modal.querySelectorAll('.crew-item, .creators').forEach(function (c) { fact(facts, words(c.querySelector('h4')), words(c.querySelector('p'))); });
            var made = (d.productionCompanies || []).map(function (c) { return c.name; }).filter(Boolean), english = (root.lang || 'en').slice(0, 2) === 'en';
            fact(facts, 'Studio', made.slice(0, 2).join(', '));
            fact(facts, english && (d.genres || []).length > 1 ? 'Genres' : 'Genre', (d.genres || []).map(function (g) { return g.name; }).join(', '));
            if (!d.voteAverage) return;
            var s = el('span', 'jf-stars');
            s.appendChild(el('span', 'material-icons star')).setAttribute('aria-hidden', 'true');
            s.appendChild(document.createTextNode(String(Math.round(d.voteAverage * 10) / 10)));
            meta.appendChild(s);
        });
        extra.logo.then(function (l) {
            var head = content.querySelector('.title');
            if (!l || !head || !head.isConnected) return;
            load(l).then(function (image) {
                if (!head.isConnected || head.classList.contains('jf-logo')) return;
                image.alt = '';
                head.appendChild(image);
                head.classList.add('jf-logo');
            }, function () { /* the letters stay */ });
        });
    }

    new MutationObserver(function (changes) {
        changes.forEach(function (c) {
            [].forEach.call(c.addedNodes, function (n) {
                if (n.nodeType !== 1 || !n.classList.contains('je-more-info-modal') || n.classList.contains('jf-window-copy')) return;
                dress(n);
                new MutationObserver(function () { dress(n); }).observe(n.querySelector('.modal-container') || n, { childList: true });
            });
        });
    }).observe(document.body, { childList: true });

    /* ---------- over to Jellyfin's page ---------- */
    function open() { return document.querySelector('.je-more-info-modal.active:not(.jf-window-copy)'); }
    /* Somebody reads further down, or has something open on top: then it waits */
    function free(modal) {
        return !document.hidden && modal.querySelector('.modal-content').scrollTop < 90 && !modal.querySelector('.je-phone, .je-tv-clip')
            && !document.querySelector('.jellyseerr-season-modal, .dialogContainer, .je-4k-popup.show');
    }
    function page(id) {
        var p = document.querySelector('#itemDetailPage:not(.hide)');
        return p && p.jfShown === id && location.hash.indexOf(id) > 0 ? p : null;
    }
    /* All of it there: name or logo, Play, and the picture */
    function complete(id) {
        var p = page(id), play = p && p.querySelector('.mainDetailButtons > .btnPlay:not(.hide)'), logo = p && p.querySelector('.detailLogo:not(.hide)');
        if (!play || !play.offsetWidth || logo && logo.classList.contains('lazy-hidden')) return null;
        var picture = root.classList.contains('layout-mobile') ? p.querySelector('.itemBackdrop') : document.querySelector('.displayingBackdropImage:not(.jf-old)');
        if (root.dataset.jfPicture === undefined) return null;
        if (root.dataset.jfPicture !== 'none' && !urlOf(picture)) return null;
        return { page: p, play: play, picture: urlOf(picture) };
    }
    function until(what, ms) {
        var end = Date.now() + ms;
        return new Promise(function (done) { (function again() { var r = what(); if (r || Date.now() > end) done(r || null); else setTimeout(again, 60); }()); });
    }
    /* Jellyfin has a new film a moment before its picture and text */
    function described(id, modal, ms) {
        var a = window.ApiClient, end = Date.now() + ms;
        return a.getItem(a.getCurrentUserId(), id).then(function (i) {
            return Date.now() > end || !open() || (modal.classList.contains('jf-plain') || (i.BackdropImageTags || []).length) && (i.Overview || !modal.querySelector('.overview-section')) ? i : wait(1200).then(function () { return described(id, modal, end - Date.now()); });
        }, function () { return null; });
    }
    function copyOf(modal) {
        var copy = modal.cloneNode(true), from = modal.querySelectorAll('*'), to = copy.querySelectorAll('*');
        copy.classList.add('jf-window-copy');
        copy.removeAttribute('role');
        copy.setAttribute('aria-hidden', 'true');
        copy.inert = true;
        document.body.appendChild(copy);
        [].forEach.call(from, function (e, n) { if (to[n] && (e.scrollTop || e.scrollLeft)) { to[n].scrollTop = e.scrollTop; to[n].scrollLeft = e.scrollLeft; } });
        return copy;
    }

    /* now: somebody pressed Play, so nothing is waited for, and it starts */
    function pass(id, now) {
        var modal = open(), JE = window.JellyfinEnhanced;
        if (!modal || (going && !now) || (!now && !free(modal))) return false;
        var mine = going = {};
        (now ? Promise.resolve() : Promise.all([described(id, modal, 20000), wait(900)])).then(function () {
            if (going !== mine) return;
            if (open() !== modal || !now && !free(modal)) { going = null; return; }
            var copy = copyOf(modal), old = document.querySelector('#itemDetailPage'), to = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId();
            if (old) old.jfShown = null;
            /* The window has a step in the browser's history, which newer versions of the plugin mark and older ones leave empty:
               the page takes its place */
            var step = !history.state || history.state.jeMoreInfo;
            JE.jellyseerrMoreInfo.close();
            if (step) location.replace(to); else location.hash = to;
            until(function () { return complete(id); }, now ? 6000 : 5000).then(function (there) {
                if (going === mine) going = null;
                if (!there) { leave(copy); return; }
                if (now) { there.play.click(); wait(250).then(function () { leave(copy); }); return; }
                /* (Its own way of coming in is over by then, unseen) */
                Promise.all([there.picture ? Promise.race([load(there.picture).catch(function () {}), wait(3000)]) : null, wait(1000)]).then(function () { meet(copy, there.play); leave(copy); });
            });
        });
        return true;
    }
    /* Where Play stands a little higher or lower on the real page, the still glides there while it fades */
    function meet(copy, play) {
        var ours = copy.querySelector('.jf-way-pill'), text = copy.querySelector('.modal-content');
        if (!ours || !text || !play.isConnected || still.matches || !text.animate) return;
        var by = play.getBoundingClientRect().top - ours.getBoundingClientRect().top;
        if (Math.abs(by) < 1 || Math.abs(by) > 220) return;
        text.animate([{ transform: 'none' }, { transform: 'translateY(' + by + 'px)' }], { duration: 650, easing: 'cubic-bezier(.3, .8, .2, 1)', fill: 'forwards' });
    }
    function leave(copy) {
        copy.classList.add('jf-leave');
        setTimeout(function () { copy.remove(); }, 800);
    }

    window.jfTitleWindow = { pass: pass };
}());
