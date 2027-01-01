/* =====================================================================================================================
   ON THE WAY: what you requested, among the other posters: first in "Recently Added" and in the lists of the Movies
   and Shows libraries. While a copy is looked for, a light wanders over the grey poster. It then fills up with colour,
   says how long it still takes, and gives its place to Jellyfin's own poster once that is there. Looks are in theme.css, under the same name.
   The title's own window or page has a button that fills up and then becomes Play.
   Progress comes from Sonarr and Radarr through the add-on in quick-updates, or without it, and then slower, through the
   Jellyfin Enhanced plugin ("/arr/queue"). Seerr is asked which titles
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
    /* The add-on: whether it is there, its count of new files, and whether that has just changed */
    var quick, files, news = false, dull = 0;
    /* A second Seerr for another language, if the add-on has one: its name, mark and libraries. Its titles are "two" */
    var second = null, secondAsked = null, settled = false;

    /* ---------- helpers ---------- */
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function user() { var a = window.ApiClient; return (a && a.getCurrentUserId && a.getCurrentUserId()) || ''; }
    function seerr() { return window.jfSeerr ? window.jfSeerr.now() : null; }
    function isTv() { return document.documentElement.classList.contains('layout-tv'); }
    function home() { return document.querySelector('.page:not(.hide) .homeSectionsContainer'); }
    /* A library's first tab: the list of its films or shows */
    function library() {
        var tab = /[?&]tab=(\d+)/.exec(location.hash);
        /* (On TVs the shows have a page of their own) */
        return tab && tab[1] !== '0' ? null : document.querySelector('#moviesPage:not(.hide), #tvshowsPage:not(.hide), #tvRecommendedPage:not(.hide)');
    }
    function details() { return document.querySelector(':is(.je-more-info-modal, .jf-page).active:not(.jf-window-copy)'); }
    /* Which language it is about */
    function inOther(box) { return box.dataset.two ? box.dataset.two === 'yes' : document.documentElement.classList.contains('jf-request-two'); }
    function keyOf(type, id, two) { return type + id + (two ? '-two' : ''); }
    function key(t) { return keyOf(t.type, t.id, t.two); }
    function fromAddOn(path, more) {
        var a = window.ApiClient, o = { type: 'GET', dataType: 'json', url: a.getUrl('QuickUpdates/' + path) };
        for (var k in more) o[k] = more[k];
        return a.ajax(o);
    }
    /* Asked once per visit. Null for people without it */
    function other() {
        if (!secondAsked) {
            var mine = owner;
            secondAsked = fromAddOn('Second').then(function (r) {
                if (!r || !r.On) return null;
                /* The libraries' names: on TVs a row on the home page says no more than that */
                return window.ApiClient.getUserViews({}, window.ApiClient.getCurrentUserId()).then(function (v) { return v.Items || []; }, function () { return []; }).then(function (l) {
                    r.Names = l.map(function (i) { return [i.Name, i.Id]; });
                    return r;
                });
            }, function (e) { return e && e.status === 404 ? null : second; }).then(function (r) {
                if (mine !== owner) return null;
                second = r;
                settled = true;
                try { localStorage.setItem('jfOnTheWaySecond.' + owner, JSON.stringify(r)); } catch (e) { /* full or not allowed */ }
                draw();
                return r;
            });
        }
        return secondAsked;
    }
    /* What a title will look like in the library (add-on 1.5.5.0): its poster there, its logo, its text. Asked once per visit */
    var looks = {};
    function lookOf(type, id, two) {
        var k = type + id + !!two;
        return looks[k] = looks[k] || fromAddOn('Look/' + type + '/' + id + (two ? '?theirs=true' : '')).then(function (l) {
            ['Poster', 'Logo'].forEach(function (p) { if (l && l[p]) l[p] = window.ApiClient.getUrl('QuickUpdates/Look/Picture/' + l[p]); });
            return l || null;
        }, function () { return null; });
    }
    /* Its poster from the library's own provider. It takes the place of Seerr's only while nobody is looking at that one */
    function dressUp(t) {
        if (t.next) promote(t);
        if (t.faced || !quick) return;
        Object.defineProperty(t, 'faced', { value: true });     /* (for this visit: not kept) */
        lookOf(t.type, t.id, t.two).then(function (l) {
            if (!l || !l.Poster || l.Poster === t.face) return;
            var img = new Image();
            img.onload = function () {
                t.next = l.Poster;
                keep();
                promote(t);
            };
            img.src = l.Poster;
        });
    }
    function inSight(e) {
        var r = e.getBoundingClientRect();
        return r.width && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    }
    function promote(t) {
        var covered = document.hidden || document.querySelector('.jf-request, .jf-page.active, .je-more-info-modal.active');
        if (!covered && posterSrc(t) && views.some(function (v) { return v.poster && v.key === key(t) && v.into.isConnected && inSight(v.into); })) return;
        t.face = t.next;
        delete t.next;
        keep();
        /* (Not from within the drawing that asked for this) */
        setTimeout(draw, 0);
    }
    function posterSrc(t) { return t.face || t.poster; }
    function isTheirs(id) { return !!second && !!id && second.Libraries.indexOf(id.replace(/-/g, '').toLowerCase()) >= 0; }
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
        second = secondAsked = null;
        settled = false;
        /* As it was the last time, so that nothing stands in the wrong row until the answer is here */
        try { var was = localStorage.getItem('jfOnTheWaySecond.' + owner); if (was) { second = JSON.parse(was); settled = true; } } catch (e) { /* nothing kept */ }
        listed = polled = looked = misses = 0;
        try {
            var kept = JSON.parse(localStorage.getItem('jfOnTheWay.' + owner)) || {};
            Object.keys(kept).forEach(function (k) { var t = kept[k]; if (t && /^(movie|tv)$/.test(t.type) && t.id) titles[k] = t; });
        } catch (e) { /* nothing kept */ }
    }
    function keep() {
        try { localStorage.setItem('jfOnTheWay.' + owner, JSON.stringify(titles, function (k, v) { return /^(fresh|pic|held|born|met|sought)$/.test(k) ? undefined : v; })); } catch (e) { /* full or not allowed */ }
    }

    /* ---------- where a title stands ---------- */
    /* "02:10:05" or "1.02:10:05" in seconds */
    function seconds(text) {
        var m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(text || '');
        return m ? (+m[1] || 0) * 86400 + m[2] * 3600 + m[3] * 60 + +m[4] : 0;
    }
    function left(s) {
        if (s < 60) return 'under a minute';
        var min = Math.round(s / 60), h = Math.floor(min / 60);
        if (min < 60) return min + ' min';
        if (h < 24) return h + ' h' + (min % 60 && h < 10 ? ' ' + min % 60 + ' min' : '');
        return h < 36 ? 'about a day' : Math.round(h / 24) + ' days';
    }
    function rest(t) { return t.queue && t.queue.eta ? left(Math.max(t.queue.eta - since(t.queue), 0)) : ''; }
    /* Seconds since the queue said something new. Sonarr and Radarr ask the download program about once a minute, so after
       a minute and a half without news it has probably stopped, and the guess stops too */
    function since(q) { return Math.min(90, (Date.now() - q.at) / 1000); }
    /* The queue's answer, moved on by the time since: a quarter of the way at most, in case it has slowed down. When it has,
       the level stands still until the download has caught up. It only falls when another copy is loaded instead */
    function progress(t) {
        var q = t.queue, p = t.state === 'landing' || t.state === 'ready' ? 100 : 0;
        if (!q || p) return p;
        p = q.part;
        if (q.eta && t.state === 'loading') p += Math.min(25, (100 - p) * Math.min(1, since(q) / q.eta));
        p = Math.min(p, 99);
        if (t.held > p && t.held - p < 26) return t.held;
        t.held = p;
        return p;
    }
    /* Approved, and nothing is coming yet: Sonarr or Radarr is looking for a copy. Not claimed while they do not answer */
    function seeking(t) { return t.state === 'requested' && heard; }
    /* The add-on asks Sonarr and Radarr how the search stands (t.seek). Without it, two minutes are taken for the end of it.
       A later release is taken all the same: both watch for new ones */
    function none(t) { return seeking(t) && (t.seek ? t.seek.state !== 'searching' : Date.now() - Math.max(t.at || 0, t.look || 0) > 2 * 60e3); }
    function stage(t) { return none(t) ? (t.seek && /^(unknown|landed)$/.test(t.seek.state) ? 'requested' : 'none') : seeking(t) ? 'searching' : t.state; }
    function when(date) { return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: new Date(date).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
    /* What the button on its page says beside that */
    function outlook(t) {
        var s = t.seek || {};
        if (/^(unknown|landed)$/.test(s.state)) return '';
        if (soon(t)) {
            var home = s.date || (t.out && t.out.home), first = t.out && t.out.cinema;
            if (home) return 'Expected ' + when(home);
            return first > Date.now() ? 'In cinemas ' + when(first) : first > Date.now() - 90 * DAY ? 'In cinemas now' : 'Will arrive by itself';
        }
        if (s.state === 'more') return s.date ? 'Next episode ' + when(s.date) : 'Will arrive by itself';
        return 'Will arrive by itself';
    }
    /* Nothing to find yet: Radarr says so, or it was in cinemas only, for less than half a year. Radarr can be told to look
       from the first day in cinemas, and then only finds nothing */
    function soon(t) {
        if (t.seek && t.seek.state === 'soon') return true;
        var o = t.type === 'movie' && !t.had && t.out;
        return !!o && o.cinema > Date.now() - 180 * DAY && !(o.home && o.home < Date.now());
    }
    /* A film's first day in cinemas, and the first one at home, in whichever country. Seerr knows both */
    function dates(t) {
        var S = seerr();
        if (t.type !== 'movie' || t.had || t.dated > Date.now() - DAY / 2 || !S) return;
        t.dated = Date.now();
        S.details('movie', t.id, S.ours && t.two).then(function (d) {
            if (!d || !d.id) return;
            var home = [].concat.apply([], ((d.releases && d.releases.results) || []).map(function (r) { return r.release_dates || []; }))
                .filter(function (r) { return r.type >= 4; }).map(function (r) { return Date.parse(r.release_date); }).filter(Boolean);
            t.out = { cinema: Date.parse(d.releaseDate) || 0, home: home.length ? Math.min.apply(null, home) : 0 };
            keep();
            paint();
        }).catch(function () { /* it says "Not found yet" then */ });
    }
    function words(t) {
        if (t.state === 'ready') return 'Ready to watch';
        if (t.state === 'waiting') return 'Waiting for approval';
        if (t.state === 'landing') return 'Almost there';
        if (t.state === 'stuck') return 'Held up';
        if (t.state === 'queued') return 'In the queue';
        if (t.state === 'paused') return 'Paused';
        if (none(t) && soon(t) && stage(t) === 'none') return 'Coming soon';
        if (none(t)) return t.seek ? { none: 'Not found yet', more: 'More to come' }[t.seek.state] || 'Requested' : t.had ? 'More to come' : 'Not found yet';
        if (seeking(t)) return 'Searching';
        if (t.state !== 'loading' || !t.queue) return 'Requested';
        return !rest(t) ? 'Downloading' : /^under/.test(rest(t)) ? 'Under a minute' : 'Ready in ' + rest(t);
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
        if (last && part < last.part - 5) delete t.held;
        t.queue = { part: part, eta: eta, at: same ? last.at : Date.now(), done: done, all: Object.keys(seen).length };
        t.state = ['loading', 'landing', 'queued', 'paused', 'stuck'].filter(function (s) { return states[s]; })[0];
        if (t.state !== 'loading') delete t.began; else t.began = t.began || Date.now();
        delete t.gone;
    }
    /* The add-on in quick-updates has Sonarr and Radarr look every few seconds while this asks, instead of every minute,
       and says when a file has arrived. Without it Jellyfin Enhanced is asked, which knows what was up to a minute and a half ago */
    function ask() {
        var a = window.ApiClient;
        function slow() { var JE = window.JellyfinEnhanced; return JE && JE.core && JE.core.api ? JE.core.api.plugin('/arr/queue') : Promise.reject(); }
        if (quick === false) return slow();
        return a.ajax({ type: 'GET', dataType: 'json', url: a.getUrl('QuickUpdates/News', { titles: all().filter(function (t) { return t.state !== 'ready'; }).slice(0, 100).map(function (t) { return t.type + ':' + t.id; }).filter(function (k, i, l) { return l.indexOf(k) === i; }).join(',') }) }).then(function (r) {
            /* A new file: what was asked for a moment ago can be there without ever having been seen in the queue */
            if (quick && r.Library !== files) news = true;
            quick = true;
            files = r.Library;
            return { errors: r.On ? [] : [1], searches: r.Searches, items: r.Downloads.map(function (d) {
                return { source: d.Source, tmdbId: d.TmdbId, seasonNumber: d.SeasonNumber, episodeNumber: d.EpisodeNumber, status: d.Status, progress: d.Progress, totalSize: d.TotalSize, timeRemaining: d.TimeRemaining, two: d.Second };
            }) };
        }, function (e) {
            if (quick || !e || e.status !== 404) throw e;
            quick = false;
            return slow();
        });
    }
    /* Seconds until the queue is asked again: often at first and near the end, less often in between */
    function pace() {
        if (!quick) return Math.max(5, Math.min(60, ((window.JellyfinEnhanced || {}).pluginConfig || {}).DownloadsPollIntervalSeconds || 30));
        return Math.min.apply(null, all().filter(function (t) { return t.state !== 'ready' && !t.opened; }).map(function (t) {
            var min = (Date.now() - (t.state === 'loading' && t.began || t.at || 0)) / 60e3;
            if (t.state === 'landing') return min < 60 ? 2 : 10;
            if (t.state === 'loading') return t.queue && t.queue.eta && t.queue.eta - since(t.queue) < 90 ? 3 : Math.min(8, 3 + Math.max(0, min - 1) / 2);
            if (t.quiet) return 30;
            return t.state === 'requested' && min < 5 ? 2 : 10;
        }).concat(30));
    }
    function poll() {
        polling = true;
        polled = Date.now();
        var mine = owner;
        ask().then(function (r) {
            polling = false;
            if (mine !== owner) return;
            misses = 0;
            /* One service did not answer: what is missing says nothing then */
            var partly = !!((r && r.errors) || []).length, by = {};
            /* (The add-on's first answer is from before it has looked) */
            dull = partly ? dull + 1 : 0;
            heard = !partly || (quick && heard && dull < 5);
            ((r && r.items) || []).forEach(function (x) {
                var k = keyOf(x.source === 'Sonarr' ? 'tv' : 'movie', x.tmdbId, second && x.two);
                (by[k] = by[k] || []).push(x);
            });
            /* In several Radarrs at once: the one that is furthest counts */
            var looks = {}, order = ['unknown', 'landed', 'more', 'none', 'soon', 'searching'];
            ((r && r.searches) || []).forEach(function (x) {
                var k = keyOf(x.Source === 'Sonarr' ? 'tv' : 'movie', x.TmdbId, second && x.Second);
                if (!looks[k] || order.indexOf(x.State) > order.indexOf(looks[k].state)) looks[k] = { state: x.State, date: x.Date };
            });
            all().forEach(function (t) {
                var rows = by[key(t)], look = looks[key(t)];
                /* (Seerr hands it over in the first minute. The services' answer from before the request does not count) */
                if (look && !(look.state !== 'searching' && Date.now() - Math.max(t.at || 0, t.look || 0) < (look.state === 'unknown' ? 60e3 : 4e3))) t.seek = look;
                /* Found and loaded while nobody looked: Jellyfin has it in a moment */
                if (look && look.state === 'landed' && t.state === 'requested' && !t.landed) { t.state = 'landing'; t.landed = true; t.gone = Date.now(); return; }
                else if (r && !r.searches) delete t.seek;
                if (t.state === 'ready' && !rows) return;
                if (rows) { if (t.state === 'ready') { t.seen = {}; delete t.held; } digest(t, rows); return; }
                if (partly || t.state === 'waiting' || t.state === 'requested') return;
                /* It has left the queue: being put into the library, most likely. If it does not get there, it was taken out */
                t.gone = t.gone || Date.now();
                if (Date.now() - t.gone > 15 * 60e3) { t.state = 'requested'; t.look = Date.now(); t.seen = {}; delete t.gone; } else t.state = 'landing';
                t.queue = null;
                /* If it comes back, it is another copy, from the start */
                delete t.held;
            });
            keep();
            draw();
            look();
        }, function () { polling = false; misses++; heard = false; });
    }

    /* ---------- is it in the library? Jellyfin knows first ---------- */
    /* With two languages each has its own libraries, and the same film can be in both: each is asked by itself */
    function shelves(a, t) {
        if (!second) return Promise.resolve([undefined]);
        return a.getUserViews({}, user()).then(function (r) {
            return r.Items.filter(function (v) { return v.CollectionType === (t.type === 'tv' ? 'tvshows' : 'movies') && isTheirs(v.Id) === !!t.two; }).map(function (v) { return v.Id; });
        });
    }
    function find(a, t, newest) {
        var type = t.type === 'tv' ? 'Series' : 'Movie';
        function its(r) { return ((r && r.Items) || []).filter(function (i) { return i.Type === type && i.ProviderIds && String(i.ProviderIds.Tmdb) === String(t.id); })[0]; }
        /* Among the newest first: Jellyfin may know it under another name */
        function search(parent) { return t.name ? a.getItems(user(), { ParentId: parent, Recursive: true, IncludeItemTypes: type, SearchTerm: t.name, Fields: 'ProviderIds', Limit: 30, EnableTotalRecordCount: false }).then(its) : null; }
        function latest(parent) { return a.getItems(user(), { ParentId: parent, Recursive: true, IncludeItemTypes: type, SortBy: 'DateCreated', SortOrder: 'Descending', Fields: 'ProviderIds', Limit: 20, EnableTotalRecordCount: false }).then(its); }
        return (second ? shelves(a, t).then(function (ids) {
            return ids.reduce(function (last, id) {
                return last.then(function (item) { return item || latest(id); }).then(function (item) { return item || search(id); });
            }, Promise.resolve(null));
        }) : Promise.resolve(its(newest) || search())).then(function (item) {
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
        var due = close.concat(news || now - looked > 60e3 ? all().filter(function (t) { return t.state === 'requested' && !t.quiet; }) : []);
        /* Of a new show some episodes can be there while others still load: Jellyfin has a poster of its own then */
        if (news || now - looked > 20e3) due = due.concat(all().filter(function (t) { return t.type === 'tv' && !t.lib && t.queue && (t.queue.done || !t.sought); }));
        if (looking || !due.length || now - looked < (news ? 1e3 : quick && close.some(function (t) { return Date.now() - t.gone < 120e3 || !t.gone; }) ? 2500 : 8e3)) return;
        looking = true;
        news = false;
        looked = now;
        (second ? Promise.resolve(null) : a.getItems(user(), { Recursive: true, IncludeItemTypes: 'Movie,Series', SortBy: 'DateCreated', SortOrder: 'Descending', Fields: 'ProviderIds', Limit: 60, EnableTotalRecordCount: false })).then(null, function () { return null; }).then(function (newest) { return Promise.all(due.slice(0, 8).map(function (t) {
            t.sought = true;
            return find(a, t, newest).then(function (item) { return item && { t: t, id: item.Id, pic: !!(item.ImageTags && item.ImageTags.Primary) }; }, function () { return null; });
        })); }).then(function (found) {
            looking = false;
            if (mine !== owner) return;
            found = found.filter(Boolean).filter(function (f) { return f.t.state !== 'loading'; });
            var some = all().filter(function (t) { var l = t.landed; delete t.landed; return l; });
            if (!found.length && !some.length) return;
            found.forEach(function (f) {
                arrive(f.t, f.id, true);
                f.t.pic = f.pic;
                if (window.jfArrived) window.jfArrived.here(key(f.t), f.id, f.t.opened, f.t.name);
            });
            keep();
            draw();
            refresh(some.concat(found.map(function (f) { return f.t; })));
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
    /* The home page's row and the library's list get it. In the row only the new poster is put in, with its picture loaded:
       filling the row anew would make all the others flash */
    function refresh(list) {
        again();
        if (home()) spots().forEach(function (spot) {
            list.forEach(function (t) {
                var id = t.jf || t.lib, there = twinOf(spot, id), ours = own[spot.shape + key(t)];
                if (spot.types.indexOf(t.type) < 0 || !!t.two !== spot.two || !id || !ours || !spot.box.getItemsHtml || (t.fresh && !t.pic) || (there && face(there))) return;
                window.ApiClient.getItem(user(), id).then(function (item) {
                    var box = el('div');
                    box.innerHTML = spot.box.getItemsHtml([item]);
                    var c = box.querySelector('.card'), pic = c && c.querySelector('.cardImageContainer'), src = pic && pic.getAttribute('data-src');
                    if (!src) return;
                    var img = new Image();
                    img.onload = img.onerror = function () {
                        pic.style.backgroundImage = 'url("' + src + '")';
                        pic.removeAttribute('data-src');
                        pic.classList.remove('lazy', 'lazy-hidden');
                        there = twinOf(spot, id);
                        if (!ours.isConnected || (there && face(there))) return;
                        if (there) there.remove();
                        c.classList.add('jf-way-twin');
                        ours.after(c);
                        draw();
                    };
                    img.src = src;
                }, function () { /* it comes when the row is filled the next time */ });
            });
        });
    }
    function twinOf(spot, id) { return id && spot.box.querySelector('.card[data-id="' + id + '"]'); }
    function face(card) { var i = card.querySelector('.cardImageContainer'); return i && (i.getAttribute('data-src') || i.style.backgroundImage); }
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

    function sameFile(a, b) { return !!a && a.split('/').pop() === b.split('/').pop(); }

    /* ---------- which titles: Seerr's list, once per visit ---------- */
    /* arrived.js says it once when something has come, also long after it was asked for */
    function tidings(k, q, t, s, at) {
        var A = window.jfArrived;
        if (!A) return;
        if (q.requestStatus === 3 || /blocklisted|deleted/.test(s)) A.gone(k);
        else if (s === 'available') A.here(k, q.jellyfinMediaId, t && t.opened, q.title);
        else A.wait(k, at, !!t);
    }
    function list(S) {
        listing = true;
        listed = Date.now();
        var mine = owner;
        /* The other language's list is as good as this one, but nothing waits for it */
        Promise.all([S.requests(1).then(null, function () { return null; }), other().then(function (o) {
            return o && o.Account ? S.requests(1, true).then(null, function () { return null; }) : { requests: [] };
        })]).then(function (both) {
            listing = false;
            if (mine !== owner) return;
            var there = {};
            both.forEach(function (r, two) { ((r && r.requests) || []).forEach(function (q) { q.two = !!two; }); });
            [].concat((both[0] && both[0].requests) || [], (both[1] && both[1].requests) || []).forEach(function (q) {
                var k = keyOf(q.type, q.tmdbId, q.two), t = titles[k], s = String(q.mediaStatus || '').toLowerCase(), at = Date.parse(q.createdAt) || 0, young = Date.now() - at < NEW;
                /* (A show asked for twice: the newest comes first) */
                if (!/^(movie|tv)$/.test(q.type) || !q.tmdbId || q.is4k || there[k]) return;
                there[k] = true;
                tidings(k, q, t, s, at);
                if (q.requestStatus === 3 || /blocklisted|deleted/.test(s) || (early(q) && !(t && t.queue))) { if (!t || !t.queue) delete titles[k]; return; }
                if (s === 'available') {
                    if (!q.jellyfinMediaId || (t && t.opened) || (!t && !young) || (t && t.quiet)) { if (!t || !t.opened) delete titles[k]; return; }
                } else if (t && t.opened) { delete titles[k]; t = null; }
                if (!t) t = titles[k] = { type: q.type, id: q.tmdbId, two: q.two, state: 'requested', had: s === 'partially available', born: Date.now() - at < 6e4 ? Date.now() : 0 };
                t.at = Math.max(at, t.at || 0);
                if (q.jellyfinMediaId) t.lib = q.jellyfinMediaId;
                if (q.title && q.title !== 'Unknown') t.name = q.title;
                if (/^https:\/\/image\.tmdb\.org\/[\w./-]+$/.test(q.posterUrl || '')) t.poster = sameFile(t.poster, q.posterUrl) ? t.poster : q.posterUrl;
                if (s === 'available') arrive(t, q.jellyfinMediaId);
                else {
                    if (q.requestStatus === 1) t.state = 'waiting'; else if (t.state === 'waiting') { t.state = 'requested'; t.look = Date.now(); }
                    /* Asked for long ago and still not found: only shows once it is in the queue */
                    t.quiet = !young;
                }
            });
            /* (Not when its Seerr did not answer) */
            all().forEach(function (t) { if (both[t.two ? 1 : 0] && !there[key(t)] && Date.now() - (t.at || 0) > 2 * 60e3) delete titles[key(t)]; });
            keep();
            draw();
            if (Object.keys(titles).length && !polling) poll();
        }, function () { listing = false; });
    }

    /* ---------- a poster that fills up. Only moved and faded, so it costs next to nothing ---------- */
    function picture(src, t) {
        var img = el('img');
        img.alt = '';
        /* (The add-on forgets its pictures when the server starts again) */
        img.onerror = function () {
            if (t.face && img.src === t.face) delete t.face;
            if (t.poster && img.getAttribute('src') !== t.poster) img.src = t.poster; else img.remove();
        };
        img.src = src;
        return img;
    }
    /* src: the picture that it lies on, if there is one */
    function art(t, src) {
        src = src || posterSrc(t);
        var box = el('span', 'jf-way-art');
        box.setAttribute('aria-hidden', 'true');
        box.appendChild(el('span', 'material-icons ' + (t.type === 'tv' ? 'tv' : 'movie'))).setAttribute('aria-hidden', 'true');
        var level = null, hold = null;
        if (src) {
            box.appendChild(picture(src, t)).className = 'jf-way-dim';
            level = box.appendChild(el('span', 'jf-way-level'));
            level.appendChild(el('span', 'jf-way-back'));
            hold = level.appendChild(el('span', 'jf-way-wave')).appendChild(el('span', 'jf-way-hold')).appendChild(el('span', 'jf-way-still'));
            hold.appendChild(picture(src, t));
        }
        if (src) box.appendChild(el('span', 'jf-way-lens')).appendChild(el('span')).appendChild(picture(src, t));
        box.appendChild(el('span', 'jf-way-light'));
        if (t.two) box.appendChild(el('span', 'jf-way-mark', second ? second.Mark : ''));
        var number = box.appendChild(el('span', 'jf-way-number')), digits = number.appendChild(el('b'));
        number.appendChild(el('small', '', '%'));
        var play = box.appendChild(el('span', 'jf-way-play'));
        play.appendChild(el('span', 'material-icons play_arrow')).setAttribute('aria-hidden', 'true');
        /* Each at its own pace, or all lights would wander as one */
        box.style.setProperty('--way-off', -(t.id * 7 % 80) / 10 + 's');
        return { box: box, level: level, hold: hold, digits: digits, at: -1 };
    }
    function young(t) { return Date.now() - (t.born || 0) < 6e3; }
    function pour(v, t) {
        var p = progress(t), first = v.at < 0;
        if (v.state !== stage(t)) {
            v.state = v.box.dataset.state = stage(t);
            if (t.fresh && t.state === 'ready') v.box.classList.add('jf-fresh');
        }
        if (Math.abs(p - v.at) < .02) return;
        var far = first || Math.abs(p - v.at) > 3;
        v.at = p;
        if (v.level) {
            v.box.classList.toggle('jf-far', far);
            /* What is known from before stands there at once; only something new fills up from nothing */
            var still = first && !young(t);
            v.level.style.transition = v.hold.style.transition = still ? 'none' : '';
            if (first && !still) v.level.getBoundingClientRect();
            v.level.style.transform = 'translateY(' + (100 - p) + '%)';
            v.hold.style.transform = 'translateY(' + (p - 100) + '%)';
            if (still) { v.level.getBoundingClientRect(); v.level.style.transition = v.hold.style.transition = ''; }
        }
        v.digits.textContent = Math.floor(p);
    }
    /* For request.js: puts a filling poster into a box and keeps it going until the box is gone */
    function attach(box, type, id, change, two) {
        read();
        var t = titles[keyOf(type, id, two)];
        if (!t || views.some(function (v) { return v.into === box; })) return;
        var v = art(t, box.jfFace);
        v.into = box;
        v.key = key(t);
        v.change = change;
        box.appendChild(v.box);
        views.push(v);
        paint();
    }

    /* ---------- among the other posters ---------- */
    var opening = 0;
    function open(t) {
        var id = t.state === 'ready' ? t.jf : t.lib;
        if (id) {
            if (t.state === 'ready') { t.opened = true; keep(); }
            location.hash = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId();
            return;
        }
        /* (The window takes a moment to come. Until then nobody else may say that it isn't the other language's) */
        opening = Date.now();
        if (window.jfSeerr) window.jfSeerr.open(t.type, t.id, known(t), t.two);
    }
    /* What the page can show before Seerr has answered */
    function known(t) {
        if (!t.name) return null;
        var o = { id: t.id, posterPath: /\/t\/p\/\w+(\/[\w.-]+)$/.test(t.poster || '') ? RegExp.$1 : null, mediaInfo: { status: t.state === 'waiting' ? 2 : t.had ? 4 : 3 } };
        o[t.type === 'tv' ? 'name' : 'title'] = t.name;
        return o;
    }
    /* Built like Jellyfin's cards, so that it is as large as those beside it */
    function card(t, shape) {
        var b = el(isTv() ? 'button' : 'div', 'card ' + shape + 'Card jf-way' + (young(t) ? ' jf-way-new' : '')), v = art(t), box = b.appendChild(el('div', 'cardBox cardBox-bottompadded'));
        if (isTv()) b.type = 'button'; else { b.tabIndex = 0; b.setAttribute('role', 'button'); }
        var scale = box.appendChild(el('div', 'cardScalable'));
        scale.appendChild(el('div', 'cardPadder cardPadder-' + shape));
        scale.appendChild(v.box);
        /* (Jellyfin's titles are links, a pixel higher than plain words) */
        box.appendChild(el('div', 'cardText cardTextCentered cardText-first')).appendChild(el('bdi')).appendChild(el('span', 'textActionButton', t.name || (t.type === 'tv' ? 'Your show' : 'Your film')));
        v.note = box.appendChild(el('div', 'cardText cardTextCentered cardText-secondary jf-way-note'));
        v.key = b.dataset.key = key(t);
        v.into = b;
        v.poster = posterSrc(t);
        function press(e) {
            /* Not for the row behind, which would look for a title of Jellyfin's */
            e.stopPropagation();
            e.preventDefault();
            if (titles[v.key]) open(titles[v.key]);
        }
        b.addEventListener('click', press);
        if (!isTv()) b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') press(e); });
        b.addEventListener('animationend', function (e) { if (e.target === b) b.classList.remove('jf-way-new'); });
        views.push(v);
        return b;
    }
    /* Where posters of a kind stand: the first row of new films or shows on the home page, the list of a library */
    /* The library that a row's heading names ("Recently Added in Filme"), the longest name first */
    function byName(c) {
        var s = second && c.closest('.verticalSection'), h = s && s.querySelector('.sectionTitle'), text = h ? h.textContent.trim() : '';
        var one = text && (second.Names || []).filter(function (n) { return n[0] && text.indexOf(n[0]) >= 0; }).sort(function (a, b) { return b[0].length - a[0].length; })[0];
        return one ? one[1] : null;
    }
    function spots() {
        var page = home(), shelf = page ? null : library(), list = [];
        if (!settled) { other(); return list; }
        if (page) [['movie', 'Movie', 'movies'], ['tv', 'Series', 'tvshows']].forEach(function (k) {
            var rows = [].filter.call(page.querySelectorAll('.itemsContainer'), function (c) { return c.querySelector('.overflowPortraitCard[data-type="' + k[1] + '"]'); });
            function link(c) { var s = c.closest('.verticalSection'); return s && s.querySelector('a[href*="collectionType=' + k[2] + '"]'); }
            function parent(c) { var a = link(c), m = a && /[?&](?:topParentId|parentId)=([0-9a-f-]+)/i.exec(a.getAttribute('href')); return m ? m[1] : byName(c); }
            var named = rows.filter(second ? parent : link);
            /* Each language in its own library's row */
            (second ? [false, true] : [false]).forEach(function (two) {
                var box = named.filter(function (c) { return isTheirs(parent(c)) === two; })[0] || (two || second || named.length ? null : rows[0]), one = list.filter(function (s) { return s.box === box && s.two === two; })[0];
                /* (One row can hold both kinds) */
                if (one) one.types.push(k[0]); else if (box) list.push({ box: box, two: two, types: [k[0]], shape: 'overflowPortrait' });
            });
        });
        if (shelf) {
            var box = shelf.querySelector('.pageTabContent.is-active .itemsContainer') || shelf.querySelector('.itemsContainer'), back = shelf.querySelector('.pageTabContent.is-active .btnPreviousPage');
            var info = box && box.querySelector('.portraitCard:not(.jf-way)') && !(back && !back.disabled) && shelfInfo();
            /* Sorted by name it stands where Jellyfin's poster will be; sorted otherwise it comes first */
            if (info && (info.names || info.first !== false)) list.push({ box: box, two: isTheirs((/[?&](?:topParentId|parentId)=([0-9a-f-]+)/i.exec(location.hash) || [])[1]), types: [shelf.id === 'moviesPage' ? 'movie' : 'tv'], shape: 'portrait', names: info.names, first: info.first, last: info.last });
        }
        return list;
    }
    /* Rows are filled anew now and then, and ours go with the rest: back in before anybody sees it. The other posters get
       their pictures back at once, and a remote its place */
    var guarded = [], focus = [];
    var guard = new MutationObserver(function (records) {
        var gone = {}, lost = null;
        records.forEach(function (r) {
            [].forEach.call(r.removedNodes, function (n) {
                var i = n.dataset && n.dataset.id && n.querySelector('.cardImageContainer'), m = i && /url\("?(.*?)"?\)/.exec(i.style.backgroundImage);
                if (m) gone[n.dataset.id] = m[1];
                if (n.dataset && n.dataset.key) focus.forEach(function (f) { if (f.on === n && (!f.end || Date.now() - f.end < 100)) lost = n.dataset.key; });
            });
        });
        records.forEach(function (r) {
            [].forEach.call(r.addedNodes, function (n) {
                var i = n.isConnected && n.dataset && gone[n.dataset.id] && n.querySelector('.cardImageContainer[data-src]');
                if (!i || new URL(i.getAttribute('data-src'), location.href).href !== new URL(gone[n.dataset.id], location.href).href) return;
                i.style.backgroundImage = 'url("' + gone[n.dataset.id] + '")';
                i.removeAttribute('data-src');
            });
        });
        draw();
        if (!lost) return;
        var back = document.querySelector('.page:not(.hide) .jf-way[data-key="' + lost + '"]');
        if (back) back.focus({ preventScroll: true });
    });
    document.addEventListener('focusin', function (e) {
        focus.forEach(function (f) { f.end = f.end || Date.now(); });
        focus = focus.slice(-1).concat({ on: e.target.closest('.card'), end: 0 });
    });
    /* The titles that stand here, the newest first. A home row has room for a few: those that are coming in go first */
    function guests(spot) {
        var list = all().filter(function (t) { return spot.types.indexOf(t.type) >= 0 && !!t.two === spot.two && shown(t) && !t.opened; }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
        if (spot.names) return list.sort(function (a, b) { return spot.names * sorting(a.name || '').localeCompare(sorting(b.name || ''), undefined, { numeric: true }); });
        if (spot.shape === 'portrait') return list;
        var open = list.filter(function (t) { return t.state !== 'ready'; });
        var stay = open.filter(function (t) { return t.queue || t.state === 'landing'; }).concat(open.filter(function (t) { return !t.queue && t.state !== 'landing'; })).slice(0, 5);
        return list.filter(function (t) { return t.state === 'ready' || stay.indexOf(t) >= 0; });
    }
    function put(box, c, next, coming) {
        if (coming) glide(box, function () { box.insertBefore(c, next); }); else box.insertBefore(c, next);
    }
    /* When a new one comes in, the others glide aside. Those that go on to another line fade in there */
    function glide(box, change) {
        var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, was = [];
        if (!still) [].forEach.call(box.children, function (c) {
            var r = c.getBoundingClientRect();
            if (r.width && r.bottom > -300 && r.top < innerHeight + 300 && r.right > -300 && r.left < innerWidth + 300) was.push([c, r]);
        });
        change();
        was.map(function (w) { var r = w[0].getBoundingClientRect(); return [w[0], w[1].left - r.left, w[1].top - r.top]; }).forEach(function (m) {
            if (!m[0].animate || !m[0].isConnected || (Math.abs(m[1]) < 1 && Math.abs(m[2]) < 1)) return;
            m[0].animate(Math.abs(m[2]) < 1 ? [{ transform: 'translateX(' + m[1] + 'px)' }, { transform: 'none' }] : [{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }],
                { duration: 520, easing: 'cubic-bezier(.2, .8, .2, 1)' });
        });
    }
    function place() {
        var list = spots(), covered = document.documentElement.classList.contains('jf-request-on'), coming = {};
        /* What was just requested comes in once the panel is closed, so that it is seen */
        if (list.length) all().forEach(function (t) {
            if (!t.born || t.met) return;
            if (covered) coming[key(t)] = 'wait';
            else { t.met = true; t.born = Date.now(); coming[key(t)] = 'now'; }
        });
        var used = {}, now = Date.now();
        if (list.length !== guarded.length || list.some(function (s, i) { return s.box !== guarded[i]; })) {
            guard.disconnect();
            guarded = list.map(function (s) { guard.observe(s.box, { childList: true }); return s.box; });
        }
        list.forEach(function (spot) {
            var at = 0, chips = {}, twins = [], line = [];
            guests(spot).forEach(function (t) {
                var id = t.jf || t.lib, twin = twinOf(spot, id), k = spot.shape + key(t), age = now - (t.since || 0);
                if (t.state === 'ready') {
                    /* What has landed before stays where it is, between those that are still coming */
                    if (!t.fresh && twin && age < 36e5 && spot.box.children[at] === twin) at++;
                    /* Just arrived: ours shows it, then hands over to Jellyfin's once that has its picture */
                    if (!t.fresh || age > 9e4 && !twin) return;
                    if (twin && age > 5e3 && (t.pic || age > 9e4)) { melt(t, twin, k); at = Math.max(at, [].indexOf.call(spot.box.children, twin) + 1); return; }
                } else if (twin) {
                    if (own[k]) melt(t, twin, k);
                    chips[id] = t;
                    return;
                }
                if (coming[key(t)] === 'wait') return;
                var next = spot.names ? follower(spot, t) : undefined;
                if (next === false) return;
                if (twin) twins.push(twin);
                var c = own[k], v = c && views.filter(function (x) { return x.into === c; })[0];
                /* Its picture came later */
                if (!v || v.poster !== posterSrc(t)) { if (c) c.remove(); c = own[k] = card(t, spot.shape); }
                used[k] = true;
                if (next !== undefined) { line.push({ card: c, next: next }); return; }
                if (c.parentNode !== spot.box) put(spot.box, c, spot.box.children[at] || null, coming[c.dataset.key]);
                at = Math.max(at, [].indexOf.call(spot.box.children, c) + 1);
            });
            /* From the end, so that those before the same poster are in order too */
            for (var i = line.length - 1; i >= 0; i--) {
                var c = line[i].card, next = line[i + 1] && line[i + 1].next === line[i].next ? line[i + 1].card : line[i].next, after = c.nextElementSibling;
                while (after && twins.indexOf(after) >= 0) after = after.nextElementSibling;
                if (c.parentNode !== spot.box || after !== next) put(spot.box, c, next, coming[c.dataset.key]);
            }
            [].forEach.call(spot.box.querySelectorAll('.jf-way-twin'), function (c) { if (twins.indexOf(c) < 0) c.classList.remove('jf-way-twin'); });
            twins.forEach(function (c) { c.classList.add('jf-way-twin'); });
            /* A show that is there already, with more of it coming: a mark on its own poster */
            [].forEach.call(spot.box.querySelectorAll('.jf-way-chip'), function (c) { if (!chips[c.dataset.id] || c.closest('.card').dataset.id !== c.dataset.id) c.remove(); });
            Object.keys(chips).forEach(function (id) {
                var t = chips[id], host = spot.box.querySelector('.card[data-id="' + id + '"] .cardScalable'), chip = host && host.querySelector('.jf-way-chip');
                var text = t.state === 'loading' ? Math.floor(progress(t)) + '%' + (rest(t) ? ' · ' + rest(t) : '') : words(t);
                if (!host) return;
                if (!chip) {
                    chip = host.appendChild(el('span', 'jf-way-chip'));
                    chip.dataset.id = id;
                    chip.appendChild(el('span', 'material-icons')).setAttribute('aria-hidden', 'true');
                    chip.appendChild(el('span'));
                }
                chip.firstChild.className = 'material-icons ' + (stage(t) === 'searching' ? 'search' : t.state === 'loading' ? 'arrow_downward' : 'schedule');
                if (chip.lastChild.textContent !== text) chip.lastChild.textContent = text;
            });
        });
        Object.keys(own).forEach(function (k) { if (!used[k]) { own[k].remove(); delete own[k]; } });
        guard.takeRecords();
        recheck();
    }
    /* Ours moves onto Jellyfin's poster, which loads underneath, and fades away from it */
    function melt(t, twin, k) {
        var c = own[k], v = c && views.filter(function (x) { return x.into === c; })[0], host = twin.querySelector('.cardScalable');
        t.fresh = false;
        twin.classList.remove('jf-way-twin');
        delete own[k];
        if (!c) return;
        var held = c === document.activeElement;
        views = views.filter(function (x) { return x !== v; });
        if (v && host) {
            v.box.classList.remove('jf-fresh');
            v.box.classList.add('jf-way-over');
            host.appendChild(v.box);
            setTimeout(function () { v.box.classList.add('jf-way-gone'); setTimeout(function () { v.box.remove(); }, 1000); }, 2000);
        }
        c.remove();
        if (held) (twin.matches('button, [tabindex]') ? twin : twin.querySelector('a, button') || twin).focus({ preventScroll: true });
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
                refresh([t]);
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
        var b = el('button', 'jf-way-pill'), v = { key: key(t), into: b, pill: b };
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
            /* A remote starts on the button for closing, far from Play */
            var on = document.activeElement, win = b.closest('.je-more-info-modal, .jf-page');
            if (t.state === 'ready' && win && isTv() && (on === document.body || win.contains(on))) b.focus({ preventScroll: true });
        }
        if (v.at !== p) { v.at = p; v.bar.style.transform = 'translateX(' + (p - 100) + '%)'; }
        var head = t.state === 'loading' ? 'Downloading ' + Math.floor(v.at) + '%' : HEADS[t.state] || '';
        var note = t.state === 'loading' ? [rest(t) && rest(t) + ' left', count(t)].filter(Boolean).join(' · ') : NOTES[t.state] || '';
        if (t.state === 'ready') return;
        if (seeking(t)) { head = words(t); note = none(t) ? outlook(t) : 'Looking for a copy'; }
        if (v.head.textContent !== head) v.head.textContent = head;
        if (v.note.textContent !== note) v.note.textContent = note;
    }
    /* To its page, and Play there is pressed: like this Back leads to the page, and a show starts where Jellyfin would */
    function play(t) {
        if (window.jfTitleWindow && window.jfTitleWindow.pass(t.jf, true)) { t.opened = true; keep(); return; }
        var until = Date.now() + 8000, at = '#/details?id=' + t.jf;
        t.opened = true;
        keep();
        if (window.jfSeerr) window.jfSeerr.drop();
        location.hash = at + '&serverId=' + window.ApiClient.serverId();
        var wait = setInterval(function () {
            var b = document.querySelector('.itemDetailPage:not(.hide) .mainDetailButtons .btnPlay:not(.hide)');
            /* (moves.js lets the address change a moment later) */
            if (Date.now() > until || (location.hash.indexOf(at) !== 0 && Date.now() > until - 6000)) { clearInterval(wait); return; }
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
        var t = titles[keyOf(box.dataset.mediaType, box.dataset.tmdbId, inOther(box))];
        /* What was there all along has the plugin's own button */
        if (!t || !shown(t) || (there && there.dataset.key !== key(t))) { if (there) there.remove(); if (!t || !shown(t)) return; there = null; }
        if (!there) {
            there = pill(t, play);
            there.dataset.key = key(t);
            (info.querySelector('.je-more-info-actions') || info.lastElementChild).before(there);
        }
        /* It is there: the window becomes Jellyfin's page of it */
        if (t.state === 'ready' && t.jf && window.jfTitleWindow && window.jfTitleWindow.pass(t.jf)) { t.opened = true; keep(); }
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
            window.ApiClient.getItem(user(), m[1]).then(function (i) { 
                if (i.Type !== 'Series' || !i.ProviderIds || !i.ProviderIds.Tmdb) return;
                if (!second) { mine.key = keyOf('tv', i.ProviderIds.Tmdb); return; }
                return window.ApiClient.getAncestorItems(i.Id, user()).then(function (up) { mine.key = keyOf('tv', i.ProviderIds.Tmdb, up.some(function (f) { return isTheirs(f.Id); })); });
            }, function () { /* no button then */ });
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
            if (none(t)) dates(t);
            dressUp(t);
            if (v.pill) { pourPill(v, t); return; }
            pour(v, t);
            var text = words(t), many = t.queue && t.queue.all > 1 && t.state === 'loading' ? ' · ' + t.queue.done + '/' + t.queue.all : '';
            if (v.note && v.note.textContent !== text + many) v.note.textContent = text + many;
            if (v.change && v.text !== text) v.change();
            v.text = text;
        });
    }

    /* ---------- something was requested ---------- */
    function add(item, type, status, two) {
        read();
        var out = item.releaseDate || item.firstAirDate, k = keyOf(type, item.id, two), t = titles[k], info = item.mediaInfo || {};
        if (window.jfArrived) window.jfArrived.wait(k, Date.now(), true);
        /* Not out yet: it stays in the list of requests, and comes here when its download begins */
        if (out && Date.parse(out) > Date.now()) return;
        if (!t || t.state === 'ready') t = titles[k] = { type: type, id: item.id, two: !!two, lib: info.jellyfinMediaId, had: info.status === 4 || info.status === 5 || !!info.jellyfinMediaId };
        t.at = t.born = Date.now();
        delete t.met;
        delete t.seek;
        delete t.landed;
        delete t.held;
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

    /* Requested in the Request window or on a title's page */
    document.addEventListener('jf-requested', function (e) {
        var d = e.detail;
        add(d.item, d.type, d.status, d.two);
    });
    /* Requested in one of the plugin's own places: Seerr's list says what it was */
    document.addEventListener('jellyseerr-media-requested', function (e) {
        var d = e.detail || {};
        if (!d.is4k && !titles[keyOf(d.mediaType, d.tmdbId)]) listed = Date.now() - AGAIN + 1500;
    });

    /* ---------- "Show" in the Request window: to the posters of what was requested there ---------- */
    /* The libraries that a title can be in */
    function homes(type, two) {
        read();
        return other().then(function () { return window.ApiClient.getUserViews({}, user()); }).then(function (r) {
            return r.Items.filter(function (v) { return v.CollectionType === (type === 'tv' ? 'tvshows' : 'movies') && isTheirs(v.Id) === !!two; });
        });
    }
    /* Its poster on this page: ours, or Jellyfin's own of a show that gets more */
    function posterOf(t) {
        var page = home() || library(), id = t && (t.jf || t.lib);
        if (!page || !t) return null;
        return page.querySelector('.jf-way[data-key="' + key(t) + '"]') || (id ? [].filter.call(page.querySelectorAll('.card[data-id="' + id + '"]'), function (c) { return spots().some(function (s) { return s.box === c.parentNode && !!t.two === s.two; }); })[0] : null) || null;
    }
    function light(list) {
        list.map(posterOf).filter(Boolean).forEach(function (c, i) {
            setTimeout(function () { c.classList.add('jf-way-lit'); setTimeout(function () { c.classList.remove('jf-way-lit'); }, 2300); }, 260 + i * 140);
        });
    }
    /* keys: the newest first */
    function reveal(keys) {
        read();
        draw();
        var list = keys.map(function (k) { return titles[k]; }).filter(Boolean), t = list[0];
        if (!t) return;
        function aim(c) {
            var r = (home() && c.closest('.verticalSection') || c).getBoundingClientRect();
            if (isTv()) { c.focus(); return; }
            window.scrollTo({ top: Math.max(0, window.scrollY + r.top - Math.max(90, (innerHeight - r.height) * .32)), behavior: 'instant' });
        }
        var c = list.map(posterOf).filter(Boolean)[0];
        if (c) {
            /* Still behind the window, which fades away from it. (Going back in the history can move the page once more) */
            aim(c);
            requestAnimationFrame(function () { if (c.isConnected) aim(c); });
            light(list);
            return;
        }
        /* A page that has just opened still moves, and on TVs puts the focus on its first thing a moment later: again until
           it has settled, or somebody does something */
        function hold() {
            var until = Date.now() + 1800, lit = false, mine = true;
            function stop() { mine = false; }
            ['pointerdown', 'keydown', 'wheel'].forEach(function (n) { window.addEventListener(n, stop, { capture: true, passive: true, once: true }); });
            (function again() {
                var c = mine && posterOf(t), r = c && c.getBoundingClientRect();
                if (c && (isTv() ? document.activeElement !== c : !lit || r.top < 60 || r.bottom > innerHeight)) aim(c);
                if (!lit && (!isTv() || Date.now() > until - 1000)) { lit = true; light(list); }
                if (mine && Date.now() < until) { setTimeout(again, 150); return; }
                ['pointerdown', 'keydown', 'wheel'].forEach(function (n) { window.removeEventListener(n, stop, true); });
            }());
        }
        /* Not on this page: to the home page, where new ones always stand, or else (without such a row) to its library */
        function go(to, next) {
            var from = location.hash, until = Date.now() + 6000;
            if (from !== to) location.hash = to;
            (function wait() {
                /* (The way there can take a moment. Somebody who goes elsewhere meanwhile is left alone) */
                if (location.hash !== to && location.hash !== from) return;
                var c = location.hash === to && posterOf(t);
                if (c) hold(); else if (Date.now() < until) setTimeout(wait, 120); else if (next) next();
            }());
        }
        function shelf() {
            homes(t.type, t.two).then(function (l) {
                if (l.length) go('#/' + (t.type === 'tv' ? 'tv' : 'movies') + '?topParentId=' + l[0].Id + '&collectionType=' + (t.type === 'tv' ? 'tvshows' : 'movies'));
            }, function () { /* it stays on this page */ });
        }
        if (home()) shelf(); else go('#/home', shelf);
    }

    window.jfOnTheWay = {
        homes: homes,
        reveal: function (keys) { read(); if (keys.some(function (k) { return titles[k]; })) reveal(keys); else location.hash = '#/home'; },
        play: function (k, id) { read(); play(titles[k] && titles[k].jf === id ? titles[k] : { jf: id }); },
        add: add,
        attach: attach,
        draw: function () { if (user()) draw(); },
        early: early,
        look: lookOf,
        /* (Somebody without it is asked about again each time the Request window opens: it may have been set up meanwhile) */
        other: function () { read(); if (settled && !second) secondAsked = null; return other(); },
        get: function (type, id, two) {
            read();
            var t = titles[keyOf(type, id, two)];
            return t && shown(t) ? { state: stage(t), percent: Math.floor(progress(t)), text: words(t), id: t.jf } : null;
        }
    };

    /* ---------- a page opens: ours stand there as soon as Jellyfin's do ---------- */
    var door = new MutationObserver(function () {
        if (!user()) return;
        read();
        if (!all().length) return;
        var now = spots();
        if (now.length && (now.length !== guarded.length || now.some(function (s, i) { return s.box !== guarded[i]; }))) { place(); paint(); }
    }), shut = 0;
    function enter() {
        clearTimeout(shut);
        door.observe(document.body, { childList: true, subtree: true });
        shut = setTimeout(function () { door.disconnect(); }, 12e3);
    }
    document.addEventListener('viewshow', enter);
    window.addEventListener('hashchange', enter);
    enter();

    /* ---------- the clock ---------- */
    setInterval(function () {
        var S = seerr();
        /* Seerr was taken away: so are the posters that it cannot answer for */
        if (!S && performance.now() > 3e4) Object.keys(own).forEach(function (k) { own[k].remove(); delete own[k]; });
        if (!S || document.hidden) return;
        read();
        /* (Which language the plugin's window is about) */
        if (!details() && !document.querySelector('.jf-request') && Date.now() - opening > 6e3) document.documentElement.classList.remove('jf-request-two');
        var here = home() || library() || details() || document.querySelector('.jf-request, .itemDetailPage:not(.hide), .page:not(.hide) .jellyseerr-card')
            /* (Elsewhere only for the news that it has come) */
            || (window.jfArrived && !document.querySelector('.videoPlayerContainer:not(.hide)') && all().some(function (t) { return t.state !== 'ready' && !t.quiet; }));
        if (!here) return;
        var now = Date.now();
        if (!listing && now - listed > AGAIN) list(S);
        if (!Object.keys(titles).length) return;
        var busy = all().some(function (t) { return t.state !== 'ready' && !t.opened; });
        /* Jellyfin Enhanced keeps an answer for as long as its setting says: asking it more often brings nothing new */
        if (busy && !polling && now - polled > pace() * 1000 * Math.min(1 + misses, 6) - 300) poll();
        look();
        draw();
    }, 1000);
}());
