/* =====================================================================================================================
   ON THE WAY: what you requested, on the home page. Each poster fills up with colour while it downloads, says how long it
   still takes, and turns into something to watch once it is in the library. Looks are in theme.css, under the same name.
   Progress comes from Sonarr and Radarr through the Jellyfin Enhanced plugin ("/arr/queue"). Seerr is asked which titles
   there are when the home page opens and after a request, never while waiting: it is slow and a minute behind.
   Whether a title is there is asked of Jellyfin itself. Between two answers the level moves on by the time that is left.
   Nothing is asked while the page is hidden, or while neither the home page nor the request panel is open.
   Loaded by glass/glass.js, used by request.js. Without the plugin nothing shows.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfOnTheWay) return;

    var DAY = 864e5, NEW = 3 * DAY, AGAIN = 5 * 60e3;
    var titles = {}, owner = '', views = [], row = null;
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
    function home() { return document.querySelector('.page:not(.hide) .homeSectionsContainer'); }
    function keyOf(type, id) { return type + id; }
    function all() { return Object.keys(titles).map(function (k) { return titles[k]; }); }
    /* Not out yet. Some versions of the plugin say so of every film without a date for discs, however old */
    function early(q) {
        var cinema = Date.parse(q.theatricalReleaseDate), disc = Date.parse(q.digitalReleaseDate);
        return !!q.isComingSoon && !(q.type === 'movie' && (disc < Date.now() || cinema < Date.now() - 180 * DAY));
    }
    function shown(t) { return !t.quiet || !!t.queue; }

    /* ---------- kept in this browser, for each account: the row is there at once the next time ---------- */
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
        try { localStorage.setItem('jfOnTheWay.' + owner, JSON.stringify(titles, function (k, v) { return k === 'level' || k === 'queue' ? undefined : v; })); } catch (e) { /* full or not allowed */ }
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
    function words(t) {
        var q = t.queue, rest;
        if (t.state === 'ready') return 'Ready to watch';
        if (t.state === 'waiting') return 'Waiting for approval';
        if (t.state === 'landing') return 'Almost there';
        if (t.state === 'stuck') return 'Held up';
        if (t.state === 'queued') return 'In the queue';
        if (t.state === 'paused') return 'Paused';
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
        }, function () { polling = false; misses++; });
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
        if (looking || !due.length || now - looked < 8e3) return;
        looking = true;
        looked = now;
        Promise.all(due.slice(0, 8).map(function (t) {
            return find(a, t).then(function (item) { return item && { t: t, id: item.Id }; }, function () { return null; });
        })).then(function (found) {
            looking = false;
            if (mine !== owner) return;
            found = found.filter(Boolean).filter(function (f) { return f.t.state !== 'loading'; });
            if (!found.length) return;
            found.forEach(function (f) { arrive(f.t, f.id, true); });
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
    /* The other rows of the home page show it too */
    function refresh() {
        var page = home();
        if (page) [].forEach.call(page.querySelectorAll('.itemsContainer'), function (c) {
            if (c.fetchData && c.refreshItems && !c.contains(document.activeElement)) { try { c.refreshItems(); } catch (e) { /* its own business */ } }
        });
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
        box.appendChild(el('span', 'material-icons ' + (t.type === 'tv' ? 'tv' : 'movie'))).setAttribute('aria-hidden', 'true');
        var level = null, hold = null;
        if (t.poster) {
            box.appendChild(picture(t.poster)).className = 'jf-way-dim';
            level = box.appendChild(el('span', 'jf-way-level'));
            level.appendChild(el('span', 'jf-way-back'));
            hold = level.appendChild(el('span', 'jf-way-wave')).appendChild(el('span', 'jf-way-hold')).appendChild(el('span', 'jf-way-still'));
            hold.appendChild(picture(t.poster));
        }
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
        if (v.state !== t.state) {
            v.state = v.box.dataset.state = t.state;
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
        draw();
    }

    /* ---------- the row ---------- */
    function open(t) {
        if (t.state === 'ready' && t.jf) {
            t.opened = true;
            keep();
            location.hash = '#/details?id=' + t.jf + '&serverId=' + window.ApiClient.serverId();
            return;
        }
        var JE = plugin();
        if (JE && JE.loader) JE.loader.ensure(['seerr']).then(function () { return JE.jellyseerrMoreInfo.open(t.id, t.type); });
    }
    function card(t) {
        var b = el('button', 'jf-way overflowPortraitCard'), v = art(t);
        b.type = 'button';
        b.appendChild(v.box);
        b.appendChild(el('span', 'jf-way-name', t.name || ''));
        v.note = b.appendChild(el('span', 'jf-way-note'));
        v.count = b.appendChild(el('span', 'jf-way-count'));
        v.key = b.dataset.key = keyOf(t.type, t.id);
        v.into = b;
        v.poster = t.poster;
        b.addEventListener('click', function () { if (titles[v.key]) open(titles[v.key]); });
        views.push(v);
        return b;
    }
    function place() {
        var page = home(), list = all().filter(function (t) { return shown(t) && !t.opened; }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
        if (!page || !page.children.length) return;
        if (!list.length) { if (row) { row.remove(); row = null; } return; }
        var field = page.querySelector(':scope > .jf-request-field');
        if (!field) return;
        if (!row || !row.isConnected || row.parentNode !== page) {
            if (row) row.remove();
            row = el('div', 'verticalSection jf-way-row');
            row.appendChild(el('h2', 'sectionTitle sectionTitle-cards padded-left', 'On the way'));
            row.appendChild(el('div', 'jf-way-list padded-left padded-right'));
        }
        if (field.nextElementSibling !== row) field.after(row);
        var box = row.lastChild, old = {};
        [].slice.call(box.children).forEach(function (c) { old[c.dataset.key] = c; });
        list.forEach(function (t, i) {
            var k = keyOf(t.type, t.id), c = old[k], v = views.filter(function (x) { return x.into === c; })[0];
            /* Its picture came later */
            if (c && v && v.poster !== t.poster) { c.remove(); c = null; }
            if (!c) c = card(t);
            delete old[k];
            if (box.children[i] !== c) box.insertBefore(c, box.children[i] || null);
        });
        Object.keys(old).forEach(function (k) { old[k].remove(); });
    }
    function draw() {
        place();
        views = views.filter(function (v) { return v.into.isConnected || !v.drawn; });
        views.forEach(function (v) {
            var t = titles[v.key];
            v.drawn = v.into.isConnected;
            if (!t) { if (v.change) { v.box.remove(); v.into = v.box; } return; }
            pour(v, t);
            var text = words(t), many = count(t);
            if (v.note && v.note.textContent !== text) v.note.textContent = text;
            if (v.count && v.count.textContent !== many) v.count.textContent = many;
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
        if (!t || t.state === 'ready') t = titles[k] = { type: type, id: item.id, had: info.status === 4 || info.status === 5 || !!info.jellyfinMediaId };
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

    window.jfOnTheWay = {
        add: add,
        attach: attach,
        early: early,
        get: function (type, id) {
            read();
            var t = titles[keyOf(type, id)];
            return t && shown(t) ? { state: t.state, percent: Math.floor(progress(t)), text: words(t), id: t.jf } : null;
        }
    };

    /* ---------- the clock ---------- */
    setInterval(function () {
        var JE = plugin();
        if (!JE || document.hidden) return;
        read();
        var here = home() || document.querySelector('.jf-request');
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
