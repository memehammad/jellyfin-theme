/* =====================================================================================================================
   ON THE WAY: what you requested, among the other posters: first in "Recently Added" and in the lists of the Movies
   and Shows libraries. While a copy is looked for, a light wanders over the grey poster. It then fills up with colour,
   says how long it still takes, and gives its place to Jellyfin's own poster once that is there. Looks are in theme.css, under the same name.
   The title's own window or page has a button that fills up and then becomes Play.
   Progress comes from Sonarr and Radarr through the Jellyfin Enhanced plugin ("/arr/queue"). Seerr is asked which titles
   there are when the home page opens and after a request, never while waiting: it is slow and a minute behind.
   Whether a title is there is asked of Jellyfin itself. Between two answers the level moves on by the time that is left.
   Nothing is asked while the page is hidden, or while nothing of this is on the screen.
   Loaded by glass/glass.js, used by request.js. Without the plugin nothing shows.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfOnTheWay) return;

    var DAY = 864e5, NEW = 3 * DAY, AGAIN = 5 * 60e3;
    var titles = {}, owner = '', views = [], own = {}, heard = false;
    var listed = 0, listing = false, polled = 0, polling = false, looked = 0, looking = false, misses = 0;

    /* ---------- helpers ---------- */
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function user() { var a = window.ApiClient; return (a && a.getCurrentUserId && a.getCurrentUserId()) || ''; }
    function plugin() {
        var JE = window.JellyfinEnhanced;
        return JE && JE.pluginConfig && JE.pluginConfig.JellyseerrEnabled && JE.core && JE.core.api && user() ? JE : null;
    }
    function isTv() { return document.documentElement.classList.contains('layout-tv'); }
    function home() { return document.querySelector('.page:not(.hide) .homeSectionsContainer'); }
    /* A library's first tab: the list of its films or shows */
    function library() {
        var tab = /[?&]tab=(\d+)/.exec(location.hash);
        /* (On TVs the shows have a page of their own) */
        return tab && tab[1] !== '0' ? null : document.querySelector('#moviesPage:not(.hide), #tvshowsPage:not(.hide), #tvRecommendedPage:not(.hide)');
    }
    function details() { return document.querySelector('.je-more-info-modal.active'); }
    function keyOf(type, id) { return type + id; }
    function all() { return Object.keys(titles).map(function (k) { return titles[k]; }); }
    /* Not out yet. Some versions of the plugin say so of every film without a date for discs, however old */
    function early(q) {
        var cinema = Date.parse(q.theatricalReleaseDate), disc = Date.parse(q.digitalReleaseDate);
        return !!q.isComingSoon && !(q.type === 'movie' && (disc < Date.now() || cinema < Date.now() - 180 * DAY));
    }
    function shown(t) { return !t.quiet || !!t.queue; }

    /* ---------- kept in this browser, for each account: it is there at once the next time ---------- */
    function read() {
        if (owner === user()) return;
        owner = user();
        titles = {};
        listed = polled = looked = misses = 0;
        try {
            var kept = JSON.parse(localStorage.getItem('jfOnTheWay.' + owner)) || {};
            Object.keys(kept).forEach(function (k) { var t = kept[k]; if (t && /^(movie|tv)$/.test(t.type) && t.id) titles[k] = t; });
        } catch (e) { /* nothing kept */ }
    }
    function keep() {
        try { localStorage.setItem('jfOnTheWay.' + owner, JSON.stringify(titles, function (k, v) { return k === 'fresh' || k === 'pic' || k === 'queue' ? undefined : v; })); } catch (e) { /* full or not allowed */ }
    }

    /* ---------- where a title stands ---------- */
    /* "02:10:05" or "1.02:10:05" in seconds */
    function seconds(text) {
        var m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(text || '');
        return m ? (+m[1] || 0) * 86400 + m[2] * 3600 + m[3] * 60 + +m[4] : 0;
    }
    function left(s) {
        if (s < 60) return 'Under a minute';
        var min = Math.round(s / 60), h = Math.floor(min / 60);
        if (min < 60) return min + ' min left';
        if (h < 24) return h + ' h' + (min % 60 && h < 10 ? ' ' + min % 60 + ' min' : '') + ' left';
        return h < 36 ? 'About a day left' : Math.round(h / 24) + ' days left';
    }
    /* Seconds since the queue said something new. Sonarr and Radarr ask the download program about once a minute, so after
       a minute and a half without news it has probably stopped, and the guess stops too */
    function since(q) { return Math.min(90, (Date.now() - q.at) / 1000); }
    /* The queue's answer, moved on by the time since */
    function progress(t) {
        var q = t.queue;
        if (t.state === 'ready') return 100;
        if (!q) return t.state === 'landing' ? 100 : 0;
        var p = q.part;
        if (q.eta && t.state === 'loading') p += (100 - p) * Math.min(1, since(q) / q.eta);
        return t.state === 'landing' ? 100 : Math.min(p, 99);
    }
    /* Approved, and nothing is coming yet: Sonarr or Radarr is looking for a copy. Not claimed while they do not answer */
    function seeking(t) { return t.state === 'requested' && heard; }
    function stage(t) { return seeking(t) ? 'searching' : t.state; }
    function words(t) {
        var q = t.queue, rest;
        if (t.state === 'ready') return 'Ready to watch';
        if (t.state === 'waiting') return 'Waiting for approval';
        if (t.state === 'landing') return 'Almost there';
        if (t.state === 'stuck') return 'Held up';
        if (t.state === 'queued') return 'In the queue';
        if (t.state === 'paused') return 'Paused';
        if (seeking(t)) return Date.now() - t.at < 10 * 60e3 ? 'Searching' : 'Still looking';
        if (t.state !== 'loading' || !q) return 'Requested';
        rest = q.eta - since(q);
        return q.eta ? left(Math.max(rest, 0)) : 'Downloading';
    }
    function count(t) { return t.queue && t.queue.all > 1 ? t.queue.done + ' of ' + t.queue.all + ' episodes' : ''; }

    /* ---------- the queue of Sonarr and Radarr ---------- */
    /* Rows leave the queue once they are imported. For shows it is remembered which episodes there were, or the level would fall */
    function digest(t, rows) {
        var seen = t.seen = t.seen || {}, now = {}, size = 0, got = 0, done = 0, eta = 0, states = {}, timed = 0, open = 0;
        rows.forEach(function (r) {
            var k = t.type === 'tv' ? r.seasonNumber + 'x' + r.episodeNumber : 'film', p = Math.max(0, Math.min(100, +r.progress || 0)) / 100;
            /* The same episode twice: the one that is further */
            if (now[k] === undefined || p > now[k]) now[k] = p;
            seen[k] = +r.totalSize || seen[k] || 1;
            var s = String(r.status || '').toLowerCase();
            s = { downloading: 'loading', importing: 'landing', completed: 'landing', paused: 'paused', warning: 'stuck', failed: 'stuck' }[s] || 'queued';
            states[s] = true;
            var time = seconds(r.timeRemaining), rest = (1 - p) * seen[k];
            if (time) { eta = Math.max(eta, time); timed += rest; }
            open += rest;
        });
        /* Episodes still in line have no time of their own: they take as long, for their size, as the others */
        if (eta && timed) eta = Math.round(eta * open / timed);
        Object.keys(seen).forEach(function (k) {
            size += seen[k];
            got += seen[k] * (now[k] === undefined ? 1 : now[k]);
            if (now[k] === undefined) done++;
        });
        /* The same answer again is an old one: go on counting from when it was new */
        var last = t.queue, part = got / size * 100, same = last && last.part === part && last.eta === eta;
        t.queue = { part: part, eta: eta, at: same ? last.at : Date.now(), done: done, all: Object.keys(seen).length };
        t.state = ['loading', 'landing', 'queued', 'paused', 'stuck'].filter(function (s) { return states[s]; })[0];
        delete t.gone;
    }
    function poll(JE) {
        polling = true;
        polled = Date.now();
        var mine = owner;
        JE.core.api.plugin('/arr/queue').then(function (r) {
            polling = false;
            if (mine !== owner) return;
            misses = 0;
            /* One service did not answer: what is missing says nothing then */
            var partly = !!((r && r.errors) || []).length, by = {};
            heard = !partly;
            ((r && r.items) || []).forEach(function (x) {
                var k = keyOf(x.source === 'Sonarr' ? 'tv' : 'movie', x.tmdbId);
                (by[k] = by[k] || []).push(x);
            });
            all().forEach(function (t) {
                var rows = by[keyOf(t.type, t.id)];
                if (t.state === 'ready' && !rows) return;
                if (rows) { if (t.state === 'ready') t.seen = {}; digest(t, rows); return; }
                if (partly || t.state === 'waiting' || t.state === 'requested') return;
                /* It has left the queue: being put into the library, most likely. If it does not get there, it was taken out */
                t.gone = t.gone || Date.now();
                if (Date.now() - t.gone > 15 * 60e3) { t.state = 'requested'; t.seen = {}; delete t.gone; } else t.state = 'landing';
                t.queue = null;
            });
            keep();
            draw();
            look();
        }, function () { polling = false; misses++; heard = false; });
    }

    /* ---------- is it in the library? Jellyfin knows first ---------- */
    function find(a, t) {
        var type = t.type === 'tv' ? 'Series' : 'Movie';
        return a.getItems(user(), { Recursive: true, IncludeItemTypes: type, SearchTerm: t.name, Fields: 'ProviderIds', Limit: 30, EnableTotalRecordCount: false }).then(function (r) {
            return ((r && r.Items) || []).filter(function (i) { return i.ProviderIds && String(i.ProviderIds.Tmdb) === String(t.id); })[0];
        }).then(function (item) {
            if (!item || t.type !== 'tv') return item;
            /* A show counts once every episode that was downloaded is there */
            var need = Object.keys(t.seen || {});
            if (!need.length) return t.had ? null : item;
            if (t.lib !== item.Id) { t.lib = item.Id; t.landed = true; }
            return a.getEpisodes(item.Id, { UserId: user(), IsMissing: false }).then(function (e) {
                var there = {};
                ((e && e.Items) || []).forEach(function (x) { for (var n = x.IndexNumber; n <= (x.IndexNumberEnd || x.IndexNumber); n++) there[x.ParentIndexNumber + 'x' + n] = true; });
                return need.every(function (k) { return there[k]; }) ? item : null;
            });
        });
    }
    function look() {
        var a = window.ApiClient, now = Date.now(), mine = owner;
        var close = all().filter(function (t) { return t.state === 'landing'; });
        /* Small films can come and go between two answers of the queue: now and then for those that are only requested */
        var due = close.concat(now - looked > 60e3 ? all().filter(function (t) { return t.state === 'requested' && !t.quiet; }) : []);
        /* Of a new show some episodes can be there while others still load: Jellyfin has a poster of its own then */
        if (now - looked > 20e3) due = due.concat(all().filter(function (t) { return t.type === 'tv' && !t.lib && t.queue && t.queue.done; }));
        if (looking || !due.length || now - looked < 8e3) return;
        looking = true;
        looked = now;
        Promise.all(due.slice(0, 8).map(function (t) {
            return find(a, t).then(function (item) { return item && { t: t, id: item.Id, pic: !!(item.ImageTags && item.ImageTags.Primary) }; }, function () { return null; });
        })).then(function (found) {
            looking = false;
            if (mine !== owner) return;
            found = found.filter(Boolean).filter(function (f) { return f.t.state !== 'loading'; });
            if (all().some(function (t) { var l = t.landed; delete t.landed; return l; }) && !found.length) { keep(); draw(); refresh(); }
            if (!found.length) return;
            found.forEach(function (f) { arrive(f.t, f.id, true); f.t.pic = f.pic; });
            keep();
            draw();
            refresh();
        });
    }
    function arrive(t, id, fresh) {
        if (t.state === 'ready') return;
        t.state = 'ready';
        t.jf = id;
        t.since = Date.now();
        t.queue = null;
        if (fresh) t.fresh = true;
    }
    /* The home page's rows and the library's list get it */
    function refresh() {
        var page = home();
        again();
        if (page) [].forEach.call(page.querySelectorAll('.itemsContainer'), function (c) {
            if (c.fetchData && c.refreshItems && c.querySelector('.overflowPortraitCard:is([data-type="Movie"], [data-type="Series"])')) { try { c.refreshItems(); } catch (e) { /* its own business */ } }
        });
    }
    /* Jellyfin keeps what it got from the server in a store: a minute for the home page's rows, longer for a library's list */
    function store() {
        var top = document.getElementById('reactRoot'), k = top && Object.keys(top).filter(function (n) { return n.indexOf('__reactContainer') === 0; })[0];
        for (var f = k && top[k], i = 0; f && i < 60; f = f.child, i++) {
            var c = f.memoizedProps && f.memoizedProps.client;
            if (c && c.invalidateQueries && c.getQueryCache) return c;
        }
    }
    function isList(q) { return /ViewByType/.test(JSON.stringify(q.queryKey)); }
    /* It is told that the lists are old */
    function again() {
        var c = store();
        if (c) c.invalidateQueries({ predicate: function (q) { return isList(q) || q.queryKey.indexOf('LatestMedia') >= 0; } });
    }
    /* What the list on the screen shows: null with a filter or a letter, where nothing of this belongs */
    function shelfInfo() {
        var c = store(), q = c && c.getQueryCache().getAll().filter(function (x) { return isList(x) && x.isActive(); })[0];
        var set = q && (q.queryKey.filter(function (k) { return k && k.libraryViewSettings; })[0] || {}).libraryViewSettings, data = q && q.state.data;
        if (!set) return {};
        var f = set.Filters || {}, by = [].concat(set.SortBy || [])[0];
        if (set.NameStartsWith || set.NameLessThan || set.Letter || set.Alphabet || Object.keys(f).some(function (k) { return Array.isArray(f[k]) ? f[k].length : f[k]; })) return null;
        return {
            names: by === 'SortName' || by === 'Name' ? (set.SortOrder === 'Descending' ? -1 : 1) : 0,
            first: !set.StartIndex,
            last: !data || !data.Items || (set.StartIndex || 0) + data.Items.length >= (data.TotalRecordCount || 0)
        };
    }
    /* As Jellyfin sorts: without the article in front, and without signs */
    function sorting(name) { return String(name).toLowerCase().replace(/^(the|an?) /, '').replace(/[^\p{L}\p{N} ]/gu, '').trim(); }
    /* The poster ours stands before; null for the end of the list, false when it belongs on another page */
    function follower(spot, t) {
        var mine = sorting(t.name || ''), cards = spot.box.querySelectorAll(':scope > .card:not(.jf-way)');
        for (var i = 0; i < cards.length; i++) {
            var label = cards[i].querySelector('.cardText-first'), other = sorting(label ? label.textContent : '');
            if (cards[i].dataset.id === (t.jf || t.lib)) continue;
            if (mine.localeCompare(other, undefined, { numeric: true }) * spot.names < 0) return i || spot.first ? cards[i] : false;
        }
        return spot.last ? null : false;
    }

    /* ---------- which titles: Seerr's list, once per visit ---------- */
    function list(JE) {
        listing = true;
        listed = Date.now();
        var mine = owner;
        JE.core.api.plugin('/arr/requests?take=30&skip=0&filter=all&userOnly=true').then(function (r) {
            listing = false;
            if (mine !== owner || !r || !r.requests) return;
            var there = {};
            r.requests.forEach(function (q) {
                var k = keyOf(q.type, q.tmdbId), t = titles[k], s = String(q.mediaStatus || '').toLowerCase(), at = Date.parse(q.createdAt) || 0, young = Date.now() - at < NEW;
                /* (A show asked for twice: the newest comes first) */
                if (!/^(movie|tv)$/.test(q.type) || !q.tmdbId || q.is4k || there[k]) return;
                there[k] = true;
                if (q.requestStatus === 3 || /blocklisted|deleted/.test(s) || (early(q) && !(t && t.queue))) { if (!t || !t.queue) delete titles[k]; return; }
                if (s === 'available') {
                    if (!q.jellyfinMediaId || (t && t.opened) || (!t && !young) || (t && t.quiet)) { if (!t || !t.opened) delete titles[k]; return; }
                } else if (t && t.opened) { delete titles[k]; t = null; }
                if (!t) t = titles[k] = { type: q.type, id: q.tmdbId, state: 'requested', had: s === 'partially available' };
                t.at = Math.max(at, t.at || 0);
                if (q.jellyfinMediaId) t.lib = q.jellyfinMediaId;
                if (q.title && q.title !== 'Unknown') t.name = q.title;
                if (/^https:\/\/image\.tmdb\.org\/[\w./-]+$/.test(q.posterUrl || '')) t.poster = q.posterUrl;
                if (s === 'available') arrive(t, q.jellyfinMediaId);
                else {
                    if (q.requestStatus === 1) t.state = 'waiting'; else if (t.state === 'waiting') t.state = 'requested';
                    /* Asked for long ago and still not found: only shows once it is in the queue */
                    t.quiet = !young;
                }
            });
            all().forEach(function (t) { if (!there[keyOf(t.type, t.id)] && Date.now() - (t.at || 0) > 2 * 60e3) delete titles[keyOf(t.type, t.id)]; });
            keep();
            draw();
            if (Object.keys(titles).length && !polling) poll(JE);
        }, function () { listing = false; });
    }

    /* ---------- a poster that fills up. Only moved and faded, so it costs next to nothing ---------- */
    function picture(src) {
        var img = el('img');
        img.alt = '';
        img.onerror = function () { img.remove(); };
        img.src = src;
        return img;
    }
    function art(t) {
        var box = el('span', 'jf-way-art');
        box.setAttribute('aria-hidden', 'true');
        box.appendChild(el('span', 'material-icons ' + (t.type === 'tv' ? 'tv' : 'movie'))).setAttribute('aria-hidden', 'true');
        var level = null, hold = null;
        if (t.poster) {
            box.appendChild(picture(t.poster)).className = 'jf-way-dim';
            level = box.appendChild(el('span', 'jf-way-level'));
            level.appendChild(el('span', 'jf-way-back'));
            hold = level.appendChild(el('span', 'jf-way-wave')).appendChild(el('span', 'jf-way-hold')).appendChild(el('span', 'jf-way-still'));
            hold.appendChild(picture(t.poster));
        }
        if (t.poster) box.appendChild(el('span', 'jf-way-lens')).appendChild(el('span')).appendChild(picture(t.poster));
        box.appendChild(el('span', 'jf-way-light'));
        var number = box.appendChild(el('span', 'jf-way-number')), digits = number.appendChild(el('b'));
        number.appendChild(el('small', '', '%'));
        var play = box.appendChild(el('span', 'jf-way-play'));
        play.appendChild(el('span', 'material-icons play_arrow')).setAttribute('aria-hidden', 'true');
        return { box: box, level: level, hold: hold, digits: digits, at: -1 };
    }
    function pour(v, t) {
        var p = progress(t), first = v.at < 0;
        /* Small steps back are the guess having been too quick: wait for the queue to catch up */
        if (!first && p < v.at && v.at - p < 6) p = v.at;
        if (v.state !== stage(t)) {
            v.state = v.box.dataset.state = stage(t);
            if (t.fresh && t.state === 'ready') v.box.classList.add('jf-fresh');
        }
        if (Math.abs(p - v.at) < .02) return;
        var far = first || Math.abs(p - v.at) > 3;
        v.at = p;
        if (v.level) {
            v.box.classList.toggle('jf-far', far);
            if (first) { v.level.getBoundingClientRect(); }
            v.level.style.transform = 'translateY(' + (100 - p) + '%)';
            v.hold.style.transform = 'translateY(' + (p - 100) + '%)';
        }
        v.digits.textContent = Math.floor(p);
    }
    /* For request.js: puts a filling poster into a box and keeps it going until the box is gone */
    function attach(box, type, id, change) {
        read();
        var t = titles[keyOf(type, id)];
        if (!t || views.some(function (v) { return v.into === box; })) return;
        var v = art(t);
        v.into = box;
        v.key = keyOf(type, id);
        v.change = change;
        box.appendChild(v.box);
        views.push(v);
        paint();
    }

    /* ---------- among the other posters ---------- */
    function open(t) {
        var id = t.state === 'ready' ? t.jf : t.lib;
        if (id) {
            if (t.state === 'ready') { t.opened = true; keep(); }
            location.hash = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId();
            return;
        }
        var JE = plugin();
        if (JE && JE.loader) JE.loader.ensure(['seerr']).then(function () { return JE.jellyseerrMoreInfo.open(t.id, t.type); });
    }
    /* Built like Jellyfin's cards, so that it is as large as those beside it */
    function card(t, shape) {
        var b = el(isTv() ? 'button' : 'div', 'card ' + shape + 'Card jf-way jf-way-new'), v = art(t), box = b.appendChild(el('div', 'cardBox cardBox-bottompadded'));
        if (isTv()) b.type = 'button'; else { b.tabIndex = 0; b.setAttribute('role', 'button'); }
        var scale = box.appendChild(el('div', 'cardScalable'));
        scale.appendChild(el('div', 'cardPadder cardPadder-' + shape));
        scale.appendChild(v.box);
        box.appendChild(el('div', 'cardText cardTextCentered cardText-first', t.name || ''));
        v.note = box.appendChild(el('div', 'cardText cardTextCentered cardText-secondary jf-way-note'));
        v.key = b.dataset.key = keyOf(t.type, t.id);
        v.into = b;
        v.poster = t.poster;
        function press(e) {
            /* Not for the row behind, which would look for a title of Jellyfin's */
            e.stopPropagation();
            e.preventDefault();
            if (titles[v.key]) open(titles[v.key]);
        }
        b.addEventListener('click', press);
        if (!isTv()) b.addEventListener('keydown', function (e) { if (e.key === 'Enter') press(e); });
        b.addEventListener('animationend', function (e) { if (e.target === b) b.classList.remove('jf-way-new'); });
        views.push(v);
        return b;
    }
    /* Where posters of a kind stand: the first row of new films or shows on the home page, the list of a library */
    function spots() {
        var page = home(), shelf = page ? null : library(), list = [];
        if (page) [['movie', 'Movie', 'movies'], ['tv', 'Series', 'tvshows']].forEach(function (k) {
            var rows = [].filter.call(page.querySelectorAll('.itemsContainer'), function (c) { return c.querySelector('.overflowPortraitCard[data-type="' + k[1] + '"]'); });
            var named = rows.filter(function (c) { var s = c.closest('.verticalSection'); return s && s.querySelector('a[href*="collectionType=' + k[2] + '"]'); });
            if (rows.length) list.push({ box: named[0] || rows[0], type: k[0], shape: 'overflowPortrait' });
        });
        if (shelf) {
            var box = shelf.querySelector('.pageTabContent.is-active .itemsContainer') || shelf.querySelector('.itemsContainer'), back = shelf.querySelector('.pageTabContent.is-active .btnPreviousPage');
            var info = box && box.querySelector('.portraitCard:not(.jf-way)') && !(back && !back.disabled) && shelfInfo();
            /* Sorted by name it stands where Jellyfin's poster will be; sorted otherwise it comes first */
            if (info && (info.names || info.first !== false)) list.push({ box: box, type: shelf.id === 'moviesPage' ? 'movie' : 'tv', shape: 'portrait', names: info.names, first: info.first, last: info.last });
        }
        return list;
    }
    /* Rows are filled anew now and then, and ours go with the rest: back in before anybody sees it */
    var guard = new MutationObserver(function () { draw(); }), guarded = [];
    function place() {
        var list = spots(), used = {}, now = Date.now();
        if (list.length !== guarded.length || list.some(function (s, i) { return s.box !== guarded[i]; })) {
            guard.disconnect();
            guarded = list.map(function (s) { guard.observe(s.box, { childList: true }); return s.box; });
        }
        list.forEach(function (spot) {
            var at = 0, chips = {}, twins = [];
            all().filter(function (t) { return t.type === spot.type && shown(t) && !t.opened; }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).forEach(function (t) {
                var id = t.jf || t.lib, twin = id && spot.box.querySelector('.card[data-id="' + id + '"]'), k = spot.shape + keyOf(t.type, t.id), age = now - (t.since || 0);
                if (t.state === 'ready') {
                    /* Just arrived: ours shows it, then hands over to Jellyfin's once that has its picture */
                    if (!t.fresh || age > 9e4 && !twin) return;
                    if (twin && age > 5e3 && (t.pic || age > 9e4)) { melt(t, twin, k); return; }
                } else if (twin) { chips[id] = t; return; }
                var next = spot.names ? follower(spot, t) : undefined;
                if (next === false) return;
                if (twin) twins.push(twin);
                var c = own[k], v = c && views.filter(function (x) { return x.into === c; })[0];
                /* Its picture came later */
                if (!v || v.poster !== t.poster) { if (c) c.remove(); c = own[k] = card(t, spot.shape); }
                used[k] = true;
                if (next !== undefined) {
                    var after = c.nextElementSibling;
                    while (after && (after.classList.contains('jf-way') || after === twin)) after = after.nextElementSibling;
                    if (c.parentNode !== spot.box || after !== next) spot.box.insertBefore(c, next);
                    return;
                }
                if (spot.box.children[at] !== c) spot.box.insertBefore(c, spot.box.children[at] || null);
                at++;
            });
            [].forEach.call(spot.box.querySelectorAll('.jf-way-twin'), function (c) { if (twins.indexOf(c) < 0) c.classList.remove('jf-way-twin'); });
            twins.forEach(function (c) { c.classList.add('jf-way-twin'); });
            /* A show that is there already, with more of it coming: a mark on its own poster */
            [].forEach.call(spot.box.querySelectorAll('.jf-way-chip'), function (c) { if (!chips[c.dataset.id] || c.closest('.card').dataset.id !== c.dataset.id) c.remove(); });
            Object.keys(chips).forEach(function (id) {
                var t = chips[id], host = spot.box.querySelector('.card[data-id="' + id + '"] .cardScalable'), chip = host && host.querySelector('.jf-way-chip');
                var text = t.state === 'loading' ? Math.floor(progress(t)) + '%' : words(t);
                if (!host) return;
                if (!chip) {
                    chip = host.appendChild(el('span', 'jf-way-chip'));
                    chip.dataset.id = id;
                    chip.appendChild(el('span', 'material-icons')).setAttribute('aria-hidden', 'true');
                    chip.appendChild(el('span'));
                }
                chip.firstChild.className = 'material-icons ' + (seeking(t) ? 'search' : t.state === 'loading' ? 'arrow_downward' : 'schedule');
                if (chip.lastChild.textContent !== text) chip.lastChild.textContent = text;
            });
        });
        Object.keys(own).forEach(function (k) { if (!used[k]) { own[k].remove(); delete own[k]; } });
        recheck();
    }
    /* Ours moves onto Jellyfin's poster, which loads underneath, and fades away from it */
    function melt(t, twin, k) {
        var c = own[k], v = c && views.filter(function (x) { return x.into === c; })[0], host = twin.querySelector('.cardScalable');
        t.fresh = false;
        twin.classList.remove('jf-way-twin');
        delete own[k];
        if (!c) return;
        var focus = c === document.activeElement;
        views = views.filter(function (x) { return x !== v; });
        if (v && host) {
            v.box.classList.remove('jf-fresh');
            v.box.classList.add('jf-way-over');
            host.appendChild(v.box);
            setTimeout(function () { v.box.classList.add('jf-way-gone'); setTimeout(function () { v.box.remove(); }, 1000); }, 2000);
        }
        c.remove();
        if (focus) (twin.matches('button, [tabindex]') ? twin : twin.querySelector('a, button') || twin).focus({ preventScroll: true });
    }
    /* Jellyfin gets the picture a moment after the film */
    var asked = 0;
    function recheck() {
        var now = Date.now(), list = all().filter(function (t) { return t.fresh && t.state === 'ready' && !t.pic && now - t.since < 9e4; });
        if (!list.length || now - asked < 6e3 || now - list[0].since < 3e3) return;
        asked = now;
        list.forEach(function (t) {
            window.ApiClient.getItem(user(), t.jf).then(function (i) {
                if (t.pic || !i.ImageTags || !i.ImageTags.Primary) return;
                t.pic = true;
                refresh();
            }, function () { /* the next time */ });
        });
    }
    /* Seerr's posters on the search page and in the plugin's rows */
    function inResults() {
        [].forEach.call(document.querySelectorAll('.page:not(.hide) .jellyseerr-card'), function (c) {
            var a = c.querySelector('[data-tmdb-id]'), box = c.querySelector('.jellyseerr-poster-image'), t = a && box && titles[keyOf(a.dataset.mediaType, a.dataset.tmdbId)];
            if (t && shown(t) && t.state !== 'ready') attach(box, t.type, t.id);
        });
    }

    /* ---------- the button on a title's own window or page ---------- */
    function pill(t, press) {
        var b = el('button', 'jf-way-pill'), v = { key: keyOf(t.type, t.id), into: b, pill: b };
        b.type = 'button';
        v.bar = b.appendChild(el('span', 'jf-way-bar'));
        b.appendChild(el('span', 'jf-way-light'));
        var going = b.appendChild(el('span', 'jf-way-going'));
        v.head = going.appendChild(el('b'));
        v.note = going.appendChild(el('span'));
        var ready = b.appendChild(el('span', 'jf-way-go'));
        ready.appendChild(el('span', 'material-icons play_arrow')).setAttribute('aria-hidden', 'true');
        v.go = ready.appendChild(el('span', '', 'Play'));
        b.addEventListener('click', function () { var now = titles[v.key]; if (now && now.state === 'ready') press(now); });
        views.push(v);
        return b;
    }
    var HEADS = { waiting: 'Requested', requested: 'Requested', queued: 'In the queue', paused: 'Paused', stuck: 'Held up', landing: 'Downloaded' };
    var NOTES = { waiting: 'Waiting for approval', requested: '', queued: 'Starts soon', paused: '', stuck: 'Taking longer than usual', landing: 'Almost there' };
    function pourPill(v, t) {
        var p = progress(t), b = v.pill;
        if (v.state !== stage(t)) {
            v.state = b.dataset.state = stage(t);
            b.setAttribute('aria-disabled', String(t.state !== 'ready'));
        }
        if (v.at === undefined || p > v.at || v.at - p > 6) { v.at = p; v.bar.style.transform = 'translateX(' + (p - 100) + '%)'; }
        var head = t.state === 'loading' ? 'Downloading ' + Math.floor(v.at) + '%' : HEADS[t.state] || '';
        var note = t.state === 'loading' ? [t.queue && t.queue.eta ? words(t) : '', count(t)].filter(Boolean).join(' · ') : NOTES[t.state] || '';
        if (t.state === 'ready') return;
        if (seeking(t)) { head = words(t); note = head === 'Searching' ? 'Looking for a copy' : 'Nothing found yet'; }
        if (v.head.textContent !== head) v.head.textContent = head;
        if (v.note.textContent !== note) v.note.textContent = note;
    }
    /* To its page, and Play there is pressed: like this Back leads to the page, and a show starts where Jellyfin would */
    function play(t) {
        var JE = plugin(), until = Date.now() + 8000, at = '#/details?id=' + t.jf;
        t.opened = true;
        keep();
        if (JE && JE.jellyseerrMoreInfo) JE.jellyseerrMoreInfo.close();
        location.hash = at + '&serverId=' + window.ApiClient.serverId();
        var wait = setInterval(function () {
            var b = document.querySelector('.itemDetailPage:not(.hide) .mainDetailButtons .btnPlay:not(.hide)');
            if (Date.now() > until || location.hash.indexOf(at) !== 0) { clearInterval(wait); return; }
            /* (The page is kept between titles: only once it shows this one) */
            var name = document.querySelector('.itemDetailPage:not(.hide) .itemName');
            if (!b || !name || !b.offsetWidth || !name.textContent || name.textContent === old) return;
            clearInterval(wait);
            b.click();
        }, 150);
        var last = document.querySelector('.itemDetailPage .itemName'), old = last ? last.textContent : '';
    }
    /* The plugin's window about a title that is not in the library yet */
    function inWindow() {
        var box = details(), info = box && box.querySelector('.header-info'), there = box && box.querySelector('.jf-way-pill');
        if (!info) return;
        var t = titles[keyOf(box.dataset.mediaType, box.dataset.tmdbId)];
        /* What was there all along has the plugin's own button */
        if (!t || !shown(t) || (there && there.dataset.key !== keyOf(t.type, t.id))) { if (there) there.remove(); if (!t || !shown(t)) return; there = null; }
        if (!there) {
            there = pill(t, play);
            there.dataset.key = keyOf(t.type, t.id);
            (info.querySelector('.je-more-info-actions') || info.lastElementChild).before(there);
        }
        var poster = box.querySelector('.header-poster');
        if (poster) attach(poster, t.type, t.id);
    }
    /* Jellyfin's page of a show whose next episodes are still coming */
    var page = { id: '', key: '' };
    function onPage() {
        var m = /^#\/details\?(?:.*&)?id=([0-9a-f]+)/i.exec(location.hash), box = document.querySelector('.itemDetailPage:not(.hide) .mainDetailButtons');
        if (!m || !box) return;
        if (page.id !== m[1]) {
            page = { id: m[1], key: '' };
            var mine = page;
            /* Nothing on the way: no need to ask what page this is */
            if (!all().some(function (t) { return t.type === 'tv' && t.state !== 'ready'; })) { page.id = ''; return; }
            window.ApiClient.getItem(user(), m[1]).then(function (i) { if (i.Type === 'Series' && i.ProviderIds && i.ProviderIds.Tmdb) mine.key = keyOf('tv', i.ProviderIds.Tmdb); }, function () { /* no button then */ });
            return;
        }
        var t = titles[page.key], there = box.parentNode.querySelector('.jf-way-pill');
        if (there && (there.dataset.id !== page.id || !t || t.opened)) { there.remove(); there = null; }
        if (!there && t && !t.opened && t.queue && t.state !== 'ready') {
            there = pill(t, function (now) {
                now.opened = true;
                keep();
                location.replace('#/details?id=' + page.id + '&serverId=' + window.ApiClient.serverId() + '&new=' + Date.now());
            });
            there.dataset.id = page.id;
            there.classList.add('jf-way-more');
            there.querySelector('.play_arrow').className = 'material-icons refresh';
            there.querySelector('.jf-way-go > :last-child').textContent = 'Show new episodes';
            box.after(there);
        }
    }

    function draw() {
        place();
        inResults();
        inWindow();
        onPage();
        paint();
    }
    function paint() {
        views = views.filter(function (v) { return v.into.isConnected || !v.drawn; });
        views.forEach(function (v) {
            var t = titles[v.key];
            v.drawn = v.into.isConnected;
            if (!t) { if (v.change) { v.box.remove(); v.into = v.box; } return; }
            if (v.pill) { pourPill(v, t); return; }
            pour(v, t);
            var text = words(t), many = t.queue && t.queue.all > 1 && t.state === 'loading' ? ' · ' + t.queue.done + '/' + t.queue.all : '';
            if (v.note && v.note.textContent !== text + many) v.note.textContent = text + many;
            if (v.change && v.text !== text) v.change();
            v.text = text;
        });
    }

    /* ---------- something was requested ---------- */
    function add(item, type, status) {
        read();
        var out = item.releaseDate || item.firstAirDate, k = keyOf(type, item.id), t = titles[k], info = item.mediaInfo || {};
        /* Not out yet: it stays in the list of requests, and comes here when its download begins */
        if (out && Date.parse(out) > Date.now()) return;
        if (!t || t.state === 'ready') t = titles[k] = { type: type, id: item.id, lib: info.jellyfinMediaId, had: info.status === 4 || info.status === 5 || !!info.jellyfinMediaId };
        t.at = Date.now();
        t.name = item.title || item.name || t.name;
        if (/^\/[\w.-]+$/.test(item.posterPath || '')) t.poster = 'https://image.tmdb.org/t/p/w342' + item.posterPath;
        if (!t.queue) t.state = status === 2 ? 'waiting' : 'requested';
        delete t.quiet;
        delete t.opened;
        keep();
        draw();
        /* Seerr once more in a moment: it knows whether it is out, and whether somebody has to say yes */
        listed = Date.now() - AGAIN + 4e3;
    }

    /* Requested in one of the plugin's own places: Seerr's list says what it was */
    document.addEventListener('jellyseerr-media-requested', function (e) {
        var d = e.detail || {};
        if (!d.is4k && !titles[keyOf(d.mediaType, d.tmdbId)]) listed = Date.now() - AGAIN + 1500;
    });

    window.jfOnTheWay = {
        add: add,
        attach: attach,
        early: early,
        get: function (type, id) {
            read();
            var t = titles[keyOf(type, id)];
            return t && shown(t) ? { state: stage(t), percent: Math.floor(progress(t)), text: words(t), id: t.jf } : null;
        }
    };

    /* ---------- the clock ---------- */
    setInterval(function () {
        var JE = plugin();
        if (!JE || document.hidden) return;
        read();
        var here = home() || library() || details() || document.querySelector('.jf-request, .itemDetailPage:not(.hide), .page:not(.hide) .jellyseerr-card');
        if (!here) return;
        var now = Date.now(), list30 = JE.pluginConfig.DownloadsPollIntervalSeconds || 30;
        if (!listing && now - listed > AGAIN) list(JE);
        if (!Object.keys(titles).length) return;
        var busy = all().some(function (t) { return t.state !== 'ready' && !t.opened; });
        /* The plugin keeps an answer for as long as its setting says: asking more often brings nothing new */
        if (busy && !polling && now - polled > Math.max(5, Math.min(60, list30)) * 1000 * Math.min(1 + misses, 6)) poll(JE);
        look();
        draw();
    }, 1000);
}());
