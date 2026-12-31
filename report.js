/* =====================================================================================================================
   REPORT: "Something's wrong" on the page of a film or an episode. Looks are in theme.css, under the same name.
   Three choices. For "Won't play or stops" the server reads the file at several places, first where the person stopped,
   and says whether the file is damaged. Nothing is deleted or replaced: the server's owner finds the reports in
   Dashboard > Plugins > Quick Updates. A show's or season's page takes the episode that was watched last.
   Needs the add-on in quick-updates, from version 1.2 on. Without it nothing shows. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfReport) return;
    window.jfReport = true;

    var EN = {
        name: 'Something\u2019s wrong', close: 'Close',
        play: 'Won\u2019t play or stops', playMore: 'Checks the file right away',
        sound: 'No sound or wrong language', soundMore: 'Shows what this file has',
        other: 'Something else', otherMore: 'Wrong film, bad picture, subtitles',
        checking: 'Checking the file', checkingMore: 'This can take a minute. You can close this.',
        broken: 'This file is damaged', brokenMore: 'It isn\u2019t you. It\u2019s been passed on so it can be replaced.',
        fine: 'The file is fine', fineMore: 'Try a lower quality in the player, or reload the page. Your report is saved all the same.',
        unsure: 'Not clear yet', unsureMore: 'The check found no clear answer. It\u2019s been passed on.',
        noted: 'Passed on', notedMore: 'Somebody will have a look.',
        silent: 'This file has no sound', one: 'Only %s here', many: '%s', manyMore: 'You can switch in the player, with the sound tracks button. Your report is saved all the same.',
        unknown: 'unnamed sound', often: 'That\u2019s a lot of reports', oftenMore: 'Try again in an hour.',
        failed: 'That didn\u2019t work', failedMore: 'Check your connection and try again.'
    };
    var DE = {
        name: 'Etwas stimmt nicht', close: 'Schlie\u00dfen',
        play: 'Startet nicht oder bricht ab', playMore: 'Pr\u00fcft die Datei sofort',
        sound: 'Kein Ton oder falsche Sprache', soundMore: 'Zeigt, was diese Datei hat',
        other: 'Etwas anderes', otherMore: 'Falscher Film, schlechtes Bild, Untertitel',
        checking: 'Datei wird gepr\u00fcft', checkingMore: 'Das kann eine Minute dauern. Du kannst das Fenster schlie\u00dfen.',
        broken: 'Diese Datei ist besch\u00e4digt', brokenMore: 'Es liegt nicht an dir. Es ist gemeldet, damit sie ersetzt werden kann.',
        fine: 'Die Datei ist in Ordnung', fineMore: 'Versuch im Player eine niedrigere Qualit\u00e4t, oder lade die Seite neu. Deine Meldung ist trotzdem gespeichert.',
        unsure: 'Noch nicht klar', unsureMore: 'Die Pr\u00fcfung ergab nichts Eindeutiges. Es ist gemeldet.',
        noted: 'Gemeldet', notedMore: 'Jemand sieht es sich an.',
        silent: 'Diese Datei hat keinen Ton', one: 'Hier gibt es nur %s', many: '%s', manyMore: 'Du kannst im Player \u00fcber die Tonspuren wechseln. Deine Meldung ist trotzdem gespeichert.',
        unknown: 'Ton ohne Angabe', often: 'Das sind viele Meldungen', oftenMore: 'Versuch es in einer Stunde noch einmal.',
        failed: 'Das hat nicht geklappt', failedMore: 'Pr\u00fcf deine Verbindung und versuch es noch einmal.'
    };
    /* The older of the two codes some languages have: browsers only know the newer */
    var CODES = { ger: 'de', fre: 'fr', dut: 'nl', chi: 'zh', cze: 'cs', gre: 'el', per: 'fa', rum: 'ro', slo: 'sk', ice: 'is' };

    var root = document.documentElement, still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var turn = 0, box = null, on = {};              // on: user -> whether the add-on is there

    function lang() { return (root.lang || 'en').slice(0, 2) === 'de' ? 'de' : 'en'; }
    function t(key) { return (lang() === 'de' ? DE : EN)[key]; }
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        if (tag === 'button') e.type = 'button';
        return e;
    }
    function icon(name, more) {
        var i = el('span', 'material-icons ' + name + (more ? ' ' + more : ''));
        i.setAttribute('aria-hidden', 'true');
        return i;
    }
    function ask(path, body) {
        var a = window.ApiClient, o = { type: body ? 'POST' : 'GET', dataType: 'json', url: a.getUrl('QuickUpdates/Reports' + path) };
        if (body) { o.contentType = 'application/json'; o.data = JSON.stringify(body); }
        return a.ajax(o);
    }
    function there(user) {
        if (!on[user]) on[user] = ask('/On').then(function (r) { return !!(r && r.On); }, function (e) {
            if (!e || e.status !== 404) delete on[user];            // no answer: ask again on the next page
            return false;
        });
        return on[user];
    }
    function languages(codes) {
        var names;
        try { names = new Intl.DisplayNames([lang()], { type: 'language' }); } catch (e) { /* the codes then */ }
        var all = codes.map(function (c) {
            if (c === 'und') return t('unknown');
            try { return names.of(CODES[c] || c); } catch (e) { return c; }
        });
        try { return new Intl.ListFormat([lang()], { type: 'conjunction' }).format(all); } catch (e) { return all.join(', '); }
    }

    /* ---------- the window ---------- */
    function open(item, from) {
        if (box) return;
        var me = box = el('dialog', 'jf-report'), card = el('div', 'jf-report-card'), body = el('div', 'jf-report-body'), timer = 0;
        var head = el('header', 'jf-report-head'), words = el('div'), shut = el('button', 'jf-report-close');
        var title = el('h2', '', t('name'));
        title.id = 'jf-report-title';
        me.setAttribute('aria-labelledby', title.id);
        words.appendChild(title);
        words.appendChild(el('p', '', item.Type === 'Episode' ? item.SeriesName + '  S' + item.ParentIndexNumber + ':E' + item.IndexNumber + '  ' + item.Name : item.Name));
        shut.setAttribute('aria-label', t('close'));
        shut.appendChild(icon('close'));
        shut.addEventListener('click', close);
        head.appendChild(words);
        head.appendChild(shut);
        body.setAttribute('aria-live', 'polite');
        card.appendChild(head);
        card.appendChild(body);
        me.appendChild(card);

        /* "Back" on a phone closes the window, not the page: it has a place of its own in the history */
        var token = 'r' + Date.now();
        function close() {
            if (box !== me) return;
            if (history.state && history.state.jfReport === token) history.back();
            gone();
        }
        function gone() {
            if (box !== me) return;
            box = null;
            clearTimeout(timer);
            window.removeEventListener('popstate', gone);
            me.classList.remove('jf-on');
            setTimeout(function () {
                me.close();
                me.remove();
                if (from.isConnected) from.focus({ preventScroll: true });
            }, still.matches ? 0 : 260);
        }
        /* The new content fades in while the window takes its size */
        function show(part, focus) {
            var before = card.offsetHeight;
            body.textContent = '';
            body.appendChild(part);
            var after = card.offsetHeight;
            if (before && me.classList.contains('jf-on') && !still.matches && card.animate) {
                card.animate([{ height: before + 'px' }, { height: after + 'px' }], { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' });
                part.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
            }
            if (focus) focus.focus({ preventScroll: true });
        }
        function say(kind, symbol, big, small) {
            var part = el('div', 'jf-report-said jf-' + kind), mark = el('div', 'jf-report-mark'), done = el('button', 'jf-report-done', t('close'));
            mark.appendChild(icon(symbol));
            part.appendChild(mark);
            part.appendChild(el('h3', '', big));
            part.appendChild(el('p', '', small));
            done.addEventListener('click', close);
            part.appendChild(done);
            show(part, done);
        }
        function answer(kind, r) {
            if (box !== me) return;
            if (r.State === 'checking') {
                /* Three minutes at most: a check that takes longer is on the owner's list anyway */
                if (++tries > 100) return say('unsure', 'schedule', t('unsure'), t('unsureMore'));
                timer = setTimeout(function () {
                    ask('/' + r.Id).then(function (n) { misses = 0; answer(kind, n); }, function () { if (++misses < 5) answer(kind, r); else failed(); });
                }, 1800);
                return;
            }
            if (kind === 'sound') {
                var many = r.Sound.length > 1;
                if (!r.Sound.length) return say('broken', 'volume_off', t('silent'), t('brokenMore'));
                return say('noted', many ? 'audiotrack' : 'check', t(many ? 'many' : 'one').replace('%s', languages(r.Sound)), t(many ? 'manyMore' : 'notedMore'));
            }
            say(r.State, { broken: 'priority_high', fine: 'check', unsure: 'schedule', noted: 'check' }[r.State] || 'check', t(r.State) || t('noted'), t(r.State + 'More') || t('notedMore'));
        }
        function failed(e) {
            if (box !== me) return;
            if (e && e.status === 429) say('unsure', 'schedule', t('often'), t('oftenMore'));
            else say('unsure', 'error_outline', t('failed'), t('failedMore'));
        }
        var tries = 0, misses = 0;
        function send(kind) {
            if (kind === 'play') {
                var part = el('div', 'jf-report-said jf-checking'), mark = el('div', 'jf-report-mark');
                mark.appendChild(icon('search'));
                part.appendChild(mark);
                part.appendChild(el('h3', '', t('checking')));
                part.appendChild(el('p', '', t('checkingMore')));
                show(part, shut);
            }
            var began = Date.now();
            ask('', { Item: item.Id, Kind: kind }).then(function (r) {
                /* (An answer within a blink looks as if nothing had been done) */
                timer = setTimeout(function () { answer(kind, r); }, kind === 'play' ? Math.max(0, 1200 - (Date.now() - began)) : 0);
            }).catch(failed);
        }

        var list = el('div', 'jf-report-list');
        [['play', 'play_disabled'], ['sound', 'volume_off'], ['other', 'more_horiz']].forEach(function (k) {
            var b = el('button', 'jf-report-choice'), w = el('span');
            b.appendChild(icon(k[1]));
            w.appendChild(el('b', '', t(k[0])));
            w.appendChild(el('small', '', t(k[0] + 'More')));
            b.appendChild(w);
            b.addEventListener('click', function () {
                list.querySelectorAll('button').forEach(function (o) { o.disabled = true; });
                send(k[0]);
            });
            list.appendChild(b);
        });
        body.appendChild(list);

        me.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
        me.addEventListener('click', function (e) { if (e.target === me) close(); });
        /* Jellyfin listens to keys too: for remotes, and "back" would leave the page */
        me.addEventListener('keydown', function (e) {
            var k = e.key, way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[k];
            if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack' || k === 'Backspace' || e.keyCode === 461 || e.keyCode === 10009) { e.preventDefault(); close(); }
            else if (way) {
                var all = [].slice.call(me.querySelectorAll('button:not(:disabled)')), at = all.indexOf(document.activeElement);
                e.preventDefault();
                if (all.length) all[(at + way + all.length) % all.length].focus();
            }
            e.stopPropagation();
        });
        history.pushState(Object.assign({}, history.state, { jfReport: token }), '', location.href);
        window.addEventListener('popstate', gone);
        document.body.appendChild(me);
        me.showModal();
        list.firstChild.focus({ preventScroll: true });
        me.getBoundingClientRect();
        me.classList.add('jf-on');
    }

    /* ---------- the button ---------- */
    function put(page, item) {
        var row = page.querySelector('.mainDetailButtons'), old = row && row.querySelector('.jf-report-open');
        if (old) old.remove();
        if (row) row.classList.remove('jf-tight');
        if (!row || !item) return;
        /* (Jellyfin's own kind of button: remotes and the layouts treat it as one of the row) */
        var make = document.createElement('div');
        make.innerHTML = '<button is="emby-button" type="button" class="button-flat detailButton jf-report-open"></button>';
        var b = make.firstChild;
        b.title = t('name');
        b.setAttribute('aria-label', t('name'));
        var inside = el('div', 'detailButton-content');
        inside.appendChild(icon('flag', 'detailButton-icon'));
        b.appendChild(inside);
        b.addEventListener('click', function () { open(item, b); });
        row.appendChild(b);
        /* Plugins put buttons of theirs in the row, some later. On a small phone ours would stand alone in a second line */
        if (row.jfTight) row.jfTight.disconnect();
        if (!root.classList.contains('layout-mobile') || !window.ResizeObserver) return;
        row.jfTight = new ResizeObserver(function () {
            var before = [].filter.call(row.children, function (o) { return o !== b && o.offsetWidth && !o.classList.contains('btnPlay'); });
            if (before.length && before.some(function (o) { return b.offsetTop > o.offsetTop + 8; })) row.classList.add('jf-tight');
        });
        row.jfTight.observe(row);
    }
    /* Of a show or a season: the episode that was on last */
    function target(item, api, user) {
        if (item.Type === 'Movie' || item.Type === 'Episode') return Promise.resolve(item.LocationType === 'Virtual' ? null : item);
        if (item.Type !== 'Series' && item.Type !== 'Season') return Promise.resolve(null);
        return api.getItems(user, { ParentId: item.Id, Recursive: true, IncludeItemTypes: 'Episode', IsMissing: false, SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: 1, EnableTotalRecordCount: false }).then(function (r) {
            var e = r.Items[0], d = e && e.UserData;
            return d && (d.LastPlayedDate || d.Played || d.PlaybackPositionTicks > 0) ? e : null;
        });
    }
    document.addEventListener('viewshow', function (e) {
        var mine = ++turn, page = e.target, api = window.ApiClient;
        if (page.id !== 'itemDetailPage') return;
        var id = new URLSearchParams(location.hash.split('?')[1] || '').get('id'), user = api && api.getCurrentUserId();
        put(page, null);
        if (!id || !user) return;
        there(user).then(function (yes) {
            return yes && api.getItem(user, id).then(function (item) { return target(item, api, user); });
        }).then(function (item) { if (item && mine === turn) put(page, item); }).catch(function () { /* no button then */ });
    }, true);
}());
