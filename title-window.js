/* =====================================================================================================================
   THE WINDOW OF A TITLE THAT IS NOT THERE YET, made to look like Jellyfin's own page of a title. The window is our own
   (.jf-page, built by seerr.js), or that of the Jellyfin Enhanced plugin (.je-more-info-modal): in its rows and its search
   results, and everywhere if our add-on is not there.
   - Colour, picture and logo as on a title's page; year, stars, director, studio and genres where they stand there.
     Looks are in theme.css ("A TITLE'S WINDOW").
   - Jellyfin's bars stay above it (jf-window-on on <html>). What is pressed there closes the window first. What only Seerr
     has (its tables, links and buttons) is left out; instead there is a button for the trailer and "More Like This" from
     the library.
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
        var k = type + id + (two ? 'two' : ''), S = window.jfSeerr && window.jfSeerr.now(), a = window.ApiClient;
        if (extras[k]) return extras[k];
        /* (Just fetched for the window, and kept) */
        var known = Promise.resolve(S ? S.details(type, id, S.ours && two) : null).then(function (d) { return d || {}; }, function () { return {}; });
        /* (Only where a TMDB key is entered in the plugin. Without a logo the name stands there in letters, as on Jellyfin's page) */
        function logo(language) {
            return a.ajax({ type: 'GET', dataType: 'json', url: a.getUrl('JellyfinEnhanced/tmdb/' + type + '/' + id + '/images', { language: language }) }).then(function (r) {
                var best = ((r && r.logos) || []).filter(function (l) { return /^\/[\w.-]+\.(png|svg)$/.test(l.file_path || ''); })[0];
                return best ? IMAGES + 'w500' + best.file_path.replace(/svg$/, 'png') : '';
            }, function () { return ''; });
        }
        var way = window.jfOnTheWay, look = way && way.look ? way.look(type, id, two) : Promise.resolve(null);
        var name = look.then(function (l) { return (l && l.Logo) || (two ? logo('de').then(function (l) { return l || logo('en'); }) : logo('en')); }).then(function (l) { return l ? load(l).then(function () { return l; }, function () { return ''; }) : ''; });
        return (extras[k] = { known: known, logo: name, look: look });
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
            modal.jfOwn = c;
            dock();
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
        /* Its edges, as on the pages of phones (melt.js) */
        if (window.jfMelt && root.classList.contains('layout-mobile')) {
            back.jfScrolled = function () { return 0; };
            window.jfMelt(back);
        }
        var year = /\d{4}/.exec(words(modal.querySelector('.title .year')));
        if (year) meta.prepend(el('span', 'jf-year', year[0]));
        var age = meta.querySelector('.rating-badge'), long = meta.querySelector('.runtime');
        [age, long].forEach(function (e) { if (e && /^N\/A$/.test(words(e))) e.classList.add('jf-none'); });

        var facts = el('div', 'jf-facts'), text = modal.querySelector('.overview-section');
        if (text) text.after(facts); else content.querySelector('.modal-left').appendChild(facts);

        var cast = modal.querySelector('.cast-section > h3');
        if (cast && cast.textContent === 'Cast') cast.textContent = 'Cast & Crew';
        trailer(modal, info);
        shorten(modal);
        /* (A remote starts on the button. The window can't be focused before it is in sight) */
        function inside() { return document.activeElement !== modal && modal.contains(document.activeElement); }
        if (root.classList.contains('layout-tv') && !modal.jfHeld) modal.jfHeld = until(function () {
            var first = info.isConnected ? info.querySelector('.je-more-info-actions button:not([disabled]):not([aria-disabled="true"]), .jf-way-pill') : modal.querySelector('.header-info :is(.je-more-info-actions button:not([disabled]), .jf-way-pill, .jf-trailer)');
            if (inside() || !modal.isConnected) return true;
            if (first && first.offsetWidth) first.focus({ preventScroll: true });
            return inside();
        }, 4000);

        var two = modal.dataset.two ? modal.dataset.two === 'yes' : root.classList.contains('jf-request-two'), extra = more(type, id, two);
        /* For the other language's library: in its words, as on its page later */
        if (two) extra.look.then(function (l) {
            var title = modal.querySelector('.title'), p = modal.querySelector('.overview-section p'), line = modal.querySelector('.tagline');
            if (!l || !l.Name || !meta.isConnected) return;
            if (l.Name && title && title.firstChild && title.firstChild.nodeType === 3) title.firstChild.nodeValue = l.Name + ' ';
            /* (Under a name of its own Jellyfin has the original one) */
            extra.known.then(function (d) {
                var first = d.originalTitle || d.originalName, row = modal.querySelector('.title-row');
                if (l.Name && first && first !== l.Name && row && !row.parentNode.querySelector('.jf-original')) row.after(el('div', 'jf-original', first));
            });
            if (l.Overview && p) { p.textContent = l.Overview; p.classList.remove('jf-short'); if (p.nextElementSibling) p.nextElementSibling.remove(); shorten(modal); }
            if (line) { line.textContent = l.Tagline || ''; line.hidden = !l.Tagline; }
        });
        if (!busy) Promise.all([extra.known, two ? extra.look : null]).then(function (r) {
            var d = r[0], own = (r[1] && r[1].Genres) || [];
            if (!meta.isConnected || facts.firstChild) return;
            if (modal.jfData) makers(facts, d);
            else modal.querySelectorAll('.crew-item, .creators').forEach(function (c) { fact(facts, words(c.querySelector('h4')), words(c.querySelector('p'))); });
            var made = (d.productionCompanies || []).map(function (c) { return c.name; }).filter(Boolean), english = (root.lang || 'en').slice(0, 2) === 'en';
            fact(facts, english && made.length > 1 ? 'Studios' : 'Studio', made.slice(0, 3).join(', '));
            fact(facts, english && (own.length || (d.genres || []).length) > 1 ? 'Genres' : 'Genre', own.length ? own.join(', ') : (d.genres || []).map(function (g) { return g.name; }).join(', '));
            if (modal.jfData) fact(facts, 'Requested by', askers(modal.jfData)); else asker(modal, facts);
            alike(modal, type, d, two, own);
            /* (A German copy has the German age rating on its page) */
            var fsk = two && ((d.releases && d.releases.results) || []).filter(function (r) { return r.iso_3166_1 === 'DE'; }).map(function (r) { return (r.release_dates || []).map(function (x) { return x.certification; }).filter(Boolean)[0]; })[0];
            if (fsk && /^\d+$/.test(fsk)) {
                age = age || meta.appendChild(el('span', 'rating-badge'));
                age.textContent = 'FSK-' + fsk;
                age.classList.remove('jf-none');
            }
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

    function makers(facts, d) {
        var crew = (d.credits && d.credits.crew) || [];
        function names(l) { return l.map(function (c) { return c.name; }).filter(function (n, i, all) { return n && all.indexOf(n) === i; }).slice(0, 3).join(', '); }
        function of(jobs) { return crew.filter(function (c) { return jobs.indexOf(c.job) >= 0; }); }
        if ((d.createdBy || []).length) { fact(facts, 'Created by', names(d.createdBy)); return; }
        var writers = names(of(['Screenplay', 'Writer', 'Story']));
        fact(facts, 'Director', names(of(['Director'])));
        fact(facts, writers.indexOf(',') > 0 ? 'Writers' : 'Writer', writers);
    }
    /* (The server names others only to those who may see all requests) */
    function askers(d) {
        return ((d.mediaInfo && d.mediaInfo.requests) || []).filter(function (r) { return !r.is4k && r.status !== 3; }).map(function (r) { return r.mine ? 'You' : r.by; }).filter(function (n, i, all) { return n && all.indexOf(n) === i; }).join(', ');
    }
    /* The first trailer, as a round button where Jellyfin has one */
    function trailer(modal, info) {
        var link = modal.querySelector('.trailers-section .trailer-item'), own = modal.jfData && window.jfSeerr.trailerOf(modal.jfData);
        if (!(link || own) || info.querySelector('.jf-trailer')) return;
        var b = el('button', 'jf-trailer'), name = (own ? own.name : link.getAttribute('title')) || 'Trailer';
        b.type = 'button';
        b.title = 'Trailer';
        b.setAttribute('aria-label', name);
        b.appendChild(el('span', 'material-icons theaters')).setAttribute('aria-hidden', 'true');
        b.addEventListener('click', function () { if (own) window.jfSeerr.clip(modal, own); else link.click(); });
        var after = info.querySelector('.je-more-info-secondary-actions');
        if (after) after.after(b); else info.appendChild(b);
    }
    /* Long text, on phones: four lines, as on Jellyfin's page */
    function shorten(modal) {
        var p = modal.querySelector('.overview-section p');
        if (!p || !root.classList.contains('layout-mobile') || p.nextElementSibling) return;
        p.classList.add('jf-short');
        if (p.scrollHeight - p.clientHeight < 4) { p.classList.remove('jf-short'); return; }
        var b = el('button', 'jf-show-more', 'Show more');
        b.type = 'button';
        b.addEventListener('click', function () { b.textContent = p.classList.toggle('jf-short') ? 'Show more' : 'Show less'; });
        p.after(b);
    }
    /* Who asked for it: the plugin says so a moment later, in a line of its own */
    function asker(modal, facts) {
        var line = modal.querySelector('.je-requested-by');
        function say() {
            var who = [].map.call(line.querySelectorAll('.je-requested-by-name'), words).join(', ');
            if (!who || facts.querySelector('.jf-asker')) return;
            fact(facts, words(line.querySelector('.je-requested-by-label')), who);
            facts.lastChild.className = 'jf-asker';
        }
        if (!line) return;
        say();
        new MutationObserver(say).observe(line, { childList: true, subtree: true });
    }
    /* "More Like This": what the library has with the most genres in common. Seerr's names for them are English or the
       server's language, the library's are those of its own language */
    var GERMAN = { Adventure: 'Abenteuer', Comedy: 'Komödie', Crime: 'Krimi', Documentary: 'Dokumentarfilm', Family: 'Familie', History: 'Historie', Music: 'Musik', Romance: 'Liebesfilm', War: 'Kriegsfilm', 'TV Movie': 'TV-Film' };
    function alike(modal, type, d, two, own) {
        var a = window.ApiClient, me = a.getCurrentUserId(), names = (d.genres || []).map(function (g) { return g.name; }), way = window.jfOnTheWay;
        names = names.concat(names.map(function (n) { return GERMAN[n]; }).filter(Boolean), own);
        if (!names.length || modal.querySelector('.jf-alike')) return;
        var theirs = way ? way.other().then(function (o) { return (o && o.Libraries) || []; }, function () { return []; }) : Promise.resolve([]);
        Promise.all([a.getUserViews({}, me), theirs]).then(function (r) {
            var kind = type === 'tv' ? 'tvshows' : 'movies', shelves = (r[0].Items || []).filter(function (v) { return v.CollectionType === kind && (r[1].indexOf(v.Id) >= 0) === !!two; });
            return Promise.all(shelves.slice(0, 4).map(function (v) {
                return a.getItems(me, { ParentId: v.Id, Recursive: true, IncludeItemTypes: type === 'tv' ? 'Series' : 'Movie', Genres: names.join('|'), Fields: 'Genres', SortBy: 'CommunityRating', SortOrder: 'Descending', Limit: 80, EnableImageTypes: 'Primary', ImageTypeLimit: 1 });
            }));
        }).then(function (lists) {
            var seen = {}, found = [].concat.apply([], lists.map(function (l) { return l.Items || []; })).filter(function (i) { return i.ImageTags && i.ImageTags.Primary && !seen[i.Id] && (seen[i.Id] = true); });
            found.forEach(function (i) { i.same = (i.Genres || []).filter(function (g) { return names.indexOf(g) >= 0; }).length * 2 - (i.Genres || []).length * .5 + (i.CommunityRating || 0) / 10; });
            found = found.sort(function (x, y) { return y.same - x.same; }).slice(0, 12);
            var left = modal.querySelector('.modal-left');
            if (!found.length || !left || !d || modal.querySelector('.jf-alike')) return;
            var row = el('div', 'jf-alike'), list = row.appendChild(el('h3', '', 'More Like This')) && row.appendChild(el('div', 'jf-alike-row'));
            found.forEach(function (i) {
                var b = list.appendChild(el('button', 'jf-alike-card')), img = b.appendChild(el('span', 'jf-alike-picture')).appendChild(el('img'));
                b.type = 'button';
                img.alt = '';
                img.loading = 'lazy';
                img.src = a.getScaledImageUrl(i.Id, { type: 'Primary', tag: i.ImageTags.Primary, maxWidth: root.classList.contains('layout-tv') ? 480 : 360, quality: 90 });
                b.appendChild(el('span', 'jf-alike-name', i.Name));
                b.appendChild(el('span', 'jf-alike-year', i.ProductionYear || ''));
                b.addEventListener('click', function () { shut(modal, function () { location.hash = '#/details?id=' + i.Id + '&serverId=' + a.serverId(); }); });
            });
            left.appendChild(row);
        }).catch(function () { /* the page is complete without it */ });
    }

    /* ---------- Jellyfin's bars above it ---------- */
    /* Closes it like its own button does, which goes a step back in the browser's history; only after that is the way free */
    function shut(modal, then) {
        var done = false;
        function next() {
            if (done) return;
            done = true;
            window.removeEventListener('popstate', next);
            setTimeout(then, 40);
        }
        window.addEventListener('popstate', next);
        setTimeout(next, 500);
        modal.querySelector('.modal-close').click();
    }
    function tell(y) { document.dispatchEvent(new CustomEvent('jf-window', { detail: { y: y } })); }
    /* (From the Request window, which covers them too, it opens without them) */
    function bars() {
        var on = !!document.querySelector('body > :is(.je-more-info-modal, .jf-page)') && (root.classList.contains('jf-window-on') || !root.classList.contains('jf-request-on')) && !root.classList.contains('layout-tv');
        if (on === root.classList.contains('jf-window-on')) return;
        root.classList.toggle('jf-window-on', on);
        root.classList.remove('jf-window-down');
        tell();
        dock();
    }
    /* The phone's bar stands on the window, so it has the window's colours */
    function dock() {
        var modal = root.classList.contains('jf-window-on') && document.querySelector('body > :is(.je-more-info-modal, .jf-page):not(.jf-window-copy)');
        if (window.jfDockColours) window.jfDockColours((modal && modal.jfOwn) || null);
    }
    document.addEventListener('scroll', function (e) {
        var c = e.target;
        if (!root.classList.contains('jf-window-on') || !c.classList || !c.classList.contains('modal-content') || !c.closest(':is(.je-more-info-modal, .jf-page).active:not(.jf-window-copy)')) return;
        root.classList.toggle('jf-window-down', c.scrollTop > 60);
        tell(Math.max(0, c.scrollTop));
    }, { capture: true, passive: true });
    document.addEventListener('click', function (e) {
        var modal = root.classList.contains('jf-window-on') && open(), at = modal && e.target.closest && e.target.closest('header.MuiAppBar-root, .jf-dock-bar') && e.target.closest('a, button');
        if (!at) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        shut(modal, function () { if (at.isConnected) at.click(); });
    }, true);

    new MutationObserver(function (changes) {
        bars();
        changes.forEach(function (c) {
            [].forEach.call(c.addedNodes, function (n) {
                if (n.nodeType !== 1 || !n.classList.contains('je-more-info-modal') || n.classList.contains('jf-window-copy')) return;
                /* (Opened from another one's rows) */
                n.querySelector('.modal-close').setAttribute('title', 'Back');
                dress(n);
                new MutationObserver(function () { dress(n); }).observe(n.querySelector('.modal-container') || n, { childList: true });
            });
        });
    }).observe(document.body, { childList: true });

    /* ---------- over to Jellyfin's page ---------- */
    function open() { return document.querySelector(':is(.je-more-info-modal, .jf-page).active:not(.jf-window-copy)'); }
    /* Somebody reads further down, or has something open on top: then it waits */
    function free(modal) {
        return !document.hidden && modal.querySelector('.modal-content').scrollTop < 90 && !modal.querySelector('.je-phone, .je-tv-clip, .jf-clip, .jf-request-sheet')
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
        /* (A cloned canvas is empty) */
        [].forEach.call(from, function (e, n) { if (e.tagName === 'CANVAS' && to[n] && e.width) to[n].getContext('2d').drawImage(e, 0, 0); });
        [].forEach.call(from, function (e, n) { if (to[n] && (e.scrollTop || e.scrollLeft)) { to[n].scrollTop = e.scrollTop; to[n].scrollLeft = e.scrollLeft; } });
        return copy;
    }

    /* now: somebody pressed Play, so nothing is waited for, and it starts */
    function pass(id, now) {
        var modal = open();
        if (!modal || (going && !now) || (!now && !free(modal))) return false;
        var mine = going = {};
        (now ? Promise.resolve() : Promise.all([described(id, modal, 20000), wait(900)])).then(function () {
            if (going !== mine) return;
            if (open() !== modal || !now && !free(modal)) { going = null; return; }
            var copy = copyOf(modal), old = document.querySelector('#itemDetailPage'), to = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId();
            if (old) old.jfShown = null;
            /* The window has a step in the browser's history, which newer versions of the plugin mark and older ones leave empty:
               the page takes its place */
            var step = !history.state || history.state.jeMoreInfo || history.state.jfPage;
            window.jfSeerr.drop();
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

    window.jfTitleWindow = { pass: pass, dress: dress };
}());
