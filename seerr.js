/* =====================================================================================================================
   SEERR: everything the theme needs from it, in one place, and the page of a title that is not in the library yet.
   - The add-on in quick-updates (from 1.5.7.0) talks to Seerr itself: "QuickUpdates/First" is the usual one,
     "QuickUpdates/Second" the one for another language. Who may ask for what is checked there.
   - Without that add-on, or when it does not answer, everything goes through the Jellyfin Enhanced plugin as before. To try
     that way on purpose: localStorage.jfSeerrOld = '1'
   - The page, the choice of seasons and the trailer are built here. Looks are in theme.css ("A TITLE'S WINDOW" and "SEERR").
   Loaded by glass/glass.js, used by request.js, on-the-way.js and title-window.js.
   When something was requested: the event jf-requested with {type, id, two, item, status} (2 waiting for a yes, 3 on its way).
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfSeerr) return;

    var root = document.documentElement, IMAGES = 'https://image.tmdb.org/t/p/';
    var mine = null, asked = '', answered = false, since = 0, kept = {};

    /* ---------- helpers ---------- */
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        if (tag === 'button') e.type = 'button';
        return e;
    }
    function icon(name) {
        var i = el('span', 'material-icons ' + name);
        i.setAttribute('aria-hidden', 'true');
        return i;
    }
    function isTv() { return root.classList.contains('layout-tv'); }
    function user() { var a = window.ApiClient; return (a && a.getCurrentUserId && a.getCurrentUserId()) || ''; }
    function nameOf(item) { return item.title || item.name || ''; }
    function picture(path, size) { return /^\/[\w.-]+$/.test(path || '') ? IMAGES + size + path : ''; }
    function addOn(two, path, more) {
        var a = window.ApiClient, o = { type: 'GET', dataType: 'json', url: a.getUrl('QuickUpdates/' + (two ? 'Second' : 'First') + path) };
        for (var k in more) o[k] = more[k];
        return a.ajax(o);
    }
    function enhanced() {
        var JE = window.JellyfinEnhanced;
        return JE && JE.pluginConfig && JE.pluginConfig.JellyseerrEnabled && JE.jellyseerrAPI && JE.core && JE.core.api ? JE : null;
    }
    /* Its windows load when they are first needed */
    function windows(JE) { return JE.loader && JE.loader.ensure ? JE.loader.ensure(['seerr']) : Promise.resolve(); }
    function say(text) {
        var old = document.querySelector('.jf-say'), t = el('div', 'jf-say', text);
        if (old) old.remove();
        t.setAttribute('role', 'status');
        document.body.appendChild(t);
        t.getBoundingClientRect();
        t.classList.add('jf-on');
        setTimeout(function () { t.classList.remove('jf-on'); setTimeout(function () { t.remove(); }, 300); }, 5000);
    }

    /* ---------- which way ---------- */
    function old() { try { return !!localStorage.getItem('jfSeerrOld'); } catch (e) { return false; } }
    /* The last answer is good enough for the start: the button should not come in late */
    function check() {
        var me = user();
        if (!me) { mine = null; asked = ''; return; }
        if (asked === me) return;
        asked = me;
        answered = false;
        since = Date.now();
        kept = {};
        mine = null;
        try { mine = JSON.parse(localStorage.getItem('jfSeerr.' + me)); } catch (e) { /* none */ }
        ask();
    }
    function ask() {
        var me = asked;
        return addOn(false, '').then(function (r) {
            if (me !== asked) return null;
            answered = true;
            mine = r && r.On ? r : null;
            store(me);
            return mine;
        }, function (e) {
            if (me !== asked) return null;
            answered = true;
            /* (404: an older add-on, or none. Anything else can be a hiccup) */
            if (e && e.status === 404) { mine = null; store(me); }
            return mine;
        });
    }
    function store(me) { try { if (mine) localStorage.setItem('jfSeerr.' + me, JSON.stringify(mine)); else localStorage.removeItem('jfSeerr.' + me); } catch (e) { /* only for now */ } }

    /* ---------- the same questions, either way ---------- */
    function form(o) { return { type: 'POST', contentType: 'application/json', data: JSON.stringify(o) }; }
    /* What went wrong, in one word: quota, there, rights, account, number or failed */
    function reason(e) {
        return Promise.resolve(e && e.json ? e.json() : null).then(null, function () { return null; }).then(function (r) { throw { reason: (r && r.Reason) || 'failed' }; });
    }
    function request(two, type, id, seasons) {
        return addOn(two, '/Request', form({ Type: type, Id: +id, Seasons: seasons })).then(function (r) { return r && r.Status === 1 ? 2 : 3; }, reason);
    }
    function language() { var l = navigator.language || ''; return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(l) ? '&language=' + l : ''; }
    /* (One title is asked for by several parts of the page at once) */
    function once(key, get) {
        var k = kept[key];
        if (!k || Date.now() - k.at > 60e3) {
            k = kept[key] = { at: Date.now(), answer: get() };
            k.answer.then(null, function () { delete kept[key]; });
        }
        return k.answer;
    }

    var ours = {
        ours: true,
        again: ask,
        rights: ask,
        may: function (type) { return type === 'tv' ? mine.Tv : mine.Movie; },
        search: function (q, n, two) { return addOn(two, '/Search?query=' + encodeURIComponent(q) + '&page=' + n + (two ? '' : language())); },
        popular: function (kind, n, two) { return addOn(two, '/Popular?type=' + kind + '&page=' + n); },
        requests: function (n, two) { return addOn(two, '/Requests?page=' + n); },
        details: function (type, id, two, fresh) {
            var k = type + id + !!two;
            if (fresh) delete kept[k];
            return once(k, function () { return addOn(two, '/Title/' + type + '/' + id); });
        },
        request: request,
        advanced: function () { var JE = enhanced(); return !!(JE && JE.jellyseerrAPI.shouldShowAdvanced && JE.jellyseerrAPI.shouldShowAdvanced()); },
        open: function (type, id, item, two) { return page(type, id, item, two); }
    };
    /* Through Jellyfin Enhanced. Only the second Seerr goes through the add-on then, which older ones can do too */
    function theirs(JE) {
        var api = JE.jellyseerrAPI;
        return {
            ours: false,
            again: function () { return api.checkUserStatus({ again: true }).then(function (s) { return { Account: !(s && s.active && !s.userFound) }; }); },
            rights: function () { windows(JE); return api.checkUserStatus().then(function (s) { return s && { Account: !(s.active && !s.userFound) }; }); },
            may: function (type) { return !api.mayRequest || api.mayRequest(type); },
            search: function (q, n, two, signal) { return two ? addOn(two, '/Search?query=' + encodeURIComponent(q) + '&page=' + n) : api.search(q, n, { signal: signal, throwOnError: true }); },
            popular: function (kind, n, two, signal) { return two ? addOn(two, '/Popular?type=' + kind + '&page=' + n) : JE.core.api.plugin('/jellyseerr/discover/' + { all: 'trending', movie: 'movies', tv: 'tv' }[kind] + '?page=' + n, { signal: signal }); },
            requests: function (n, two, signal) { return two ? addOn(two, '/Requests?page=' + n) : JE.core.api.plugin('/arr/requests?take=30&skip=' + (n - 1) * 30 + '&filter=all&userOnly=true', { signal: signal }); },
            details: function (type, id, two) {
                if (two && type === 'tv') return addOn(two, '/Show/' + id);
                return windows(JE).then(function () { return api[type === 'movie' ? 'fetchMovieDetails' : 'fetchTvShowDetails'](id); });
            },
            request: function (two, type, id, seasons, item) {
                if (two) return request(two, type, id, seasons);
                return api.requestMedia(id, 'movie', {}, false, item).then(function (answer) { return answer && answer.status === 1 ? 2 : 3; }, function (error) {
                    return windows(JE).then(function () {
                        var ui = JE.jellyseerrUI || {};
                        if (ui.isQuotaError && ui.isQuotaError(error)) { ui.showQuotaErrorDialog(error, 'movie'); throw { reason: 'told' }; }
                        throw { reason: 'failed' };
                    });
                });
            },
            advanced: function () { return !!api.shouldShowAdvanced(); },
            open: function (type, id, item, two) {
                root.classList.toggle('jf-request-two', !!two);
                return windows(JE).then(function () { return JE.jellyseerrMoreInfo.open(id, type, item); });
            }
        };
    }
    var other = null;
    /* Null: nobody is signed in, or there is no Seerr */
    function now() {
        check();
        if (!asked) return null;
        if (!old()) {
            if (mine) return ours;
            /* (A moment of patience: otherwise a window could open the old way just before the answer) */
            if (!answered && Date.now() - since < 4000) return null;
        }
        var JE = enhanced();
        if (!JE) return null;
        if (!other || other.JE !== JE) { other = theirs(JE); other.JE = JE; }
        return other;
    }

    function why(reason, name, second) {
        return { quota: 'You have reached your limit for now.', there: name + ' was requested already.', rights: 'Your account can’t request this' + (second ? ' in ' + second : '') + '.', account: 'Your account can’t request' + (second ? ' in ' + second : '') + ' yet.',
            number: 'Sonarr doesn’t know ' + name + ' for sure, so it can’t be requested here.' }[reason] || name + ' could not be requested. Try again in a moment.';
    }

    /* ---------- asking for something: a film at once, a show with its seasons ---------- */
    /* o: {item, type, two, second: the name of the other language, box: where the seasons show, busy(on)} */
    function wish(o) {
        var S = now(), item = o.item, type = o.type || item.mediaType, name = nameOf(item);
        if (!S) return;
        var JE = enhanced();
        /* The plugin's own windows: for its choice of server and folder, and for shows without our add-on */
        if (!o.two && JE && (S.advanced() || (!S.ours && type === 'tv'))) {
            windows(JE).then(function () {
                if (type === 'tv') JE.jellyseerrUI.showSeasonSelectionModal(item.id, 'tv', name, item); else JE.jellyseerrUI.showMovieRequestModal(item.id, name, item);
            });
            return;
        }
        function send(seasons) {
            o.busy(true);
            return S.request(o.two, type, item.id, seasons, item).then(function (status) {
                delete kept[type + item.id + !!o.two];
                o.busy(false);
                document.dispatchEvent(new CustomEvent('jf-requested', { detail: { type: type, id: item.id, two: !!o.two, item: item, status: status } }));
            }, function (e) {
                o.busy(false);
                if (e && e.reason !== 'told') say(why(e && e.reason, name, o.two && o.second));
            });
        }
        if (type === 'tv') seasons(S, o, send); else send();
    }

    /* Which seasons of a show can still be asked for: 2 waiting, 3 on its way, 4 partly there, 5 there */
    function had(d) {
        var info = d.mediaInfo || {}, have = {};
        (info.seasons || []).forEach(function (s) { if (s.status > 1 && s.status < 7) have[s.seasonNumber] = s.status; });
        (info.requests || []).forEach(function (r) { if (!r.is4k && (r.status === 1 || r.status === 2)) (r.seasons || []).forEach(function (s) { have[s.seasonNumber] = have[s.seasonNumber] || (r.status === 1 ? 2 : 3); }); });
        return have;
    }
    function seasonsOf(d) { return (d.seasons || []).filter(function (s) { return s.episodeCount && (s.seasonNumber > 0 || d.withSpecials); }).sort(function (a, b) { return (a.seasonNumber || 999) - (b.seasonNumber || 999); }); }
    var HAVE = { 2: 'Waiting', 4: 'Partly here', 5: 'Here' };

    function seasons(S, o, send) {
        var item = o.item, sheet = el('div', 'jf-request-sheet'), one = sheet.appendChild(el('div', 'jf-request-seasons')), from = document.activeElement;
        one.setAttribute('role', 'dialog');
        one.setAttribute('aria-modal', 'true');
        one.setAttribute('aria-label', 'Seasons of ' + nameOf(item));
        one.appendChild(el('h3', '', nameOf(item)));
        var line = one.appendChild(el('p', '', o.two ? 'Which seasons in ' + o.second + '?' : 'Which seasons?'));
        var list = one.appendChild(el('div', 'jf-request-list')), row = one.appendChild(el('div', 'jf-request-feet'));
        var no = row.appendChild(el('button', '', 'Cancel')), yes = row.appendChild(el('button', 'jf-request-yes', 'Request'));
        var every = null, open = [], single = S.ours && !o.two && mine && mine.OneSeason;
        function off() {
            if (!sheet.isConnected) return;
            sheet.classList.remove('jf-on');
            sheet.inert = true;
            sheet.dataset.gone = 'yes';
            setTimeout(function () { sheet.remove(); }, 250);
            if (from && from.isConnected) from.focus({ preventScroll: true });
        }
        sheet.shut = off;
        function pressed(b) { return b.getAttribute('aria-pressed') === 'true'; }
        function chosen() { return open.filter(pressed).map(function (b) { return +b.dataset.n; }); }
        function count() {
            var n = chosen().length;
            if (every) every.setAttribute('aria-pressed', String(open.every(function (b) { return pressed(b) || b.dataset.n === '0'; })));
            yes.setAttribute('aria-disabled', String(!n));
            yes.textContent = n > 1 ? 'Request ' + n + ' seasons' : 'Request';
        }
        no.addEventListener('click', off);
        sheet.addEventListener('click', function (e) { if (e.target === sheet) off(); });
        yes.addEventListener('click', function () { var n = chosen(); if (!n.length) return; off(); send(n); });
        count();
        list.appendChild(el('span', 'jf-request-hush', 'Looking up the seasons…'));
        o.box.appendChild(sheet);
        no.focus({ preventScroll: true });
        requestAnimationFrame(function () { sheet.classList.add('jf-on'); });
        S.details('tv', item.id, o.two, true).then(function (d) {
            if (!sheet.isConnected) return;
            if (!d) throw 0;
            var have = had(d), all = seasonsOf(d), free = all.filter(function (s) { return !have[s.seasonNumber]; }), whole = d.seasonsApart === false;
            /* Seerr can be set to whole shows only */
            if (whole) { line.textContent = 'All of its seasons' + (o.two ? ', in ' + o.second : '') + '.'; free = free.filter(function (s) { return s.seasonNumber > 0; }); }
            list.textContent = '';
            if (free.filter(function (s) { return s.seasonNumber > 0; }).length > 1 && !whole && !single) {
                every = list.appendChild(el('button'));
                every.appendChild(el('span')).appendChild(el('b', '', free.length === all.length ? 'All seasons' : 'All that are missing'));
                every.appendChild(icon('check'));
                every.addEventListener('click', function () {
                    var on = String(!pressed(every));
                    /* (Specials only when they are picked themselves) */
                    open.forEach(function (b) { if (b.dataset.n !== '0') b.setAttribute('aria-pressed', on); });
                    count();
                });
            }
            all.forEach(function (s) {
                var h = have[s.seasonNumber], b = list.appendChild(el('button')), words = b.appendChild(el('span'));
                b.dataset.n = s.seasonNumber;
                if (!h && free.indexOf(s) >= 0) open.push(b);
                words.appendChild(el('b', '', s.name || (s.seasonNumber ? 'Season ' + s.seasonNumber : 'Specials')));
                words.appendChild(el('small', '', h ? HAVE[h] || 'Requested' : s.episodeCount + (s.episodeCount === 1 ? ' episode' : ' episodes')));
                b.appendChild(icon('check'));
                b.setAttribute('aria-disabled', String(!!h));
                /* One season: nothing to choose */
                b.setAttribute('aria-pressed', String(!h && (whole ? s.seasonNumber > 0 : o.season === undefined ? free.length === 1 : o.season === s.seasonNumber)));
                b.addEventListener('click', function () {
                    if (h || whole) return;
                    var on = !pressed(b);
                    if (single) open.forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
                    b.setAttribute('aria-pressed', String(on));
                    count();
                });
            });
            if (!all.length) list.appendChild(el('span', 'jf-request-hush', 'There are no seasons yet.'));
            count();
            var first = list.querySelector('[aria-pressed="true"]:not([aria-disabled="true"])') || list.querySelector('button:not([aria-disabled="true"])');
            if (first && sheet.contains(document.activeElement)) first.focus({ preventScroll: true });
            if (first) first.scrollIntoView({ block: 'nearest' });
        }).catch(function () { if (sheet.isConnected) { list.textContent = ''; list.appendChild(el('span', 'jf-request-hush', 'The seasons are not reachable right now.')); } });
    }

    /* ---------- what can be done with a title ---------- */
    /* Seerr's numbers: 2 waiting for a yes, 3 on its way, 4 partly there, 5 there, 6 blocked, 7 deleted */
    function stateOf(item, two) {
        var S = now(), info = item.mediaInfo || {}, status = info.status || 1, id = info.jellyfinMediaId, show = item.mediaType === 'tv';
        var may = two || (S && S.may(item.mediaType));
        var ask = may ? { act: 'ask', icon: 'add', text: 'Request' } : { text: '' };
        var way = window.jfOnTheWay && window.jfOnTheWay.get(item.mediaType, item.id, two);
        if (item.asking) return { icon: 'refresh', text: 'Requesting', busy: true };
        /* On its way: live, from Sonarr and Radarr */
        if (way && way.state === 'ready' && way.id) return { act: 'watch', id: way.id, icon: 'play_arrow', text: 'Watch', has: true };
        if (way && (/^(searching|loading|landing|queued|paused|stuck)$/.test(way.state) || (way.state === 'none' && status !== 4))) return { icon: { searching: 'search', loading: 'arrow_downward', landing: 'check', paused: 'pause', stuck: 'error_outline' }[way.state] || 'schedule', text: way.text };
        if (status === 5 && id) return { act: 'watch', id: id, icon: 'play_arrow', text: 'Watch', has: true };
        if (status === 5 && info.jellyfinMediaIdHidden) return { icon: 'check', text: 'Available', has: true };
        if (status === 4) return show && may ? { act: 'ask', id: id, icon: 'add', text: 'More seasons' } : { id: id, act: id && 'watch', icon: 'play_arrow', text: id ? 'Watch' : 'Partly here' };
        if (status === 2) return { icon: 'schedule', text: 'Waiting' };
        if (status === 3 || (status === 7 && (info.downloadStatus || []).length)) return { icon: 'check', text: (info.downloadStatus || []).length ? 'Downloading' : 'Requested' };
        if (status === 6) return { icon: 'block', text: 'Blocked' };
        return ask;
    }

    /* ---------- the page of a title that is not there yet ---------- */
    /* Its parts have the names that the plugin's window gives them, so that title-window.js and theme.css fit both */
    var last = null;
    function build(d, type, busy) {
        var box = el('div', 'modal-container'), shut = box.appendChild(el('button', 'modal-close')), back = box.appendChild(el('div', 'modal-backdrop')), art = picture(d.backdropPath, innerWidth * devicePixelRatio > 1600 ? 'original' : 'w1280');
        shut.setAttribute('aria-label', 'Back');
        if (art) back.style.backgroundImage = 'url("' + art + '")';
        back.appendChild(el('div', 'je-modal-backdrop-overlay'));
        var content = box.appendChild(el('div', 'modal-content')), main = content.appendChild(el('div', 'modal-main')).appendChild(el('div', 'modal-left'));
        var info = main.appendChild(el('div', 'header-section')).appendChild(el('div', 'header-info'));
        var title = info.appendChild(el('div', 'title-row')).appendChild(el('h1', 'title', nameOf(d) + ' ')), date = d.releaseDate || d.firstAirDate || '';
        if (date) title.appendChild(el('span', 'year', '(' + date.slice(0, 4) + ')'));
        var meta = info.appendChild(el('div', 'meta-info')), age = ageOf(d, type), min = type === 'movie' ? d.runtime : (d.episodeRunTime || [])[0];
        if (age) meta.appendChild(el('span', 'rating-badge', age));
        if (min) meta.appendChild(el('span', 'runtime', (min >= 60 ? Math.floor(min / 60) + 'h ' : '') + (min % 60 ? min % 60 + 'm' : '')));
        if (d.tagline) info.appendChild(el('p', 'tagline', d.tagline));
        info.appendChild(el('div', 'je-more-info-actions'));
        if (d.overview) main.appendChild(el('div', 'overview-section')).appendChild(el('p', '', d.overview));
        if (busy) return box;
        cast(main, d);
        if (type === 'tv') shelf(content, d);
        return box;
    }
    /* The age rating of the server's country is on the page later; Seerr has all of them. Here: the browser's, or the American one */
    function ageOf(d, type) {
        var land = (/-([A-Za-z]{2})$/.exec(navigator.language || '') || [])[1] || 'US', all = ((type === 'movie' ? d.releases : d.contentRatings) || {}).results || [];
        return [land.toUpperCase(), 'US'].map(function (c) { return all.filter(function (x) { return x.iso_3166_1 === c; })[0]; }).concat(all).map(function (r) {
            return r && (type === 'movie' ? (r.release_dates || []).slice().sort(function (a, b) { return (a.type !== 3) - (b.type !== 3); }).map(function (x) { return x.certification; }).filter(Boolean)[0] : r.rating);
        }).filter(Boolean)[0] || '';
    }
    function cast(main, d) {
        var people = ((d.credits || {}).cast || []).slice(0, 20);
        if (!people.length) return;
        var part = main.appendChild(el('div', 'cast-section'));
        part.appendChild(el('h3', '', 'Cast & Crew'));
        var row = part.appendChild(el('div', 'cast-scroll'));
        people.forEach(function (p) {
            var one = row.appendChild(el('div', 'cast-member')), face = one.appendChild(el('div', 'person-avatar')), src = picture(p.profilePath, 'w185');
            if (src) { var img = face.appendChild(el('img')); img.alt = ''; img.loading = 'lazy'; img.onerror = function () { img.replaceWith(icon('person')); }; img.src = src; } else face.appendChild(icon('person'));
            one.appendChild(el('p', 'person-name', p.name || ''));
            one.appendChild(el('p', 'person-character', p.character || ''));
        });
    }
    /* A show's seasons. A press on one that is missing asks for it */
    function shelf(content, d) {
        var all = seasonsOf(d), have = had(d);
        if (!all.length) return;
        var part = content.querySelector('.modal-left').appendChild(el('div', 'seasons-section'));
        part.appendChild(el('h3', '', 'Seasons'));
        var row = part.appendChild(el('div', 'jf-alike-row'));
        all.forEach(function (s) {
            var h = have[s.seasonNumber], b = row.appendChild(el('button', 'jf-alike-card jf-season')), art = b.appendChild(el('span', 'jf-alike-picture')), src = picture(s.posterPath || d.posterPath, 'w342');
            if (src) { var img = art.appendChild(el('img')); img.alt = ''; img.loading = 'lazy'; img.onerror = function () { img.remove(); }; img.src = src; }
            if (h) art.appendChild(el('span', 'jf-season-mark')).appendChild(icon(h === 5 ? 'check' : h === 2 ? 'schedule' : h === 4 ? 'more_horiz' : 'arrow_downward'));
            b.appendChild(el('span', 'jf-alike-name', s.name || (s.seasonNumber ? 'Season ' + s.seasonNumber : 'Specials')));
            b.appendChild(el('span', 'jf-alike-year', h ? HAVE[h] || 'Requested' : s.episodeCount + (s.episodeCount === 1 ? ' episode' : ' episodes')));
            b.dataset.season = s.seasonNumber;
        });
    }

    function page(type, id, item, two) {
        if (last) last.gone();
        var S = now(), modal = el('div', 'jf-page'), data = item ? copy(item) : { id: id }, token = 't' + Date.now(), from = document.activeElement, me, busy = true, second = '';
        data.mediaType = type;
        modal.dataset.mediaType = type;
        modal.dataset.tmdbId = String(id);
        modal.dataset.two = two ? 'yes' : 'no';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', nameOf(data) || (type === 'tv' ? 'Show' : 'Film'));
        modal.setAttribute('aria-busy', 'true');
        modal.tabIndex = -1;
        if (two && window.jfOnTheWay) window.jfOnTheWay.other().then(function (o) { second = (o && o.Name) || ''; }, function () { /* without its name */ });

        /* The button: what can be done. While it is on its way, on-the-way.js has one of its own there */
        function button() {
            var at = modal.querySelector('.je-more-info-actions'), s = stateOf(data, two);
            if (!at) return;
            var seat = at.querySelector('button'), had_ = seat && seat === document.activeElement;
            /* (A show that was asked for can have more seasons to ask for) */
            if (type === 'tv' && !s.act && !s.busy && !busy && (two || S.may('tv')) && seasonsOf(data).some(function (x) { return !had(data)[x.seasonNumber]; })) s = { act: 'ask', icon: 'add', text: 'More seasons' };
            at.textContent = '';
            /* (Nothing that changes again in a moment) */
            if (!s.text || (busy && !item)) return;
            var b = at.appendChild(el('button', 'jf-page-do' + (s.act === 'ask' ? ' jf-ask' : '') + (s.busy ? ' jf-busy' : '')));
            b.appendChild(icon(s.icon || 'add'));
            b.appendChild(el('span', '', s.text === 'Waiting' ? 'Waiting for approval' : s.text));
            b.setAttribute('aria-disabled', String(!s.act));
            b.addEventListener('click', function () {
                if (s.act === 'watch') leave('#/details?id=' + s.id + '&serverId=' + window.ApiClient.serverId());
                else if (s.act === 'ask') want();
            });
            if (had_) b.focus({ preventScroll: true });
        }
        function want(season) { wish({ item: data, type: type, two: two, second: second || 'this language', box: modal, season: season, busy: function (on) { data.asking = on; button(); } }); }
        function fill() {
            var held = modal.contains(document.activeElement) && document.activeElement !== modal, scroll = modal.querySelector('.modal-content'), y = scroll ? scroll.scrollTop : 0;
            modal.jfData = data;
            modal.replaceChildren(build(data, type, busy));
            modal.querySelector('.modal-content').scrollTop = y;
            button();
            if (window.jfTitleWindow) window.jfTitleWindow.dress(modal);
            if (window.jfOnTheWay) window.jfOnTheWay.draw();
            if (held) (modal.querySelector('.header-info button:not([aria-disabled="true"])') || modal).focus({ preventScroll: true });
        }

        function requested(e) {
            var d = e.detail;
            if (d.type !== type || String(d.id) !== String(id) || d.two !== !!two) return;
            S.details(type, id, two, true).then(function (fresh) {
                if (last !== me || !fresh) return;
                data.mediaInfo = fresh.mediaInfo;
                button();
                var shown = modal.querySelector('.seasons-section');
                if (shown) { var x = shown.querySelector('.jf-alike-row').scrollLeft; shown.remove(); shelf(modal.querySelector('.modal-content'), data); modal.querySelector('.seasons-section .jf-alike-row').scrollLeft = x; }
            }, function () { /* the button over the bar says enough */ });
            var info = copy(data.mediaInfo || {});
            if (info.status !== 4) info.status = d.status;
            data.mediaInfo = info;
            button();
        }

        /* ----- keys ----- */
        function top() { return modal.querySelector('.jf-clip') || modal.querySelector('.jf-request-sheet:not([data-gone])'); }
        function keys(e) {
            /* (A window of the plugin's on top has its own) */
            if (document.querySelector('.jellyseerr-season-modal:not([aria-hidden="true"]), .dialogContainer')) return;
            var k = e.key, over = top();
            if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack' || e.keyCode === 461 || e.keyCode === 10009 || (k === 'Backspace' && isTv())) {
                e.preventDefault();
                e.stopPropagation();
                if (over) over.shut(); else close();
                return;
            }
            if (/^Arrow/.test(k)) { e.preventDefault(); e.stopPropagation(); move(over || modal, k); return; }
            /* Jellyfin's bars above it are part of the page; over the seasons and the trailer nothing else is */
            if (k === 'Tab' && (over || root.classList.contains('jf-request-on') || isTv())) {
                var all = seats(over || modal), at = all.indexOf(document.activeElement);
                e.preventDefault();
                if (all.length) all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
            }
            if (k !== 'Tab') e.stopPropagation();
        }

        /* ----- its step in the browser's history: Back closes it ----- */
        function stepped(e) {
            if (e.state && e.state.jfPage === token) return;
            if (top()) { top().shut(); push(); return; }
            gone();
        }
        function push() { var s = copy(history.state && typeof history.state === 'object' ? history.state : {}); s.jfPage = token; history.pushState(s, '', location.href); }
        function close() { if (history.state && history.state.jfPage === token) history.back(); else gone(); }
        function left() { if (history.state && history.state.jfPage === token) return; gone(); }
        function gone() {
            if (last !== me) return;
            last = null;
            window.removeEventListener('popstate', stepped);
            window.removeEventListener('hashchange', left);
            document.removeEventListener('keydown', keys, true);
            document.removeEventListener('jf-requested', requested);
            modal.classList.remove('active');
            modal.inert = true;
            setTimeout(function () { modal.remove(); }, still() ? 0 : 300);
            if (from && from.isConnected) from.focus({ preventScroll: true });
        }
        function leave(hash) { var h = history.state && history.state.jfPage === token; if (h) { window.addEventListener('popstate', function next() { window.removeEventListener('popstate', next); setTimeout(function () { location.hash = hash; }, 40); }); history.back(); } else { gone(); location.hash = hash; } }

        me = last = { close: close, gone: gone, modal: modal };
        modal.addEventListener('click', function (e) {
            var s = e.target.closest('.jf-season');
            if (e.target.closest('.modal-close')) close();
            else if (s && !had(data)[s.dataset.season] && (two || S.may('tv'))) want(+s.dataset.season);
        });
        window.addEventListener('popstate', stepped);
        window.addEventListener('hashchange', left);
        document.addEventListener('keydown', keys, true);
        document.addEventListener('jf-requested', requested);
        push();
        document.body.appendChild(modal);
        fill();
        modal.getBoundingClientRect();
        modal.classList.add('active');
        /* (A remote may be on its button by now) */
        if (!modal.contains(document.activeElement)) modal.focus({ preventScroll: true });
        return S.details(type, id, two, true).then(function (d) {
            if (last !== me) return;
            var asking = data.asking;
            data = d;
            data.mediaType = type;
            data.asking = asking;
            busy = false;
            modal.removeAttribute('aria-busy');
            modal.setAttribute('aria-label', nameOf(data));
            fill();
        }, function () {
            if (last !== me) return;
            busy = false;
            modal.removeAttribute('aria-busy');
            if (!nameOf(data)) { close(); say('This title is not reachable right now.'); }
        });
    }
    function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
    function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    function seats(box) { return [].filter.call(box.querySelectorAll('button:not([hidden]), iframe, a[href]'), function (b) { return b.offsetWidth && !b.closest('[data-gone]') && getComputedStyle(b).pointerEvents !== 'none'; }); }
    /* Arrows: the nearest thing in that direction. Nothing there: the page scrolls, as there is text to read */
    function move(box, key) {
        var on = document.activeElement, from = on && box.contains(on) && on !== box ? on.getBoundingClientRect() : null, best = null, least = Infinity, side = /Left|Right/.test(key), scroll = box.querySelector('.modal-content');
        if (!from) { var all = seats(box); if (all.length) (box.querySelector('.header-info button') || all[0]).focus(); return; }
        seats(box).forEach(function (b) {
            if (b === on) return;
            var r = b.getBoundingClientRect(), dx = r.left + r.width / 2 - from.left - from.width / 2, dy = r.top + r.height / 2 - from.top - from.height / 2, along = { ArrowLeft: -dx, ArrowRight: dx, ArrowUp: -dy, ArrowDown: dy }[key];
            if (along < 2 || (side && Math.abs(dy) > Math.max(from.height, r.height) / 2)) return;
            var away = side ? Math.abs(dy) : Math.max(0, r.left - from.right, from.left - r.right) * 3 + Math.abs(dx) * .1;
            if (along + away < least) { least = along + away; best = b; }
        });
        if (!best) { if (scroll && !side) scroll.scrollBy({ top: (key === 'ArrowDown' ? .5 : -1) * scroll.clientHeight, behavior: still() ? 'auto' : 'smooth' }); return; }
        best.focus({ preventScroll: true });
        /* (To the very top with the first button: the picture belongs to it) */
        if (scroll && best.closest('.header-info')) scroll.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
        else best.scrollIntoView({ block: scroll ? 'center' : 'nearest', inline: 'nearest', behavior: still() ? 'auto' : 'smooth' });
    }

    /* ---------- posters ---------- */
    function load(src) {
        return new Promise(function (yes, no) {
            var img = new Image();
            img.onload = function () { yes(src); };
            img.onerror = no;
            img.src = src;
        });
    }
    /* Which picture a title gets: the one that the library's own provider has, as in the library later. Seerr's is fetched
       beside it, and is taken if the other has none or takes too long. Whoever asks gets one answer, and keeps it.
       hurry(): somebody is looking at the empty place. From then on it is WAIT at most */
    var WAIT = 1200;
    function pick(type, id, two, url) {
        var S = now(), done, clock = 0, usual = url ? load(url) : Promise.reject(), late = new Promise(function (r) { done = r; });
        usual.catch(function () { /* the other one may still come */ });
        var its = S && S.ours && window.jfOnTheWay ? window.jfOnTheWay.look(type, id, two).then(function (l) { return l && l.Poster ? load(l.Poster + '?small=true') : ''; }).catch(function () { return ''; }) : Promise.resolve('');
        var answer = new Promise(function (r) {
            its.then(function (src) { if (src) r(src); else usual.then(r, function () { r(''); }); });
            late.then(function () { usual.then(r, function () { /* nothing else to show */ }); });
        });
        answer.hurry = function () { clock = clock || setTimeout(done, WAIT); };
        return answer;
    }
    /* Cards in a place that scrolls: fetched a little before they come into sight, a few at a time */
    function posters(root) {
        var line = [], busy = 0, off = false;
        function next() {
            while (busy < 6 && line.length && !off) {
                busy++;
                line.shift().near().then(free, free);
            }
        }
        function free() { busy--; next(); }
        function eye(margin, then) {
            return new IntersectionObserver(function (seen, me) {
                seen.forEach(function (e) { if (e.isIntersecting) { me.unobserve(e.target); then(e.target.jfCard); } });
                next();
            }, { root: root || null, rootMargin: margin });
        }
        var soon = eye('700px', function (c) { line.push(c); }), here = eye('0px', function (c) { c.near(true); });
        return {
            add: function (c) { c.poster.jfCard = c; soon.observe(c.poster); here.observe(c.poster); },
            /* Others take their place */
            clear: function () { line = []; },
            stop: function () { off = true; soon.disconnect(); here.disconnect(); }
        };
    }
    /* What is popular is what the Request window opens with. Its posters are fetched once while the home page is idle: the
       provider can take seconds for one that nobody has asked for yet, and then it is quick for everybody */
    function warm() {
        var S = now(), k = 'jfSeerrWarm.' + user(), last = 0;
        if (!S || !S.ours || !window.jfOnTheWay || document.hidden || !/^#\/home/.test(location.hash) || (navigator.connection || {}).saveData) return;
        try { last = +localStorage.getItem(k); } catch (e) { return; }
        if (Date.now() - last < 6 * 3600e3) return;
        try { localStorage.setItem(k, Date.now()); } catch (e) { return; }
        window.jfOnTheWay.other().catch(function () { return null; }).then(function (o) {
            var two = !!(o && o.Account && (o.Start || localStorage.getItem('jfRequestTwo.' + user())));
            return S.popular('all', 1, two).then(function (r) {
                var list = ((r && r.results) || []).filter(function (i) { return !i.mediaInfo || i.mediaInfo.status !== 5; }).slice(0, 18);
                function next() {
                    var i = list.shift();
                    if (i && !document.querySelector('.videoPlayerContainer:not(.hide)')) window.jfOnTheWay.look(i.mediaType, i.id, two).then(function (l) { return l && l.Poster ? load(l.Poster + '?small=true') : null; }).then(next, next);
                }
                next();
                next();
            });
        }).catch(function () { /* they come when the window opens */ });
    }
    setInterval(warm, 6000);

    /* ---------- a title to ask for, as the Request window and the search page show it ---------- */
    /* ask(card), watch(Jellyfin's id): what its button does */
    function card(item, two, ask, watch) {
        var box = el('div', 'jf-request-card'), art = box.appendChild(el('div', 'jf-request-art')), poster = art.appendChild(el('button', 'jf-request-poster')), name = nameOf(item);
        var me = { item: item, two: two, box: box, poster: poster, button: el('button') };
        poster.setAttribute('aria-label', name);
        poster.appendChild(icon(item.mediaType === 'tv' ? 'tv' : 'movie'));
        box.appendChild(el('div', 'jf-request-name', name)).title = name;
        box.appendChild(el('div', 'jf-request-about', [(item.releaseDate || item.firstAirDate || '').slice(0, 4), item.mediaType === 'tv' ? 'Show' : 'Film'].filter(Boolean).join(' · ')));
        /* Under the words, not on the poster: most posters have their title down there */
        box.appendChild(me.button);
        me.dress = function () {
            var s = stateOf(item, two), b = me.button;
            b.textContent = '';
            b.hidden = !s.text;
            b.className = 'jf-request-do' + (s.act === 'ask' ? ' jf-ask' : '') + (s.busy ? ' jf-busy' : '');
            /* Not disabled: a remote's focus would fall off the page with the press */
            b.setAttribute('aria-disabled', String(!s.act));
            b.appendChild(icon(s.icon || 'add'));
            b.appendChild(el('span', '', s.text));
            b.setAttribute('aria-label', s.text + ': ' + name);
            me.state = s;
            /* (What fills up while it loads is this picture, so not before it is there) */
            if (window.jfOnTheWay && me.face !== undefined) window.jfOnTheWay.attach(poster, item.mediaType, item.id, function () { if (!item.asking) me.dress(); }, two);
        };
        /* Its picture, once: what stands there is never changed for another */
        me.near = function (soon) {
            me.picked = me.picked || pick(item.mediaType, item.id, two, /^\/[\w.-]+$/.test(item.posterPath || '') ? 'https://image.tmdb.org/t/p/w342' + item.posterPath : '');
            if (soon) me.picked.hurry();
            return me.picked.then(function (src) {
                if (me.face !== undefined) return;
                me.face = poster.jfFace = src;
                if (!src) { me.dress(); return; }
                var img = el('img');
                img.alt = '';
                img.src = src;
                poster.appendChild(img);
                img.getBoundingClientRect();
                img.classList.add('jf-on');
                me.dress();
            });
        };
        me.button.addEventListener('click', function () {
            if (me.state.act === 'watch') watch(me.state.id);
            else if (me.state.act === 'ask') ask(me);
        });
        poster.addEventListener('click', function () {
            if (me.state.has && me.state.id) { watch(me.state.id); return; }
            window.jfSeerr.open(item.mediaType, item.id, item, two);
        });
        me.dress();
        return me;
    }

    /* ---------- the trailer, over the page ---------- */
    function trailerOf(d) { return ((d && d.relatedVideos) || []).filter(function (v) { return v && v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key || '') && /^(Trailer|Teaser)$/.test(v.type); }).sort(function (a, b) { return (a.type !== 'Trailer') - (b.type !== 'Trailer'); })[0]; }
    function clip(modal, v) {
        var box = el('div', 'jf-clip'), from = document.activeElement, frame = el('iframe'), x = el('button', 'jf-clip-close');
        frame.src = 'https://www.youtube-nocookie.com/embed/' + v.key + '?autoplay=1&rel=0';
        frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.title = v.name || 'Trailer';
        x.setAttribute('aria-label', 'Close the trailer');
        x.appendChild(icon('close'));
        box.shut = function () {
            box.remove();
            if (from && from.isConnected) from.focus({ preventScroll: true });
        };
        x.addEventListener('click', box.shut);
        box.addEventListener('click', function (e) { if (e.target === box) box.shut(); });
        box.appendChild(frame);
        box.appendChild(x);
        modal.appendChild(box);
        x.focus({ preventScroll: true });
        requestAnimationFrame(function () { box.classList.add('jf-on'); });
    }

    window.jfSeerr = {
        now: now, wish: wish, stateOf: stateOf, say: say, trailerOf: trailerOf, clip: clip, card: card, posters: posters, pick: pick,
        open: function (type, id, item, two) { var S = now(); return S ? S.open(type, id, item, two) : Promise.resolve(); },
        /* Away at once, without a step back in the browser's history: another page takes its place */
        drop: function () { if (last) last.gone(); var JE = window.JellyfinEnhanced, its = JE && JE.jellyseerrMoreInfo; if (its && its.close) its.close(); /* (not there until its code has loaded) */ }
    };
    check();
}());
