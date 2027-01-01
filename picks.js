/* =====================================================================================================================
   PICKS: a few films for the week, on the home page above "Recently Added"
   Every Friday the add-on in quick-updates (from version 1.5.8) takes a list that somebody made by hand, and up to seven titles
   of it that are in the library, the same for everybody. This only shows them. The cards are made by one of Jellyfin's own rows,
   so they look and work like all others. The cross hides it until
   the next ones come. Without the add-on nothing shows. Looks are in theme.css, under the same name.
   Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfPicks) return;
    window.jfPicks = true;

    var LEAST = 3;                  // fewer are no choice
    var AGAIN = 10 * 60e3;          // the server is asked again after this, when the page is opened anew
    var EN = { week: 'This week\u2019s picks', next: 'New picks on %s', by: 'A list by %s', from: 'A list from %s', hide: 'Hide until %s', hid: 'Hidden until %s.', undo: 'Undo' };
    var DE = { week: 'Tipps der Woche', next: 'Neue Tipps am %s', by: 'Liste von %s', from: 'Liste von %s', hide: 'Bis %s ausblenden', hid: 'Bis %s ausgeblendet.', undo: 'Rückgängig' };

    var root = document.documentElement;
    var whose = '', week = null, items = [], at = 0, asking = false, never = false, html = '', place = '';

    function lang() { return (root.lang || 'en').slice(0, 2) === 'de' ? 'de' : 'en'; }
    function t(key, x) { return (lang() === 'de' ? DE : EN)[key].replace('%s', function () { return x; }); }
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function user() { var a = window.ApiClient; return a && a.getCurrentUserId && a.getCurrentUserId() || ''; }
    /* (Favorites are the home page's second tab) */
    function rows() { return !/[?&]tab=[1-9]/.test(location.hash) && document.querySelector('.page:not(.hide) .homeSectionsContainer'); }

    function read() {
        var a = window.ApiClient, u = user();
        asking = true;
        a.getJSON(a.getUrl('QuickUpdates/Picks')).then(function (w) {
            if (!w.On || w.Items.length < LEAST) return [w, []];
            return a.getItems(u, { Ids: w.Items.join(','), Fields: 'PrimaryImageAspectRatio,ProductionYear', EnableImageTypes: 'Primary,Backdrop,Thumb', ImageTypeLimit: 1 }).then(function (r) {
                /* (In the add-on's order, which is the list's) */
                return [w, w.Items.map(function (id) { return r.Items.filter(function (i) { return i.Id === id; })[0]; }).filter(Boolean)];
            });
        }).then(function (r) {
            asking = false;
            if (u !== user()) return;
            week = r[0];
            items = r[1];
            at = Date.now();
            html = '';
            soon();
        }, function (e) {
            asking = false;
            at = Date.now();
            /* No add-on, or an old one: not again until the next visit */
            if (e && e.status === 404) never = true;
        });
    }

    /* The colour all over a picture, from the code ("blurhash") that Jellyfin sends along: nothing is downloaded for it */
    function tint(item) {
        var all = item.ImageBlurHashes || {}, set = all.Backdrop || all.Primary || {}, hash = set[Object.keys(set)[0]], n = 0;
        if (!hash) return '';
        for (var i = 2; i < 6; i++) n = n * 83 + '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~'.indexOf(hash[i]);
        return [n >> 16 & 255, n >> 8 & 255, n & 255].join(', ');
    }

    /* A row with films as upright posters, which can make such cards; and the place above the first of them */
    function maker(box) {
        var all = [].filter.call(box.querySelectorAll('.itemsContainer'), function (i) { return i.getItemsHtml && !i.closest('.jf-picks') && i.querySelector('.card.overflowPortraitCard, .card.portraitCard'); });
        return all.filter(function (i) { return i.querySelector('.card[data-type="' + items[0].Type + '"]'); })[0] || all[0];
    }
    function spot(box) {
        var upright = box.querySelector(':scope > :not(.jf-picks) .card.overflowPortraitCard, :scope > :not(.jf-picks) .card.portraitCard');
        for (var c = upright; c && c.parentNode !== box; c = c.parentNode);
        if (c) place = (/\bsection\d+/.exec(c.className) || [''])[0];
        /* (Coming back, the rows are there before their posters) */
        return c || (place && box.querySelector(':scope > .' + place));
    }

    /* Closed: until the next ones come, for this person on this device. (The list may change before that, the day does not) */
    function shut() { try { return !!week && localStorage.getItem('jfPicksHidden.' + whose) === week.Next; } catch (e) { return false; } }
    function day() { return new Date(week.Next).toLocaleDateString(lang(), { weekday: 'long' }); }
    function close(s) {
        try { localStorage.setItem('jfPicksHidden.' + whose, week.Next); } catch (e) { return; }
        /* A line in its place for as long as the page is open, for a slip of the finger */
        var note = el('div', 'jf-picks jf-picks-hid'), undo = el('button', 'jf-picks-undo', t('undo'));
        note.setAttribute('role', 'status');
        undo.type = 'button';
        undo.addEventListener('click', function () {
            localStorage.removeItem('jfPicksHidden.' + whose);
            var back = build();
            note.replaceWith(back);
            back.querySelector('.jf-picks-shut').focus({ preventScroll: true });
        });
        note.appendChild(el('span', '', t('hid', day())));
        note.appendChild(undo);
        s.replaceWith(note);
        undo.focus({ preventScroll: true });
    }

    function build() {
        var de = lang() === 'de', name = de && week.NameDe || week.Name;
        var s = el('section', 'jf-picks'), head = el('div', 'jf-picks-head'), list, color = tint(items[0]), next = new Date(week.Next);
        s.setAttribute('aria-label', t('week') + ': ' + name);
        if (color) s.style.setProperty('--jf-picks', color);
        /* The picture of the first one that has any, faintly behind the words */
        var art = items.filter(function (i) { return i.BackdropImageTags && i.BackdropImageTags[0]; })[0];
        if (art) s.style.setProperty('--jf-picks-art', 'url("' + window.ApiClient.getScaledImageUrl(art.Id, { type: 'Backdrop', tag: art.BackdropImageTags[0], maxWidth: 960, quality: 80 }) + '")');
        head.appendChild(el('p', 'jf-picks-week', t('week')));
        head.appendChild(el('h2', name.length > 26 ? 'jf-long' : '', name));
        if (week.From || week.By) head.appendChild(el('p', 'jf-picks-line jf-picks-by', t(week.From ? 'from' : 'by', week.From || week.By)));
        if (next > Date.now()) head.appendChild(el('p', 'jf-picks-next', t('next', day())));
        list = el('div', 'jf-picks-list');
        list.innerHTML = '<div is="emby-scroller" class="emby-scroller" data-centerfocus="true"><div is="emby-itemscontainer" class="itemsContainer scrollSlider focuscontainer-x"></div></div>';
        var inner = s.appendChild(el('div', 'jf-picks-in'));
        inner.appendChild(head);
        inner.appendChild(list);
        if (next > Date.now()) {
            var x = el('button', 'jf-picks-shut'), sign = x.appendChild(el('span', 'material-icons close'));
            x.type = 'button';
            x.title = t('hide', day());
            x.setAttribute('aria-label', x.title);
            sign.setAttribute('aria-hidden', 'true');
            x.addEventListener('click', function () { close(s); });
            inner.appendChild(x);
            /* A remote control finds it on the way up: on its own Jellyfin jumps past it, to the row above */
            s.addEventListener('keydown', function (e) {
                if (e.key !== 'ArrowUp' || !root.classList.contains('layout-tv') || !e.target.closest('.card')) return;
                e.preventDefault();
                e.stopPropagation();
                x.focus({ preventScroll: true });
            });
        }
        fill(s);
        return s;
    }
    function fill(s) {
        var box = s.querySelector('.itemsContainer');
        box.innerHTML = html;
        /* (Jellyfin loads the pictures of its own rows only when they come near. These are few) */
        box.querySelectorAll('.cardImageContainer[data-src]').forEach(function (p) {
            p.style.backgroundImage = 'url("' + p.getAttribute('data-src') + '")';
            p.removeAttribute('data-src');
            p.classList.remove('lazy', 'lazy-hidden');
        });
        s.jfHtml = html;
    }

    function show() {
        var box = rows(), old = document.querySelector('.jf-picks');
        if (old && (!box || !box.contains(old) || !items.length || (shut() && !old.matches('.jf-picks-hid')))) { old.remove(); old = null; }
        if (!box || !items.length || shut()) return;
        var m = !html && maker(box);
        if (m) html = m.getItemsHtml(items);
        if (!html || (old && old.jfHtml === html)) return;
        var before = spot(box);
        if (old) { old.replaceWith(build()); return; }
        if (before) before.before(build());
    }

    var timer = 0;
    function look() {
        timer = 0;
        var u = user();
        if (u !== whose) { whose = u; week = null; items = []; html = place = ''; at = 0; never = false; }
        if (!u) { show(); return; }
        if (!never && !asking && rows() && (!at || (opened && (Date.now() - at > AGAIN)))) { opened = false; read(); }
        show();
    }
    /* What was watched meanwhile has its mark on the way back */
    var opened = false;
    function soon() { if (!timer) timer = setTimeout(look, 60); }
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', function () { opened = true; soon(); });
    document.addEventListener('viewshow', function () { opened = true; soon(); });
    soon();
}());
