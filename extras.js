/* =====================================================================================================================
   EXTRAS: small things that need a script. Looks are in theme.css, under the same names.
   1. Accent colour, chosen in the settings
   2. How much is left on titles that were started
   3. Search page: last searches, and Jellyfin's suggestions with their pictures
   4. Quick jump: Ctrl+K / Cmd+K opens a small search from anywhere
   5. Music: the colours of the cover behind what is playing
   6. TV guide: a line at the present time
   7. Top bar: names for the icons of the menu
   8. Libraries with few titles: no letters on the right
   9. Outlines of posters while a library loads
   10. Home page: says so when the library does not answer, and why, instead of staying empty
   11. TV apps: keep the TV layout when a plugin saves another one
   Loaded by glass/glass.js. Works without the glass.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfExtras) return;
    window.__jfExtras = true;

    var root = document.documentElement;

    /* ---------- helpers ---------- */
    function read(key, other) {
        try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? other : v; } catch (e) { return other; }
    }
    function write(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked: forgotten on reload */ }
    }
    function api() {
        var a = window.ApiClient;
        return a && a.getCurrentUserId && a.getCurrentUserId() ? a : null;
    }
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function icon(name) { return 'material-icons ' + name; }
    function isTv() { return root.classList.contains('layout-tv'); }
    function page(id) { return document.querySelector('#' + id + ':not(.hide)'); }
    function link(a, item) { return '#/details?id=' + item.Id + '&serverId=' + (item.ServerId || a.serverId()); }
    /* A small picture of a title, or '' */
    function picture(a, item, height) {
        var id = item.Id, tag = item.ImageTags && item.ImageTags.Primary;
        if (item.Type === 'Episode' && item.SeriesPrimaryImageTag) { id = item.SeriesId; tag = item.SeriesPrimaryImageTag; }
        if (!tag && item.AlbumPrimaryImageTag) { id = item.AlbumId; tag = item.AlbumPrimaryImageTag; }
        return tag ? 'url("' + a.getUrl('Items/' + id + '/Images/Primary', { fillHeight: height, quality: 90, tag: tag }) + '")' : '';
    }
    var ICONS = { Series: 'tv', Episode: 'tv', MusicAlbum: 'album', MusicArtist: 'person', Person: 'person', Audio: 'music_note', BoxSet: 'video_library',
        Playlist: 'queue_music', TvChannel: 'live_tv', Book: 'book' };
    function iconOf(item) { return icon(ICONS[item.Type] || 'movie'); }

    /* ---------- 1. accent colour ---------- */
    var ACCENT = 'jfThemeAccent';
    var COLOURS = { coral: '238, 153, 160', peach: '250, 179, 135', gold: '240, 212, 148', mint: '158, 219, 160',
        sky: '134, 211, 230', blue: '140, 180, 250', lavender: '183, 189, 248', mauve: '203, 166, 247' };
    function accent() { var c = read(ACCENT, 'coral'); return COLOURS[c] ? c : 'coral'; }
    function applyAccent() {
        if (accent() === 'coral') delete root.dataset.jfAccent; else root.dataset.jfAccent = accent();
    }
    applyAccent();

    function addAccents() {
        var section = document.querySelector('#myPreferencesMenuPage:not(.hide) .verticalSection');
        if (!section || section.querySelector('.jf-accents')) return;
        var row = el('div', 'listItem-border');
        var item = el('div', 'listItem');
        item.appendChild(el('span', icon('palette') + ' listItemIcon listItemIcon-transparent'));
        var body = el('div', 'listItemBody');
        body.appendChild(el('div', 'listItemBodyText', 'Colour'));
        item.appendChild(body);
        var group = el('div', 'jf-accents');
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Colour');
        function mark() {
            [].forEach.call(group.children, function (b) { b.setAttribute('aria-checked', String(b.dataset.name === accent())); });
        }
        Object.keys(COLOURS).forEach(function (name) {
            var b = el('button');
            b.type = 'button';
            b.dataset.name = name;
            b.title = name[0].toUpperCase() + name.slice(1);
            b.setAttribute('aria-label', b.title);
            b.setAttribute('role', 'radio');
            b.style.setProperty('--c', 'rgb(' + COLOURS[name] + ')');
            b.addEventListener('click', function () { write(ACCENT, name); applyAccent(); mark(); });
            group.appendChild(b);
        });
        mark();
        item.appendChild(group);
        row.appendChild(item);
        section.appendChild(row);
    }

    /* ---------- 2. how much is left ---------- */
    var lengths = {};       // id: ticks, 0 while asked for or unknown
    function left(ticks) {
        var m = Math.max(1, Math.round(ticks / 6e8));
        return (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '')) + ' left';
    }
    function markLeft() {
        var a = api();
        if (!a) return;
        var ask = [];
        var cards = document.querySelectorAll('.page:not(.hide) .card[data-positionticks]:not([data-positionticks="0"])');
        [].forEach.call(cards, function (card) {
            var id = card.dataset.id, at = +card.dataset.positionticks;
            if (!id || !(at > 0) || !/^(Movie|Episode|Video|MusicVideo)$/.test(card.dataset.type)) return;
            if (lengths[id] === undefined) { lengths[id] = 0; ask.push(id); }
            if (lengths[id] <= at) return;
            /* In front of the second line of text (year or episode). Not on the poster: there it lay on the film's own title. */
            var line = card.querySelectorAll('.cardText')[1], text = left(lengths[id] - at);
            if (line && line.dataset.jfLeft !== text) line.dataset.jfLeft = text;
        });
        if (!ask.length) return;
        /* 50 ids at a time: addresses have a length limit */
        for (var i = 0; i < ask.length; i += 50) {
            a.getItems(a.getCurrentUserId(), { Ids: ask.slice(i, i + 50).join(','), EnableImages: false, EnableUserData: false, EnableTotalRecordCount: false })
                .then(function (r) {
                    r.Items.forEach(function (item) { lengths[item.Id] = item.RunTimeTicks || 0; });
                    markLeft();
                }, function () { /* no answer: nothing is shown */ });
        }
    }

    /* ---------- 3. search page ---------- */
    function recentKey() { return 'jfSearches-' + api().getCurrentUserId(); }
    function remember(term) {
        term = term.trim();
        if (term.length < 2 || !api()) return;
        var all = read(recentKey(), []).filter(function (t) { return t.toLowerCase() !== term.toLowerCase(); });
        write(recentKey(), [term].concat(all).slice(0, 8));
    }
    function searchFor(term) {
        var input = document.querySelector('#searchTextInput');
        if (!input) return;
        /* React only notices a value that was set the way a person types it */
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, term);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
    }
    var suggested = null;
    function searchStart() {
        var p = page('searchPage'), a = api();
        if (!p || !a || isTv()) return;
        var start = p.querySelector('.jf-search-start');
        if (!start) {
            start = el('div', 'jf-search-start');
            start.appendChild(el('div', 'jf-search-last'));
            /* Jellyfin suggests other titles every time. For ten minutes the same ones stay, with their posters. */
            var fresh = suggested && suggested.user === a.getCurrentUserId() && Date.now() - suggested.at < 6e5;
            start.appendChild(fresh ? suggested.box : el('div', 'jf-search-found'));
            start.classList.toggle('jf-kept', !!fresh && !/[?&]query=/.test(location.hash));
            p.appendChild(start);
        }
        var recent = read(recentKey(), []), last = start.firstChild;
        if (last.dataset.of !== JSON.stringify(recent)) {
            last.dataset.of = JSON.stringify(recent);
            last.textContent = '';
            if (recent.length) {
                last.appendChild(el('h2', '', 'Last searches'));
                var row = last.appendChild(el('div', 'jf-search-recent'));
                recent.forEach(function (term) {
                    var b = row.appendChild(el('button', '', term));
                    b.type = 'button';
                    b.addEventListener('click', function () { searchFor(term); });
                });
                var forget = row.appendChild(el('button', 'jf-forget', 'Clear'));
                forget.type = 'button';
                forget.addEventListener('click', function () { write(recentKey(), []); searchStart(); });
            }
        }
        var ids = [].map.call(p.querySelectorAll('.searchSuggestions a[href*="id="]'), function (l) { return (/[?&]id=([^&]+)/.exec(l.href) || [])[1]; }).filter(Boolean);
        var found = start.lastChild, key = ids.join();
        if (suggested && suggested.box === found) return;
        if (!ids.length || found.dataset.of === key) return;
        found.dataset.of = key;
        a.getItems(a.getCurrentUserId(), { Ids: key, EnableUserData: false, EnableTotalRecordCount: false, ImageTypeLimit: 1, EnableImageTypes: 'Primary' }).then(function (r) {
            if (found.dataset.of !== key) return;
            found.textContent = '';
            if (!r.Items.length) return;
            found.appendChild(el('h2', '', 'Suggestions'));
            var tiles = found.appendChild(el('div', 'jf-search-tiles'));
            /* Square covers last, so that they do not leave gaps between the posters */
            function square(item) { return /^(Music|Audio)/.test(item.Type) ? 1 : 0; }
            r.Items.sort(function (x, y) { return square(x) - square(y); }).forEach(function (item) {
                var t = tiles.appendChild(el('a', square(item) ? 'jf-square' : ''));
                t.href = link(a, item);
                var art = t.appendChild(el('i')), url = picture(a, item, 330);
                if (url) art.style.backgroundImage = url; else art.className = iconOf(item);
                t.appendChild(el('span', '', item.Name)).title = item.Name;
            });
            suggested = { box: found, user: a.getCurrentUserId(), at: Date.now() };
        }, function () { delete found.dataset.of; /* Jellyfin's own list stays */ });
    }
    /* A search counts once something was opened from it, or on Enter: not every letter on the way */
    document.addEventListener('click', function (e) {
        var input = page('searchPage') && document.querySelector('#searchTextInput');
        if (input && input.value && e.target.closest && e.target.closest('#searchPage .card')) remember(input.value);
    }, true);
    /* (Where the suggestions stood: there they fade while the results come, theme.css) */
    document.addEventListener('input', function (e) {
        var start = e.target.id === 'searchTextInput' && document.querySelector('.jf-search-start');
        if (start && start.offsetHeight && getComputedStyle(start).position !== 'absolute') start.style.setProperty('--at', start.offsetTop - parseFloat(getComputedStyle(start).marginTop) + 'px');
    }, true);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target.id === 'searchTextInput') remember(e.target.value);
    }, true);

    /* ---------- 4. quick jump ---------- */
    var jump = null;
    var ROUTES = { movies: 'movies', tvshows: 'tv', music: 'music', livetv: 'livetv', homevideos: 'homevideos' };
    var PLACES = { movies: 'movie', tvshows: 'tv', music: 'music_note', livetv: 'live_tv', boxsets: 'video_library', playlists: 'queue_music', books: 'book' };
    function places(a) {
        var u = a.getCurrentUserId();
        var fixed = [['Home', '#/home', 'home'], ['Favorites', '#/home?tab=1', 'favorite'], ['Search', '#/search', 'search'],
            ['Settings', '#/mypreferencesmenu', 'settings'], ['Profile', '#/userprofile?userId=' + u, 'person'],
            ['Display settings', '#/mypreferencesdisplay?userId=' + u, 'tv'], ['Home screen settings', '#/mypreferenceshome?userId=' + u, 'home'],
            ['Playback settings', '#/mypreferencesplayback?userId=' + u, 'play_circle_filled'], ['Subtitle settings', '#/mypreferencessubtitles?userId=' + u, 'closed_caption'],
            ['Quick Connect', '#/quickconnect', 'phonelink_lock']]
            .map(function (p) { return { name: p[0], href: p[1], icon: icon(p[2]), kind: '' }; });
        return Promise.all([a.getUserViews({}, u), a.getCurrentUser()]).then(function (got) {
            var views = got[0].Items.map(function (v) {
                var r = ROUTES[v.CollectionType];
                return { name: v.Name, icon: icon(PLACES[v.CollectionType] || 'folder'), kind: 'Library',
                    href: r ? '#/' + r + '?topParentId=' + v.Id + '&collectionType=' + v.CollectionType : '#/list?parentId=' + v.Id + '&serverId=' + a.serverId() };
            });
            if (got[1].Policy && got[1].Policy.IsAdministrator) fixed.push({ name: 'Dashboard', href: '#/dashboard', icon: icon('dashboard'), kind: '' });
            return views.concat(fixed);
        }, function () { return fixed; });
    }
    var TYPES = ['Movie', 'Series', 'BoxSet', 'MusicArtist', 'MusicAlbum', 'Playlist', 'TvChannel', 'Episode', 'Audio'];
    var KINDS = { Movie: 'Movie', Series: 'Show', BoxSet: 'Collection', MusicArtist: 'Artist', MusicAlbum: 'Album', TvChannel: 'Channel', Audio: 'Song' };
    function openJump() {
        var a = api();
        if (!a || jump || isTv() || /^#\/video/.test(location.hash)) return;
        var box = jump = el('dialog', 'jf-jump'), input = el('input'), list = el('div', 'jf-jump-list');
        box.setAttribute('aria-label', 'Quick jump');
        input.type = 'text';
        input.placeholder = 'Jump to a title, library or setting';
        input.autocomplete = 'off';
        input.spellcheck = false;
        box.appendChild(input);
        box.appendChild(list);
        document.body.appendChild(box);
        var all = [], on = 0, round = 0, timer = 0, items = [], heading = '';

        function rows() { return list.querySelectorAll('a'); }
        function mark(n) {
            var r = rows();
            if (!r.length) return;
            on = (n + r.length) % r.length;
            [].forEach.call(r, function (x, i) { x.classList.toggle('jf-on', i === on); });
            r[on].scrollIntoView({ block: 'nearest' });
        }
        function add(name, href, kind, className, url) {
            var x = list.appendChild(el('a')), art = x.appendChild(el('i'));
            x.href = href;
            if (url) art.style.backgroundImage = url; else art.className = className;
            x.appendChild(el('span', '', name));
            if (kind) x.appendChild(el('small', '', kind));
        }
        function draw(waiting) {
            var q = input.value.trim().toLowerCase();
            var here = all.filter(function (p) { return q ? p.name.toLowerCase().indexOf(q) >= 0 : p.kind; }).slice(0, q ? 4 : 8);
            list.textContent = '';
            if (items.length) list.appendChild(el('h3', '', heading));
            items.forEach(function (i) {
                var name = i.Type === 'Episode' && i.SeriesName ? i.SeriesName + ': ' + i.Name : i.Name;
                add(name, link(a, i), i.Type === 'Episode' && i.ParentIndexNumber !== undefined ? 'S' + i.ParentIndexNumber + ' E' + i.IndexNumber
                    : [KINDS[i.Type], i.ProductionYear].filter(Boolean).join(', '), iconOf(i), picture(a, i, 120));
            });
            if (here.length) list.appendChild(el('h3', '', q ? 'Pages' : 'Libraries'));
            here.forEach(function (p) { add(p.name, p.href, p.kind, p.icon); });
            if (q && !items.length && !here.length && !waiting) list.appendChild(el('p', '', 'Nothing found for "' + input.value.trim() + '"'));
            mark(0);
        }
        function ask() {
            var q = input.value.trim(), mine = ++round;
            var want = { Recursive: true, EnableTotalRecordCount: false, ImageTypeLimit: 1, EnableImageTypes: 'Primary' };
            var answer;
            if (q) {
                want.SearchTerm = q;
                want.Limit = 24;
                want.IncludeItemTypes = TYPES.join();
                answer = a.getItems(a.getCurrentUserId(), want);
            } else {
                want.Limit = 5;
                want.MediaTypes = 'Video';
                answer = a.getResumableItems(a.getCurrentUserId(), want);
            }
            answer.then(function (r) {
                if (mine !== round || jump !== box) return;
                var low = q.toLowerCase();
                /* Names that start with what was typed come first, then films and shows before single episodes and songs */
                items = q ? r.Items.map(function (i) {
                    return { i: i, n: (i.Name.toLowerCase().indexOf(low) === 0 ? 0 : 20) + TYPES.indexOf(i.Type) };
                }).sort(function (x, y) { return x.n - y.n; }).slice(0, 8).map(function (x) { return x.i; }) : r.Items;
                heading = q ? 'Titles' : 'Continue watching';
                draw();
            }, function () { if (mine === round) { items = []; draw(); } });
        }
        function close() {
            if (jump !== box) return;
            jump = null;
            clearTimeout(timer);
            if (box.open) box.close();
            setTimeout(function () { box.remove(); }, 280);   // (it fades first)
        }
        input.addEventListener('input', function () {
            draw(true);
            clearTimeout(timer);
            timer = setTimeout(ask, 160);
        });
        /* Jellyfin listens to keys on the whole page (arrows, letters): none of these are meant for it */
        box.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'ArrowDown') { e.preventDefault(); mark(on + 1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); mark(on - 1); }
            else if (e.key === 'Enter' && !e.isComposing && e.target === input) { e.preventDefault(); var r = rows()[on]; if (r) r.click(); }
        });
        list.addEventListener('mousemove', function (e) {
            var x = e.target.closest('a');
            if (x && !x.classList.contains('jf-on')) mark([].indexOf.call(rows(), x));
        });
        /* Links work by themselves, also with Ctrl or the middle button for a new tab */
        list.addEventListener('click', function (e) { if (e.target.closest('a') && !e.ctrlKey && !e.metaKey) setTimeout(close, 0); });
        box.addEventListener('click', function (e) { if (e.target === box) close(); });
        box.addEventListener('close', close);
        box.showModal();
        input.focus();
        ask();
        places(a).then(function (p) { all = p; if (jump === box) draw(true); });
    }
    /* Shown in the top bar's search field (theme.css) */
    root.style.setProperty('--jf-jump-key', /Mac|iP(hone|ad)/.test(navigator.platform) ? '"⌘ K"' : '"Ctrl K"');
    window.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
            if (!api() || isTv()) return;
            e.preventDefault();
            e.stopPropagation();
            if (jump) jump.close(); else openJump();
        }
    }, true);

    /* ---------- 5. music ---------- */
    var glowOf = '';
    function glow() {
        var p = page('nowPlayingPage') || page('lyricPage');
        if (!p) return;
        var cover = document.querySelector('#nowPlayingPage .nowPlayingPageImage'), src = '';
        var bar = document.querySelector('.nowPlayingBar .nowPlayingImage');
        if (p.id === 'nowPlayingPage' && cover) src = cover.src;
        if (!src && bar) src = (/url\("?(.+?)"?\)/.exec(bar.style.backgroundImage) || [])[1] || '';
        if (p.id === 'nowPlayingPage' && cover && cover.src && root.classList.contains('layout-desktop')) {
            /* Jellyfin asks for 300px, the cover is larger here */
            var big = cover.src.replace(/maxHeight=\d+/, 'maxHeight=900');
            if (cover.dataset.jfBig !== big) { cover.dataset.jfBig = big; cover.srcset = big; }
        }
        var c = p.querySelector('.jf-music-glow');
        if (!src) { if (c) c.classList.remove('jf-on'); return; }
        if (c && glowOf === src) return;
        if (!c) {
            c = el('canvas', 'jf-music-glow');
            c.width = c.height = 64;
            p.insertBefore(c, p.firstChild);
        }
        glowOf = src;
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () {
            if (glowOf !== src) return;
            /* Shrunk to a handful of dots and enlarged again: soft colours without a blur the browser would have to keep up */
            var tiny = el('canvas'), g = c.getContext('2d');
            tiny.width = tiny.height = 5;
            var t = tiny.getContext('2d');
            t.imageSmoothingQuality = 'high';
            t.drawImage(img, 0, 0, 5, 5);
            g.imageSmoothingEnabled = true;
            g.imageSmoothingQuality = 'high';
            g.clearRect(0, 0, 64, 64);
            g.drawImage(tiny, .5, .5, 4, 4, 0, 0, 64, 64);
            c.classList.add('jf-on');
        };
        img.src = src.replace(/maxHeight=\d+/, 'maxHeight=60').replace(/([?&])height=\d+/, '$1height=60');
    }

    /* ---------- 6. TV guide ---------- */
    var DAY = 24 * 3600e3;
    function nowLine() {
        var grid = document.querySelector('.page:not(.hide) .programGrid');
        if (!grid) return;
        /* The guide's first moment, worked out from a programme that starts later than it */
        var cell = [].find.call(grid.querySelectorAll('.programCell'), function (c) { return parseFloat(c.style.left) > 0; });
        var line = grid.querySelector('.jf-now');
        if (!cell) return;
        var at = (Date.now() - Date.parse(cell.dataset.startdate)) / DAY * 100 + parseFloat(cell.style.left);
        if (at < 0 || at > 100) { if (line) line.remove(); return; }
        if (!line) line = grid.appendChild(el('div', 'jf-now'));
        line.style.left = at + '%';
    }
    setInterval(function () { if (!document.hidden) nowLine(); }, 60000);

    /* ---------- 8. few titles need no letters ---------- */
    function letters() {
        [].forEach.call(document.querySelectorAll('.page:not(.hide)'), function (p) {
            var rail = p.querySelector('.alphaPicker-fixed-right, .alphaPicker-fixed');
            if (!rail) return;
            /* A chosen letter must stay within reach */
            var chosen = rail.querySelector('[aria-pressed="true"], .alphaPickerButton-selected');
            var n = p.querySelectorAll('.itemsContainer > :is(.card, .listItem)').length;
            var few = !chosen && n > 0 && !p.querySelector('.emby-scroller') && p.scrollHeight < window.innerHeight * 1.5;
            if (p.hasAttribute('data-jf-few') !== few) p.toggleAttribute('data-jf-few', few);
        });
    }

    /* ---------- 9. a library that is still loading: outlines where the posters will be ---------- */
    var outlines = null, since = 0;
    var SHAPES = { movies: 'portraitCard', tv: 'portraitCard', music: 'squareCard', boxsets: 'squareCard', playlists: 'squareCard' };
    function waiting() {
        var m = /^#\/(\w+)\?/.exec(location.hash), shape = m && SHAPES[m[1]], tab = /[?&]tab=(\d+)/.exec(location.hash);
        if (!shape || tab && tab[1] !== '0' || isTv()) return '';
        var p = document.querySelector('.page:not(.hide)');
        return p && p.querySelector('.card, .listItem, .noItemsMessage, .itemsContainer > *') ? '' : shape;
    }
    function outline() {
        var shape = waiting();
        if (!shape) {
            since = 0;
            if (outlines) {
                var old = outlines;
                outlines = null;
                document.documentElement.classList.remove('jf-outlined');
                old.classList.add('jf-gone');
                setTimeout(function () { old.remove(); }, 200);
            }
            return;
        }
        if (outlines) return;
        /* (A page that is there at once should not flicker) */
        if (!since) { since = Date.now(); setTimeout(outline, 130); return; }
        if (Date.now() - since < 120) return;
        outlines = el('div', 'jf-waiting padded-left padded-right');
        outlines.setAttribute('aria-hidden', 'true');
        var box = outlines.appendChild(el('div', 'itemsContainer vertical-wrap'));
        for (var i = 0; i < 28; i++) {
            var c = box.appendChild(el('div', 'card ' + shape));
            c.style.setProperty('--n', i);
            c.innerHTML = '<div class="cardBox cardBox-bottompadded"><div class="cardScalable"><div class="cardPadder cardPadder-' + shape.replace('Card', '') + '"></div></div><i></i></div>';
        }
        var bar = document.querySelector('header.MuiAppBar-root');
        outlines.style.top = (bar ? bar.getBoundingClientRect().bottom : 60) + 'px';
        document.body.appendChild(outlines);
        document.documentElement.classList.add('jf-outlined');
        setTimeout(function () { if (outlines && !waiting()) outline(); }, 4000);
    }

    /* ---------- 7. top bar ---------- */
    function navNames() {
        var links = document.querySelectorAll('header.MuiAppBar-root .MuiStack-root > a[href]:not([href="#/"])'), icons = {};
        var all = [].map.call(links, function (a) {
            var icon = a.querySelector('.MuiButton-startIcon'), path = icon && icon.querySelector('path');
            var name = [].filter.call(a.childNodes, function (n) { return n !== icon && !(n.classList && n.classList.contains('MuiTouchRipple-root')); })
                .map(function (n) { return n.textContent; }).join('').trim();
            var key = path ? path.getAttribute('d') : icon ? icon.textContent.trim() : '';
            /* A watchlist without an icon gets one (theme.css) */
            if (!key && /^(watch ?list|merkliste)$/i.test(name)) { key = 'watchlist'; if (a.dataset.jfKind !== key) a.dataset.jfKind = key; }
            icons[key] = (icons[key] || 0) + 1;
            return { a: a, name: name, key: key };
        });
        all.forEach(function (x) {
            if (x.a.dataset.jfName !== x.name) x.a.dataset.jfName = x.name;
            /* No icon, or the same as another library's: the name stays */
            x.a.toggleAttribute('data-jf-twin', !x.key || icons[x.key] > 1);
        });
    }

    /* ---------- 10. the home page stays empty ---------- */
    /* A TV has no console to look into: the reason stands on the screen, with the browser's version */
    var PATIENCE = 15e3, emptySince = 0, askedLibrary = false, firstError = '';
    window.addEventListener('error', function (e) { if (!firstError && e.message) firstError = e.message; });
    window.addEventListener('unhandledrejection', function (e) { if (!firstError) firstError = String(e.reason && e.reason.message || ''); });
    function why(a) {
        var stop = window.AbortController ? new AbortController() : null, timer = stop && setTimeout(function () { stop.abort(); }, 1e4);
        return fetch(a.getUrl('UserViews', { userId: a.getCurrentUserId() }), {
            headers: { Authorization: 'MediaBrowser Token="' + a.accessToken() + '"' }, signal: stop ? stop.signal : undefined
        }).then(function (r) {
            if (!r.ok) return 'The server answered with error ' + r.status + '.';
            return r.json().then(function (d) { return (d.Items || []).length ? 'The server answers, but the page did not show it.' + (firstError ? ' ' + firstError.slice(0, 140) : '') : ''; });
        }).catch(function (e) {
            return e && e.name === 'AbortError' ? 'The server did not answer within 10 seconds.' : 'The connection to the server failed.';
        }).then(function (text) { clearTimeout(timer); return text; });
    }
    function emptyHome() {
        var home = document.querySelector('.homePage:not(.hide), #indexPage:not(.hide)'), a = api(), old = document.querySelector('.jf-empty-home');
        if (!home || !a || document.hidden || /[?&]tab=[1-9]/.test(location.hash) || home.querySelector('.card')) {
            emptySince = 0;
            askedLibrary = false;
            if (old) old.remove();
            return;
        }
        if (!emptySince) emptySince = Date.now();
        if (askedLibrary || Date.now() - emptySince < PATIENCE) return;
        askedLibrary = true;
        why(a).then(function (text) {
            if (!text || !askedLibrary || home.querySelector('.card')) return;
            var box = el('div', 'jf-empty-home'), version = /Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent);
            box.setAttribute('role', 'status');
            box.appendChild(el('b', '', 'Your library didn\u2019t load'));
            box.appendChild(el('span', '', text));
            var again = box.appendChild(el('button', 'emby-button', 'Try again'));
            again.addEventListener('click', function () { location.reload(); });
            if (isTv()) box.appendChild(el('small', '', location.host + (version ? ' \u00b7 Chrome ' + version[1] : '') + ' \u00b7 ' + innerWidth + '\u00d7' + innerHeight));
            document.body.appendChild(box);
            /* The remote starts on the button: there is nothing else to press */
            if (isTv()) again.focus();
        });
    }
    setInterval(emptyHome, 1500);

    /* ---------- 11. TV apps keep their layout ---------- */
    /* Jellyfin Tweaks can save one layout for everybody and leaves TVs out by their name. Tanukifin asks for the TV layout but has
       no "TV" in its name: from its second start it would be a phone, without the remote. Other apps never ask for "tv" */
    (function () {
        var host = window.NativeShell && window.NativeShell.AppHost, rounds = 0;
        try { if (!host || !host.getDefaultLayout || host.getDefaultLayout() !== 'tv') return; } catch (e) { return; }
        var t = setInterval(function () {
            try { if (localStorage.getItem('layout') && localStorage.getItem('layout') !== 'tv') localStorage.removeItem('layout'); } catch (e) { /* storage blocked */ }
            if (++rounds > 120) clearInterval(t);
        }, 500);
    }());

    /* ---------- when ---------- */
    function look() {
        addAccents();
        markLeft();
        searchStart();
        glow();
        nowLine();
        navNames();
        letters();
        outline();
    }
    var timer = 0;
    function soon() {
        if (timer) return;
        timer = setTimeout(function () { timer = 0; look(); }, 250);
    }
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
    /* The cover changes without a new element */
    new MutationObserver(function (all) {
        if (all.some(function (m) { return m.target.matches('.nowPlayingPageImage, .nowPlayingImage'); })) soon();
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['src'] });
    document.addEventListener('viewshow', soon);
    window.addEventListener('hashchange', function () { since = 0; setTimeout(outline, 0); soon(); });
    soon();
}());
