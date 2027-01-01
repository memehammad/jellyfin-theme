/* =====================================================================================================================
   REQUEST: ask for films and shows without leaving Jellyfin. Looks are in theme.css, under the same name.
   A button in the bar, beside the search, opens a panel that searches Seerr, shows what is popular there, and lists your own requests.
   Everything goes through the Jellyfin Enhanced plugin, which talks to Seerr on the server: no address and no key of
   Seerr's is in here. Without that plugin, or with its Seerr part switched off, nothing shows.
   Loaded by glass/glass.js. From elsewhere: jfRequest.open('typed text')
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfRequest) return;

    var root = document.documentElement;
    var IMAGES = 'https://image.tmdb.org/t/p/w342';
    var panel = null;
    /* The second Seerr, for another language: {First, Name, Mark, Account}, from the add-on in quick-updates. Null without one */
    var other = null;
    function addOn(path, more) {
        var a = window.ApiClient, o = { type: 'GET', dataType: 'json', url: a.getUrl('QuickUpdates/Second/' + path) };
        for (var k in more) o[k] = more[k];
        return a.ajax(o);
    }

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
    /* The plugin, once somebody is signed in and Seerr is switched on in it */
    function plugin() {
        var JE = window.JellyfinEnhanced, a = window.ApiClient;
        return JE && JE.pluginConfig && JE.pluginConfig.JellyseerrEnabled && JE.jellyseerrAPI && JE.core && JE.core.api
            && a && a.getCurrentUserId && a.getCurrentUserId() ? JE : null;
    }
    /* Its windows (seasons, options, details) load when they are first needed */
    function windows(JE) { return JE.loader && JE.loader.ensure ? JE.loader.ensure(['seerr']) : Promise.resolve(); }
    function say(JE, text) { if (JE.toast) JE.toast(text.replace(/&/g, '&amp;').replace(/</g, '&lt;'), 5000); }
    function nameOf(item) { return item.title || item.name || ''; }

    /* ---------- what can be done with a title ---------- */
    /* Seerr's numbers: 2 waiting for a yes, 3 on its way, 4 partly there, 5 there, 6 blocked, 7 deleted */
    function stateOf(JE, item, two) {
        var info = item.mediaInfo || {}, status = info.status || 1, id = info.jellyfinMediaId, show = item.mediaType === 'tv';
        var may = two || !JE.jellyseerrAPI.mayRequest || JE.jellyseerrAPI.mayRequest(item.mediaType);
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

    /* ---------- the button in the bar ---------- */
    /* Large, with its words, on the home page (jf-request-new). Everywhere else a small plus. On phones it also becomes the plus
       once the page is scrolled, and opens up again at the top: that is in theme.css. Visits are kept in this browser for each
       account, for the hint */
    var visit = '', shone = false, times = 0;
    function visits() {
        var key = 'jfRequestKnown.' + window.ApiClient.getCurrentUserId(), n = 1;
        try { localStorage.setItem(key, n = (+localStorage.getItem(key) || 0) + 1); } catch (e) { return 0; }
        return n;
    }
    function button(kind) {
        var b = el('button', 'jf-request-nav jf-' + kind);
        b.setAttribute('aria-label', 'Request a film or show');
        b.title = kind === 'tab' ? '' : 'Request a film or show';
        b.appendChild(icon('add'));
        b.appendChild(el('span', 'jf-request-word', 'Request'));
        b.addEventListener('click', function (e) { e.stopPropagation(); open(''); });
        return b;
    }
    /* Beside the search: phones have a bar at the bottom, TVs a row of words, everything else the bar on top */
    function place() {
        var search = root.classList.contains('jf-dock') && document.querySelector('.jf-dock-search');
        if (search) return { kind: 'dock', before: search, box: search.parentNode };
        var row = isTv() && document.querySelector('.skinHeader:not(.osdHeader) .headerTabs:not(.hide) .emby-tabs-slider');
        if (row) return { kind: 'tab', box: row };
        search = document.querySelector('div#reactRoot header.MuiAppBar-root .MuiToolbar-root > .MuiBox-root > a[href^="#/search"]');
        return search && { kind: 'top', after: search, box: search.parentNode };
    }
    /* The very first time on a computer: what the button is for. Gone after a while, or with the first press anywhere */
    function hint(b) {
        if (!b.isConnected || panel || document.querySelector('.jf-request-hint')) return;
        var h = el('div', 'jf-request-hint'), r = b.getBoundingClientRect(), timer = 0;
        h.setAttribute('role', 'status');
        h.appendChild(el('b', '', 'Something missing?'));
        h.appendChild(el('span', '', 'Request films and shows here.'));
        document.body.appendChild(h);
        var left = Math.max(12, Math.min(r.left + r.width / 2 - h.offsetWidth / 2, window.innerWidth - h.offsetWidth - 24));
        h.style.top = r.bottom + 14 + 'px';
        h.style.left = left + 'px';
        h.style.setProperty('--tip', r.left + r.width / 2 - left + 'px');
        h.getBoundingClientRect();
        h.classList.add('jf-on');
        function away() {
            clearTimeout(timer);
            ['pointerdown', 'keydown', 'resize', 'hashchange'].forEach(function (n) { window.removeEventListener(n, away, true); });
            h.classList.remove('jf-on');
            setTimeout(function () { h.remove(); }, 350);
        }
        ['pointerdown', 'keydown', 'resize', 'hashchange'].forEach(function (n) { window.addEventListener(n, away, true); });
        timer = setTimeout(away, 10e3);
    }
    /* From the plus in the large button to where the small one stands */
    function measure(words) {
        var plus = words.querySelector('.add'), w = words.offsetWidth, high = words.offsetHeight;
        /* (Counted, not looked up: offsets are whole numbers, and it would hop by half a pixel at the end) */
        var css = getComputedStyle(plus.parentNode), from = parseFloat(css.paddingLeft), to = parseFloat(css.paddingRight), all = plus.offsetWidth + 8 + plus.nextSibling.getBoundingClientRect().width;
        /* (Another width: turned, or the fonts have arrived) */
        if (words.dataset.w === w + '/' + all) return;
        words.dataset.w = w + '/' + all;
        words.style.setProperty('--way', w - 1.5 * high - 8 - from - (w - from - to - all) / 2 - plus.offsetWidth / 2 + 'px');
    }
    /* The address is ahead of the page: the home page still shows while the next one is fetched. The button goes at once then.
       Later the page would already stand at its top, and the plus would lift off once more on a film's page */
    function elsewhere() { return /^#\/(?!home|index)\w/.test(location.hash); }
    function leaving() { if (elsewhere() && root.classList.contains('jf-request-new')) addButton(); }
    if (window.navigation) navigation.addEventListener('currententrychange', leaving);
    document.addEventListener('viewbeforeshow', leaving, true);
    function addButton() {
        var JE = plugin(), at = JE && place(), all = document.querySelectorAll('.jf-request-nav'), there = null;
        [].forEach.call(all, function (b) { if (at && !there && b.parentNode === at.box) there = b; else b.remove(); });
        root.classList.toggle('jf-request-has', !!at);
        /* (Favorites are the home page's second tab) */
        var home = !elsewhere() && !/[?&]tab=[1-9]/.test(location.hash) && document.querySelector('.homePage:not(.hide), #indexPage:not(.hide)'), user = JE && window.ApiClient.getCurrentUserId();
        if (at && !there) {
            there = button(at.kind);
            at.box.insertBefore(there, at.before || (at.after ? at.after.nextSibling : null));
        }
        /* (Something of a plugin's came after it: the last word in the row is ours) */
        else if (at && at.kind === 'tab' && there.nextElementSibling) at.box.appendChild(there);
        root.classList.toggle('jf-request-new', !!(at && home));
        /* One visit: the home page seen since Jellyfin was opened */
        if (at && home && visit !== user) {
            visit = user;
            times = visits();
            if (times === 1 && at.kind === 'top') setTimeout(function () { hint(there); }, 1400);
        }
        if (there && at.kind === 'tab') { var tab = at.box.querySelector('.emby-tab-button'); if (tab) there.style.fontSize = getComputedStyle(tab).fontSize; }
        /* On phones it lies above the bar, and becomes the plus. On TVs, where the page starts further down, they stand
           below the first row: a remote starts on the first thing there is */
        var words = document.querySelector('.jf-request-first'), want = at && at.kind !== 'top' && home;
        /* After three visits it is known where requests are. On phones the place then goes to what was being watched
           (phone-bar.js says whether there is anything); with nothing to go on with, the button stays */
        var known = want && at.kind === 'dock' && times > 3, next = root.dataset.jfNext;
        root.classList.toggle('jf-go-on', !!known && next === 'yes');
        if (known && next !== 'no') want = false;
        var rows = want && at.kind === 'tab' && home.querySelector('.homeSectionsContainer'), first = rows && rows.querySelector(':scope > :not(.jf-request-first):not(.hide)');
        /* (Without rows, as when the library did not answer, there is no place for it: it would lie across the tabs) */
        if (want && at.kind === 'tab' && !first) want = false;
        if (want && !words) {
            words = el('button', 'jf-request-first jf-off jf-still');
            if (!shone) words.classList.add('jf-shine');
            var face = words.appendChild(el('span', 'jf-request-face'));
            face.appendChild(icon('add'));
            face.appendChild(el('span', '', 'Request a film or show'));
            words.addEventListener('click', function () { open(''); });
            if (!rows) at.box.appendChild(words);
            measure(words);
            if (document.fonts) document.fonts.ready.then(function () { if (words.isConnected) measure(words); });
            /* The page comes first, then this */
            setTimeout(function () { measure(words); words.getBoundingClientRect(); words.classList.remove('jf-off', 'jf-still'); }, rows ? 50 : shone ? 250 : 700);
            shone = true;
        }
        else if (want) measure(words);
        if (want && rows && first.nextElementSibling !== words) rows.insertBefore(words, first.nextElementSibling);
        else if (!want && words && !words.dataset.gone) {
            words.dataset.gone = 'yes';
            words.classList.add('jf-off');
            words.tabIndex = -1;
            setTimeout(function () { words.remove(); }, 750);
        }
    }

    /* ---------- the panel ---------- */
    /* again: the window was left for a title's page, and Back has come to where it was open */
    var left = null;
    function open(term, again) {
        var JE = plugin();
        if (!JE) return false;
        if (panel) { panel.search(term || ''); return true; }

        var box = el('div', 'jf-request'), inner = box.appendChild(el('div', 'jf-request-inner'));
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-label', 'Request a film or show');
        box.tabIndex = -1;

        var top = inner.appendChild(el('div', 'jf-request-top'));
        var field = top.appendChild(el('label', 'jf-request-search'));
        field.appendChild(icon('search'));
        var input = field.appendChild(el('input'));
        input.type = 'text';
        input.placeholder = 'Search films and shows';
        input.setAttribute('aria-label', input.placeholder);
        input.setAttribute('enterkeyhint', 'search');
        input.autocomplete = 'off';
        input.spellcheck = false;
        var shut = top.appendChild(el('button', 'jf-request-close'));
        shut.setAttribute('aria-label', 'Close');
        shut.appendChild(icon('close'));

        /* Which language: two words with a mark that slides between them */
        var pick = inner.appendChild(el('div', 'jf-request-pick')), two = false, choice = 'jfRequestTwo.' + window.ApiClient.getCurrentUserId();
        pick.hidden = true;
        pick.setAttribute('role', 'group');
        pick.setAttribute('aria-label', 'Language');
        var words = [false, true].map(function (t) {
            var b = pick.appendChild(el('button'));
            b.addEventListener('click', function () {
                if (two === t) return;
                speak(t);
                try { localStorage.setItem(choice, t ? '1' : ''); } catch (e) { /* not allowed: only for now */ }
                load();
            });
            return b;
        });
        function speak(t) {
            two = t;
            pick.classList.toggle('jf-second', pick.lastChild === words[+t]);
            root.classList.toggle('jf-request-two', t);
            words.forEach(function (b, i) { b.setAttribute('aria-pressed', String(!!i === t)); });
        }
        function languages(o) {
            if (panel !== me) return;
            other = o;
            if (!o) { why(); return; }
            words[0].textContent = o.First;
            words[1].textContent = o.Name;
            /* For some it is the first one, each time the window opens (set in the add-on) */
            if (o.Start) pick.insertBefore(words[1], words[0]);
            pick.hidden = false;
            var last = o.Start && o.Account;
            if (!last) try { last = localStorage.getItem(choice); } catch (e) { /* the usual one */ }
            speak(two);
            /* (Not when somebody is typing already) */
            if (last && !two) { speak(true); load(); } else if (tab === 'mine') load();
        }
        /* No switch although the add-on is there: whoever runs the server is told the reason, and can put the line away */
        function why() {
            var a = window.ApiClient, away = 'jfRequestOne.' + a.getCurrentUserId();
            try { if (localStorage.getItem(away)) return; } catch (e) { /* not allowed: it shows */ }
            a.getCurrentUser().then(function (u) {
                var may = u && u.Policy || {};
                if (!may.IsAdministrator) return null;
                return Promise.all([a.getPluginConfiguration('5f0c1f39-0f5b-4b9e-9a5e-3a4d6c0b7e21'), a.getJSON(a.getUrl('Library/VirtualFolders'))]).then(function (r) {
                    var name = r[0].SecondName || 'German', wanted = (r[0].SecondLibraries || '').split('\n').map(function (n) { return n.trim().toLowerCase(); }).filter(Boolean);
                    var theirs = r[1].filter(function (v) { return wanted.indexOf((v.Name || '').toLowerCase()) >= 0; });
                    var mine = theirs.filter(function (v) { return may.EnableAllFolders || (may.EnabledFolders || []).some(function (f) { return f.replace(/-/g, '') === (v.ItemId || '').replace(/-/g, ''); }); });
                    var address = /^https?:\/\/./i.test((r[0].SecondUrl || '').trim()), key = !!(r[0].SecondKey || '').trim();
                    return !address && !key ? name + ' requests aren’t set up yet. Backstage needs the address and key of the ' + name + ' Seerr.'
                        : !address ? name + ' requests are off: the address in Backstage is missing or doesn’t start with http://.'
                        : !key ? name + ' requests are off: the key in Backstage is missing.'
                        : !theirs.length ? name + ' requests are off: no ' + name + ' library is ticked in Backstage.'
                        : !mine.length ? name + ' requests are off for you: your account can’t see ' + theirs.map(function (v) { return v.Name; }).join(' or ') + '.'
                        : may.MaxParentalRating != null || (may.BlockedTags || []).length || (may.AllowedTags || []).length ? name + ' requests are off for you: your Jellyfin account has an age limit or blocked or allowed tags.'
                        : name + ' requests are set up, but Backstage didn’t answer. Reload the page.';
                });
            }).then(function (text) {
                if (!text || panel !== me) return;
                var line = el('div', 'jf-request-why'), set, x;
                line.appendChild(el('span', '', text));
                set = line.appendChild(el('button', '', 'Settings'));
                set.addEventListener('click', function () { visit('#/configurationpage?name=' + encodeURIComponent('Quick Updates')); });
                x = line.appendChild(el('button'));
                x.setAttribute('aria-label', 'Don’t show this again');
                x.appendChild(icon('close'));
                x.addEventListener('click', function () {
                    try { localStorage.setItem(away, '1'); } catch (e) { /* only for now */ }
                    line.remove();
                    (isTv() ? tabs.all : box).focus({ preventScroll: true });
                });
                inner.insertBefore(line, pick);
            }).then(null, function () { /* without the add-on there is nothing to say */ });
        }

        var bar = inner.appendChild(el('div', 'jf-request-tabs')), tabs = {}, tab = again ? again.tab : 'all';
        [['all', 'All'], ['movie', 'Films'], ['tv', 'Shows'], ['mine', 'My requests']].forEach(function (t) {
            var b = tabs[t[0]] = bar.appendChild(el('button', '', t[1]));
            b.addEventListener('click', function () { if (tab === t[0]) return; tab = t[0]; if (tab === 'mine') input.value = ''; load(); });
        });
        var title = inner.appendChild(el('h2', 'jf-request-title'));
        var grid = inner.appendChild(el('div', 'jf-request-grid'));
        var note = inner.appendChild(el('div', 'jf-request-note'));
        var end = inner.appendChild(el('div', 'jf-request-end'));
        note.setAttribute('role', 'status');

        var round = 0, page = 0, pages = 1, loading = false, seen = {}, cards = [], timer = 0, stop = null, kept = {};

        /* ----- cards ----- */
        function dress(card) {
            var s = stateOf(JE, card.item, card.two), b = card.button;
            b.textContent = '';
            b.hidden = !s.text;
            b.className = 'jf-request-do' + (s.act === 'ask' ? ' jf-ask' : '') + (s.busy ? ' jf-busy' : '');
            /* Not disabled: a remote's focus would fall off the page with the press */
            b.setAttribute('aria-disabled', String(!s.act));
            b.appendChild(icon(s.icon || 'add'));
            b.appendChild(el('span', '', s.text));
            b.setAttribute('aria-label', s.text + ': ' + nameOf(card.item));
            card.state = s;
            if (window.jfOnTheWay) window.jfOnTheWay.attach(card.poster, card.item.mediaType, card.item.id, function () { if (!card.item.asking) dress(card); }, card.two);
        }
        function addCard(item) {
            var box = el('div', 'jf-request-card'), art = box.appendChild(el('div', 'jf-request-art'));
            var poster = art.appendChild(el('button', 'jf-request-poster'));
            poster.setAttribute('aria-label', nameOf(item));
            poster.appendChild(icon(item.mediaType === 'tv' ? 'tv' : 'movie'));
            if (/^\/[\w.-]+$/.test(item.posterPath || '')) {
                var img = el('img');
                img.loading = 'lazy';
                img.alt = '';
                img.onload = function () { img.classList.add('jf-on'); };
                img.onerror = function () { img.remove(); };
                img.src = IMAGES + item.posterPath;
                poster.appendChild(img);
            }
            var card = { item: item, two: two, poster: poster, button: el('button') };
            var name = box.appendChild(el('div', 'jf-request-name', nameOf(item)));
            name.title = nameOf(item);
            box.appendChild(el('div', 'jf-request-about', [(item.releaseDate || item.firstAirDate || '').slice(0, 4), item.mediaType === 'tv' ? 'Show' : 'Film'].filter(Boolean).join(' · ')));
            /* Under the words, not on the poster: most posters have their title down there */
            box.appendChild(card.button);
            dress(card);
            card.button.addEventListener('click', function () {
                if (card.state.act === 'watch') watch(card.state.id);
                else if (card.state.act === 'ask') ask(card);
            });
            poster.addEventListener('click', function () {
                if (card.state.has && card.state.id) { watch(card.state.id); return; }
                windows(JE).then(function () { return JE.jellyseerrMoreInfo.open(item.id, item.mediaType, item); });
            });
            box.style.setProperty('--n', cards.length % 20);
            cards.push(card);
            grid.appendChild(box);
        }
        function ask(card) {
            var item = card.item, api = JE.jellyseerrAPI, name = nameOf(item);
            if (card.two) { if (item.mediaType === 'tv') seasons(card); else askOther(card); return; }
            if (item.mediaType === 'tv') {
                windows(JE).then(function () { return JE.jellyseerrUI.showSeasonSelectionModal(item.id, 'tv', name, item); });
                return;
            }
            if (api.shouldShowAdvanced()) {
                windows(JE).then(function () { return JE.jellyseerrUI.showMovieRequestModal(item.id, name, item); });
                return;
            }
            item.asking = true;
            dress(card);
            api.requestMedia(item.id, 'movie', {}, false, item).then(function (answer) {
                item.asking = false;
                /* 1: somebody has to say yes first */
                taken('movie', item.id, answer && answer.status === 1 ? 2 : 3);
            }, function (error) {
                item.asking = false;
                dress(card);
                windows(JE).then(function () {
                    var ui = JE.jellyseerrUI || {};
                    if (ui.isQuotaError && ui.isQuotaError(error)) return ui.showQuotaErrorDialog(error, 'movie');
                    say(JE, name + ' could not be requested. Try again in a moment.');
                });
            });
        }
        /* In the other language: through the add-on */
        function askOther(card, list) {
            var item = card.item, name = nameOf(item);
            item.asking = true;
            dress(card);
            addOn('Request', { type: 'POST', contentType: 'application/json', data: JSON.stringify({ Type: item.mediaType, Id: item.id, Seasons: list }) }).then(function (r) {
                item.asking = false;
                taken(item.mediaType, item.id, r && r.Status === 1 ? 2 : 3, true);
            }, function (e) {
                item.asking = false;
                dress(card);
                Promise.resolve(e && e.json ? e.json() : null).then(null, function () { return null; }).then(function (r) {
                    say(JE, { quota: 'You have reached your limit for now.', there: name + ' was requested already.', rights: 'Your account can’t request this in ' + other.Name + '.', account: 'Your account can’t request in ' + other.Name + ' yet.' }[r && r.Reason] || name + ' could not be requested. Try again in a moment.');
                });
            });
        }
        function seasons(card) {
            var item = card.item, sheet = el('div', 'jf-request-sheet'), one = sheet.appendChild(el('div', 'jf-request-seasons')), from = document.activeElement;
            one.setAttribute('role', 'dialog');
            one.setAttribute('aria-modal', 'true');
            one.setAttribute('aria-label', 'Seasons of ' + nameOf(item));
            one.appendChild(el('h3', '', nameOf(item)));
            one.appendChild(el('p', '', 'Which seasons in ' + other.Name + '?'));
            var list = one.appendChild(el('div', 'jf-request-list')), row = one.appendChild(el('div', 'jf-request-feet'));
            var no = row.appendChild(el('button', '', 'Cancel')), yes = row.appendChild(el('button', 'jf-request-yes', 'Request'));
            var every = null, open = [];
            function off() {
                if (!sheet.isConnected) return;
                sheet.classList.remove('jf-on');
                sheet.inert = true;
                sheet.dataset.gone = 'yes';
                setTimeout(function () { sheet.remove(); }, 250);
                if (from && from.isConnected) from.focus({ preventScroll: true });
            }
            sheet.shut = off;
            function chosen() { return [].slice.call(list.querySelectorAll('[data-n][aria-pressed="true"]:not([aria-disabled="true"])')).map(function (b) { return +b.dataset.n; }); }
            function count() { var n = chosen().length; if (every) every.setAttribute('aria-pressed', String(n === open.length)); yes.setAttribute('aria-disabled', String(!n)); yes.textContent = n > 1 ? 'Request ' + n + ' seasons' : 'Request'; }
            no.addEventListener('click', off);
            sheet.addEventListener('click', function (e) { if (e.target === sheet) off(); });
            yes.addEventListener('click', function () { var n = chosen(); if (!n.length) return; off(); askOther(card, n); });
            count();
            list.appendChild(el('span', 'jf-request-hush', 'Looking up the seasons…'));
            box.appendChild(sheet);
            no.focus({ preventScroll: true });
            requestAnimationFrame(function () { sheet.classList.add('jf-on'); });
            addOn('Show/' + item.id).then(function (d) {
                if (!sheet.isConnected) return;
                var info = d.mediaInfo || {}, have = {};
                (info.seasons || []).forEach(function (s) { if (s.status > 1 && s.status < 7) have[s.seasonNumber] = s.status; });
                (info.requests || []).forEach(function (r) { if (!r.is4k && (r.status === 1 || r.status === 2)) (r.seasons || []).forEach(function (s) { have[s.seasonNumber] = have[s.seasonNumber] || 3; }); });
                list.textContent = '';
                var all = (d.seasons || []).filter(function (s) { return s.seasonNumber > 0 && s.episodeCount; }), free = all.filter(function (s) { return !have[s.seasonNumber]; });
                if (free.length > 1) {
                    every = list.appendChild(el('button'));
                    every.appendChild(el('span')).appendChild(el('b', '', free.length === all.length ? 'All seasons' : 'All that are missing'));
                    every.appendChild(icon('check'));
                    every.addEventListener('click', function () {
                        var on = String(every.getAttribute('aria-pressed') !== 'true');
                        open.forEach(function (b) { b.setAttribute('aria-pressed', on); });
                        count();
                    });
                }
                all.forEach(function (s) {
                    var h = have[s.seasonNumber], b = list.appendChild(el('button')), words = b.appendChild(el('span'));
                    b.dataset.n = s.seasonNumber;
                    if (!h) open.push(b);
                    words.appendChild(el('b', '', s.name || 'Season ' + s.seasonNumber));
                    words.appendChild(el('small', '', h ? { 2: 'Waiting', 4: 'Partly here', 5: 'Here' }[h] || 'Requested' : s.episodeCount + (s.episodeCount === 1 ? ' episode' : ' episodes')));
                    b.appendChild(icon('check'));
                    b.setAttribute('aria-disabled', String(!!h));
                    /* One season: nothing to choose */
                    b.setAttribute('aria-pressed', String(!h && free.length === 1));
                    b.addEventListener('click', function () { if (h) return; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); count(); });
                });
                if (!all.length) list.appendChild(el('span', 'jf-request-hush', 'There are no seasons yet.'));
                count();
                var first = list.querySelector('button:not([aria-disabled="true"])');
                if (first && sheet.contains(document.activeElement)) first.focus({ preventScroll: true });
            }, function () { if (sheet.isConnected) list.firstChild.textContent = 'The seasons are not reachable right now.'; });
        }
        /* Also called for what was requested in the plugin's own windows */
        function taken(type, id, status, second) {
            kept = {};
            var one = cards.filter(function (c) { return c.two === !!second && c.item.mediaType === type && String(c.item.id) === String(id); })[0];
            if (one && window.jfOnTheWay) { window.jfOnTheWay.add(one.item, type, status, !!second); collect(one, type, id, !!second); }
            cards.forEach(function (card) {
                if (card.two !== !!second || card.item.mediaType !== type || String(card.item.id) !== String(id)) return;
                var info = card.item.mediaInfo || {}, copy = {};
                for (var k in info) copy[k] = info[k];
                /* A show that is partly there stays so: there can be more seasons to ask for */
                if (copy.status !== 4) copy.status = status;
                card.item.mediaInfo = copy;
                dress(card);
            });
        }
        /* ----- the bar: what was requested here stands in the library already. The window stays open for more ----- */
        var tray = null, pile = null, tell1 = null, tell2 = null, go = null, sent = [], ticking = 0;
        function collect(card, type, id, second) {
            var k = type + id + (second ? '-two' : ''), item = card.item;
            if (sent.some(function (s) { return s.key === k; })) return;
            var one = { key: k, type: type, id: id, two: second, name: nameOf(item), home: 'your library' };
            sent.push(one);
            if (window.jfOnTheWay.homes) window.jfOnTheWay.homes(type, second).then(function (l) { if (l.length === 1) one.home = l[0].Name; count(); }, function () { /* without its name */ });
            /* One of the plugin's windows can still be on its way out */
            var until = Date.now() + 4000;
            (function wait() {
                if (panel !== me) return;
                if (covered() && Date.now() < until) { setTimeout(wait, 100); return; }
                if (!tray) raise();
                var thumb = pile.appendChild(el('span', 'jf-request-thumb jf-off')), all = pile.children, n = all.length, first = n === 1;
                if (/^\/[\w.-]+$/.test(item.posterPath || '')) thumb.style.backgroundImage = 'url("' + IMAGES + item.posterPath + '")';
                [].forEach.call(all, function (x, i) { x.style.setProperty('--at', Math.max(0, i - Math.max(0, n - 3))); });
                pile.style.setProperty('--many', Math.min(2, n - 1));
                count();
                /* (The bar first has to be there) */
                setTimeout(function () { fly(card, thumb); }, first ? 320 : 40);
            }());
        }
        function raise() {
            tray = el('div', 'jf-request-tray');
            pile = tray.appendChild(el('span', 'jf-request-pile'));
            var say = tray.appendChild(el('span', 'jf-request-words'));
            tell1 = say.appendChild(el('b'));
            tell1.setAttribute('role', 'status');
            tell2 = say.appendChild(el('small'));
            go = tray.appendChild(el('button', '', 'Show'));
            go.addEventListener('click', function () {
                var keys = sent.filter(placed).map(function (s) { return s.key; }).reverse();
                then = function () { window.jfOnTheWay.reveal(keys); };
                if (history.state && history.state.jfRequest === token) close(); else { gone(); then(); }
            });
            box.appendChild(tray);
            box.classList.add('jf-request-has-tray');
            tray.getBoundingClientRect();
            tray.classList.add('jf-on');
            ticking = setInterval(count, 500);
        }
        function now(s) { return window.jfOnTheWay && window.jfOnTheWay.get(s.type, s.id, s.two); }
        /* (What is not out yet has no poster in the library) */
        function placed(s) { return !!now(s); }
        function count() {
            if (!tray || !sent.length) return;
            var in_ = sent.filter(placed), last = sent[sent.length - 1], s = now(last), a, b;
            function of(state) { return in_.filter(function (x) { return now(x).state === state; }); }
            if (sent.length === 1) {
                a = last.name;
                b = !s ? 'Not out yet. You find it under My requests' : s.state === 'waiting' ? s.text : s.state === 'ready' ? 'Ready to watch in ' + last.home : s.state === 'none' ? s.text + ', will come later'
                    : 'Now in ' + last.home + ' \u00b7 ' + (s.state === 'loading' ? s.percent + '%' : s.text);
            } else {
                var loading = of('loading'), ready = of('ready'), waiting = of('waiting');
                a = in_.length === sent.length && !waiting.length ? sent.length + ' new in your library' : sent.length + ' requests';
                b = [ready.length && ready.length + ' ready', loading.length && loading.length + ' downloading' + (loading.length === 1 ? ' \u00b7 ' + now(loading[0]).percent + '%' : ''),
                    !ready.length && !loading.length && (waiting.length ? 'Waiting for approval' : in_.length ? now(in_[in_.length - 1]).text : 'Not out yet')].filter(Boolean).join(', ');
            }
            if (tell1.textContent !== a) tell1.textContent = a;
            if (tell2.textContent !== b) tell2.textContent = b;
            go.hidden = !in_.length;
        }
        /* The poster goes from its place in the window into the bar */
        function fly(card, thumb) {
            function there() { thumb.classList.remove('jf-off'); }
            var r = card.poster.getBoundingClientRect(), t = thumb.getBoundingClientRect(), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (still || !card.poster.isConnected || !thumb.isConnected || !r.width || r.bottom < 0 || r.top > innerHeight || !thumb.animate) { there(); return; }
            var f = box.appendChild(el('span', 'jf-request-fly'));
            f.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
            f.style.backgroundImage = thumb.style.backgroundImage;
            /* (To where the thumb will be: the pile is still making room) */
            var x = pile.getBoundingClientRect().left + parseFloat(getComputedStyle(thumb).getPropertyValue('--at') || 0) * parseFloat(getComputedStyle(pile).getPropertyValue('--step')) - r.left, y = t.top - r.top;
            f.animate([{ transform: 'none' }, { transform: 'translate(0, -16px) scale(1.06)', offset: .22, easing: 'cubic-bezier(.5, 0, .25, 1)' },
                { transform: 'translate(' + x + 'px, ' + y + 'px) scale(' + thumb.offsetWidth / r.width + ', ' + thumb.offsetHeight / r.height + ')' }], { duration: 780, easing: 'ease-out', fill: 'both' });
            setTimeout(function () { there(); f.remove(); }, 780);
        }
        function requested(e) {
            var d = e.detail || {}, api = JE.jellyseerrAPI;
            if (d.is4k) return;
            var asked = cards.some(function (c) { return !c.two && c.item.mediaType === d.mediaType && String(c.item.id) === String(d.tmdbId) && c.item.asking; });
            /* (This panel's own request says so itself, with Seerr's answer) */
            if (!asked) taken(d.mediaType, d.tmdbId, api.willAutoApprove && api.willAutoApprove(d.mediaType) ? 3 : 2);
        }

        /* ----- own requests ----- */
        var WORDS = { pending: 'Waiting for approval', approved: 'Requested', processing: 'On its way', 'partially available': 'Partly here', available: 'Ready to watch' };
        function addRequest(r) {
            var id = r.jellyfinMediaId, declined = r.requestStatus === 3;
            var ready = /available/i.test(r.mediaStatus || '') && id && !declined;
            var row = grid.appendChild(el('button', 'jf-request-row'));
            var art = row.appendChild(el('span', 'jf-request-thumb'));
            if (/^https:\/\/image\.tmdb\.org\//.test(r.posterUrl || '')) art.style.backgroundImage = 'url("' + encodeURI(r.posterUrl) + '")';
            var text = row.appendChild(el('span', 'jf-request-words'));
            text.appendChild(el('b', '', r.title || 'Unknown title'));
            text.appendChild(el('small', '', [other && (r.two ? other.Name : other.First), r.year, r.type === 'tv' ? 'Show' : 'Film'].filter(Boolean).join(' · ')));
            var word = declined ? 'Declined' : (window.jfOnTheWay ? window.jfOnTheWay.early(r) : r.isComingSoon) ? 'Not out yet' : WORDS[(r.mediaStatus || '').toLowerCase()] || r.mediaStatus || 'Requested';
            var mark = row.appendChild(el('span', 'jf-request-state' + (ready ? ' jf-ready' : ''), word));
            /* While it downloads: how far it is, and a small poster that fills up */
            function live() {
                var way = window.jfOnTheWay.get(r.type, r.tmdbId, r.two);
                if (!way || !/^(searching|none|loading|landing|queued|paused|stuck|ready)$/.test(way.state)) return;
                ready = way.state === 'ready' && !!way.id;
                if (ready) id = way.id;
                mark.textContent = way.state === 'loading' ? way.percent + '% · ' + way.text : way.text;
                mark.classList.toggle('jf-ready', ready);
            }
            if (window.jfOnTheWay && !ready && !declined) { window.jfOnTheWay.attach(art, r.type, r.tmdbId, live, r.two); live(); }
            row.addEventListener('click', function () {
                if (ready) { watch(id); return; }
                root.classList.toggle('jf-request-two', !!r.two);
                windows(JE).then(function () { return JE.jellyseerrMoreInfo.open(r.tmdbId, r.type); });
            });
        }

        /* ----- loading ----- */
        function tell(text, again) {
            note.textContent = '';
            if (!text) return;
            note.appendChild(el('p', '', text));
            if (!again) return;
            var b = note.appendChild(el('button', '', 'Try again'));
            b.addEventListener('click', function () { input.focus(); load(); });
        }
        function wait(on) {
            [].slice.call(grid.querySelectorAll('.jf-request-wait')).forEach(function (w) { w.remove(); });
            if (on) for (var i = 0; i < (tab === 'mine' ? 5 : 14); i++) grid.appendChild(el('div', 'jf-request-wait'));
        }
        /* From the start: another tab, or another word */
        function load() {
            clearTimeout(timer);
            round++;
            page = 0;
            pages = 1;
            loading = false;
            seen = {};
            cards = [];
            if (stop) stop.abort();
            stop = window.AbortController ? new AbortController() : null;
            var q = input.value.trim();
            Object.keys(tabs).forEach(function (t) { tabs[t].setAttribute('aria-pressed', String(t === tab)); });
            pick.classList.toggle('jf-rest', tab === 'mine');
            title.textContent = tab === 'mine' ? 'My requests' : q ? 'Results for “' + q + '”' : { all: 'Popular right now', movie: 'Popular films', tv: 'Popular shows' }[tab];
            grid.textContent = '';
            grid.classList.toggle('jf-list', tab === 'mine');
            tell('');
            root.classList.toggle('jf-request-two', two);
            if (two && tab !== 'mine' && other && !other.Account) {
                title.textContent = '';
                page = pages;
                tell('Your account can’t request in ' + other.Name + ' yet. Ask whoever runs this server to switch it on for you.');
                return;
            }
            box.scrollTop = 0;
            more();
        }
        function get(path) {
            var key = path;
            if (!kept[key]) {
                kept[key] = two ? addOn(path) : JE.core.api.plugin(path, stop ? { signal: stop.signal } : {});
                kept[key].catch(function () { delete kept[key]; });
            }
            return kept[key];
        }
        function fetchPage(q, n) {
            if (tab === 'mine') {
                var first = JE.core.api.plugin('/arr/requests?take=30&skip=' + (n - 1) * 30 + '&filter=all&userOnly=true', stop ? { signal: stop.signal } : {});
                if (!other || !other.Account) return first;
                /* Both languages in one list, the newest first. If one does not answer, the other still shows */
                return Promise.all([first, addOn('Requests?page=' + n)].map(function (p) { return p.then(null, function (e) { return { failed: e }; }); })).then(function (r) {
                    if (r[0].failed && r[1].failed) throw r[0].failed;
                    (r[1].requests || []).forEach(function (q) { q.two = true; });
                    return { totalPages: Math.max(r[0].totalPages || 1, r[1].totalPages || 1), requests: (r[0].requests || []).concat(r[1].requests || []).sort(function (a, b) { return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0); }) };
                });
            }
            if (two && q) return addOn('Search?query=' + encodeURIComponent(q) + '&page=' + n);
            if (two) return get('Popular?type=' + tab + '&page=' + n);
            if (q) return JE.jellyseerrAPI.search(q, n, { signal: stop && stop.signal, throwOnError: true });
            return get('/jellyseerr/discover/' + { all: 'trending', movie: 'movies', tv: 'tv' }[tab] + '?page=' + n);
        }
        function more() {
            if (loading || page >= pages) return;
            loading = true;
            var mine = round, q = input.value.trim(), n = page + 1;
            if (n === 1) wait(true);
            fetchPage(q, n).then(function (r) {
                if (mine !== round || panel !== me) return;
                loading = false;
                page = n;
                pages = Math.min(r.totalPages || 1, 50);
                wait(false);
                if (tab === 'mine') (r.requests || []).forEach(addRequest);
                else (r.results || []).forEach(function (item) {
                    var key = item.mediaType + item.id;
                    if (seen[key] || !/^(movie|tv)$/.test(item.mediaType) || (tab !== 'all' && item.mediaType !== tab)) return;
                    /* What is popular is there to ask for. A search also finds what is in the library, to be watched */
                    if (!q && item.mediaInfo && item.mediaInfo.status === 5) return;
                    seen[key] = true;
                    addCard(item);
                });
                if (page >= pages && !grid.children.length) {
                    tell(tab === 'mine' ? 'You have not requested anything yet.' : q ? 'Nothing found. Check the spelling, or try the original title.' : 'Nothing to show right now.');
                }
                fill();
            }, function (error) {
                if (mine !== round || panel !== me || (error && error.name === 'AbortError')) return;
                loading = false;
                wait(false);
                if (n === 1) problem(mine);
                else pages = page;
            });
        }
        /* The next page once the end is near: also when the first one does not fill the window */
        function fill() {
            if (panel === me && !loading && page < pages && end.getBoundingClientRect().top < box.clientHeight + 700) more();
        }
        /* Says why there is nothing: the account, or Seerr itself */
        function problem(mine) {
            if (two && tab !== 'mine') { tell('Requests in ' + other.Name + ' are not reachable right now.', true); return; }
            JE.jellyseerrAPI.checkUserStatus({ again: true }).then(function (s) {
                if (mine !== round || panel !== me) return;
                if (s && s.active && !s.userFound) unknown();
                else tell('Requests are not reachable right now.', true);
            }, function () { if (mine === round && panel === me) tell('Requests are not reachable right now.', true); });
        }
        function unknown() {
            /* (The other language has accounts of its own) */
            if (two) return;
            round++;
            loading = false;
            page = pages;
            wait(false);
            grid.textContent = '';
            title.textContent = '';
            var admin = JE.helpers && JE.helpers.isAdmin && JE.helpers.isAdmin();
            tell(admin ? 'Your account is not linked to Seerr yet. In the dashboard, open Plugins, Jellyfin Enhanced, Seerr, and import your users.'
                : 'Your account can’t request yet. Ask whoever runs this server to switch it on for you.');
        }

        function inside() { return box.querySelector('.jf-request-sheet:not([data-gone])') || box; }
        /* ----- keys: arrows for remotes and keyboards. None of these are meant for the page behind ----- */
        function move(key) {
            var from = document.activeElement.getBoundingClientRect(), best = null, least = Infinity;
            var x = from.left + from.width / 2, y = from.top + from.height / 2, side = key === 'ArrowLeft' || key === 'ArrowRight';
            [].forEach.call(inside().querySelectorAll('button:not([hidden]), input'), function (b) {
                if (b === document.activeElement) return;
                /* (The bar lies over the posters, and would be next all the time. On TVs it stands beside the search) */
                if (b === go && !isTv() && key === 'ArrowDown') return;
                var r = b.getBoundingClientRect(), dx = r.left + r.width / 2 - x, dy = r.top + r.height / 2 - y;
                var along = { ArrowLeft: -dx, ArrowRight: dx, ArrowUp: -dy, ArrowDown: dy }[key];
                /* Sideways only within the row; up and down to whatever overlaps first */
                if (along < 2 || (side && Math.abs(dy) > Math.max(from.height, r.height) / 2)) return;
                var off = side ? Math.abs(dy) : Math.max(0, r.left - from.right, from.left - r.right) * 3 + Math.abs(dx) * .1;
                if (along + off < least) { least = along + off; best = b; }
            });
            if (!best && key === 'ArrowDown' && go && !go.hidden && !isTv()) best = go;
            if (!best) return;
            best.focus({ preventScroll: true });
            if (best !== go) best.scrollIntoView({ block: best.closest('.jf-request-grid') ? 'center' : 'nearest', behavior: 'smooth' });
        }
        /* One of the plugin's windows is on top: its keys, even while the focus is still in here */
        function covered() { return document.querySelector('.jellyseerr-season-modal:not([aria-hidden="true"]), .je-more-info-modal.active:not(.jf-window-copy)'); }
        /* In the field left and right move the cursor first, and then on to what is beside it */
        function edge(k) { return input.selectionStart === input.selectionEnd && input.selectionEnd === (k === 'ArrowLeft' ? 0 : input.value.length); }
        function key(e) {
            if (covered()) return;
            var k = e.key, typing = e.target === input;
            var back = k === 'Escape' || k === 'GoBack' || k === 'BrowserBack' || e.keyCode === 461 || e.keyCode === 10009 || (k === 'Backspace' && !typing && isTv());
            e.stopPropagation();
            if (back) { e.preventDefault(); if (inside().shut) inside().shut(); else close(); return; }
            if (/^Arrow(Up|Down)$/.test(k) || (/^Arrow(Left|Right)$/.test(k) && (!typing || edge(k)))) { e.preventDefault(); move(k); }
            else if (typing && k === 'Enter' && !e.isComposing) { e.preventDefault(); load(); if (root.classList.contains('layout-mobile')) input.blur(); }
            else if (k === 'Tab') {
                var all = inside().querySelectorAll('button:not([hidden]), input'), first = all[0], last = all[all.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        }

        /* ----- opening and closing: Back closes the panel, like a page of its own ----- */
        var token = again ? again.token : 'r' + Date.now(), before = document.activeElement, then = null, lock = 0;
        function mark() {
            var s = history.state, copy = {};
            if (s && typeof s === 'object') for (var k in s) copy[k] = s[k];
            copy.jfRequest = token;
            return copy;
        }
        function step(e) {
            /* (One of the plugin's windows on top went back to here) */
            if (e.state && e.state.jfRequest === token) return;
            /* Back first puts the seasons away */
            if (panel === me && !then && inside().shut) { inside().shut(); history.pushState(mark(), '', location.href); return; }
            gone();
            if (then) then();
        }
        function gone() {
            if (panel !== me) return;
            panel = null;
            left = { token: token, text: input.value, tab: tab };
            round++;
            clearTimeout(timer);
            clearInterval(ticking);
            if (stop) stop.abort();
            window.removeEventListener('popstate', step);
            window.removeEventListener('hashchange', gone);
            document.removeEventListener('jellyseerr-media-requested', requested);
            root.classList.remove('jf-request-on', 'jf-request-lock');
            clearTimeout(lock);
            box.classList.remove('jf-on');
            setTimeout(function () { box.remove(); if (window.jfOnTheWay) window.jfOnTheWay.draw(); }, 260);
            var back = before;
            if (back && back.isConnected) back.focus({ preventScroll: true });
        }
        function close() {
            if (history.state && history.state.jfRequest === token) history.back(); else gone();
        }
        function watch(id) { visit('#/details?id=' + id + '&serverId=' + window.ApiClient.serverId()); }
        function visit(hash) {
            then = function () { location.hash = hash; };
            if (history.state && history.state.jfRequest === token) close(); else { gone(); then(); }
        }

        var me = panel = {
            search: function (t) { input.value = t; if (tab === 'mine') tab = 'all'; load(); input.focus(); },
            gone: gone
        };
        input.addEventListener('input', function () {
            clearTimeout(timer);
            timer = setTimeout(function () { if (tab === 'mine') tab = 'all'; load(); }, 350);
        });
        shut.addEventListener('click', close);
        box.addEventListener('keydown', key);
        box.addEventListener('scroll', function () { top.classList.toggle('jf-over', box.scrollTop > 6); fill(); }, { passive: true });
        /* A press on nothing takes the focus off the field, and the keys with it */
        box.addEventListener('mousedown', function (e) { if (!e.target.closest('button, input, label')) { e.preventDefault(); box.focus({ preventScroll: true }); } });
        window.addEventListener('popstate', step);
        document.addEventListener('jellyseerr-media-requested', requested);

        document.body.appendChild(box);
        root.classList.add('jf-request-on');
        /* It opens from where it was pressed */
        var from = before && before.getBoundingClientRect ? before.getBoundingClientRect() : null;
        if (from && from.width && before !== document.body) inner.style.transformOrigin = Math.round(from.left + from.width / 2) + 'px ' + Math.round(from.top + from.height / 2) + 'px';
        /* The page behind loses its scroll bar, and moves with that, only once it is out of sight */
        lock = setTimeout(function () { if (panel === me) root.classList.add('jf-request-lock'); }, 400);
        /* (On the way back the address changes a moment after this) */
        if (!again) history.pushState(mark(), '', location.href);
        setTimeout(function () { if (panel === me) window.addEventListener('hashchange', gone); }, again ? 400 : 0);
        input.value = term || '';
        /* In the same press: phones open their keyboard only then */
        (again && !isTv() ? box : input).focus({ preventScroll: true });
        requestAnimationFrame(function () { box.classList.add('jf-on'); });
        load();
        if (window.jfOnTheWay && window.jfOnTheWay.other) window.jfOnTheWay.other().then(languages);
        /* The account's rights say which buttons there are; an account Seerr does not know gets told at once */
        JE.jellyseerrAPI.checkUserStatus().then(function (s) {
            if (panel !== me || !s) return;
            if (s.active && !s.userFound) unknown(); else cards.forEach(function (c) { if (!c.item.asking) dress(c); });
        }, function () { /* the lists say it */ });
        windows(JE);
        return true;
    }

    window.addEventListener('popstate', function (e) {
        if (!panel && left && e.state && e.state.jfRequest === left.token) open(left.text, left);
    });

    window.jfRequest = { open: function (term) { return open(term); }, close: function () { if (panel) panel.gone(); } };

    /* ---------- when ---------- */
    var soon = 0;
    function look() {
        if (soon) return;
        soon = setTimeout(function () { soon = 0; addButton(); }, 120);
    }
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('viewshow', look);
    window.addEventListener('jf-next', look);
    look();
    /* The plugin can be ready after the page has settled */
    var tries = 0, early = setInterval(function () { if (++tries > 40 || plugin()) clearInterval(early); look(); }, 500);
}());
