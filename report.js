/* =====================================================================================================================
   REPORT: "Report a problem" on the page of a film or an episode. Looks are in theme.css, under the same name.
   - "It won't play": the server reads the file at several places. If it is damaged, another version is looked for at once.
   - "Wrong language or no sound": plays the right track if the file has it, else looks for a version that does.
   - "Something else": goes to the server's owner (Dashboard > Quick Updates), who can have another version found there.
   The old file stays until the new one is there. The window can be closed meanwhile: the button pulses, and opening it
   shows how far it is. Administrators get a note when a report waits for them.
   A show's or season's page takes the episode that was watched last.
   Needs the add-on in quick-updates, from version 1.3 on. Without it nothing shows. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfReport) return;
    window.jfReport = true;

    var EN = {
        name: 'Report a problem', close: 'Close',
        play: 'It won\u2019t play', playMore: 'Or it freezes or stops partway',
        sound: 'Wrong language or no sound', soundMore: 'Pick the language you want',
        other: 'Something else', otherMore: 'Wrong film, bad picture, subtitles',
        checking: 'Checking the file', checkingMore: 'This takes up to a minute.',
        fine: 'The file looks fine', fineMore: 'It\u2019s probably the connection or this device. Try a lower quality in the player\u2019s settings.',
        still: 'It still won\u2019t play',
        sent: 'Sent', sentMore: 'The person who runs this server will take a look.',
        broken: 'The file is damaged', unsure: 'Couldn\u2019t find the cause',
        which: 'Which language do you want?', has: 'In this file. Starts right away', hasNot: 'Not in this file. Finds a version that has it', cannot: 'Not in this file. Asks for it',
        wrong: 'The %s track is wrong or silent',
        searching: 'Looking for another version', searchingIn: 'Looking for a version in %s', searchingMore: 'You can close this. It carries on by itself.',
        loading: 'Downloading it now', landing: 'Almost there', landingMore: 'It\u2019s being added to the library.',
        done: 'Ready to watch', doneMore: 'The new version is here.', doneIn: 'It\u2019s here in %s.', watch: 'Play',
        none: 'No other version right now', noneIn: 'Couldn\u2019t find it in %s', stuck: 'That got stuck',
        often: 'That\u2019s enough for now', oftenMore: 'You\u2019ve reported a lot. Try again later.', title: 'Already replaced a few times',
        failed: 'That didn\u2019t work', failedMore: 'Check your connection and try again.',
        waits: '1 report needs you', wait: '%s reports need you'
    };
    var DE = {
        name: 'Problem melden', close: 'Schlie\u00dfen',
        play: 'Es l\u00e4uft nicht', playMore: 'Oder es h\u00e4ngt oder bricht ab',
        sound: 'Falsche Sprache oder kein Ton', soundMore: 'W\u00e4hl die Sprache, die du willst',
        other: 'Etwas anderes', otherMore: 'Falscher Film, schlechtes Bild, Untertitel',
        checking: 'Datei wird gepr\u00fcft', checkingMore: 'Das dauert bis zu einer Minute.',
        fine: 'Die Datei sieht gut aus', fineMore: 'Wahrscheinlich liegt es an der Verbindung oder am Ger\u00e4t. Versuch im Player eine niedrigere Qualit\u00e4t.',
        still: 'Es l\u00e4uft immer noch nicht',
        sent: 'Abgeschickt', sentMore: 'Wer diesen Server betreibt, sieht es sich an.',
        broken: 'Die Datei ist besch\u00e4digt', unsure: 'Ursache nicht gefunden',
        which: 'Welche Sprache willst du?', has: 'In dieser Datei. Startet sofort', hasNot: 'Nicht in dieser Datei. Sucht eine passende Version', cannot: 'Nicht in dieser Datei. Fragt danach',
        wrong: 'Die Tonspur %s ist falsch oder stumm',
        searching: 'Andere Version wird gesucht', searchingIn: 'Version auf %s wird gesucht', searchingMore: 'Du kannst das Fenster schlie\u00dfen. Es l\u00e4uft von selbst weiter.',
        loading: 'Wird heruntergeladen', landing: 'Gleich fertig', landingMore: 'Kommt gerade in die Bibliothek.',
        done: 'Bereit', doneMore: 'Die neue Version ist da.', doneIn: 'Jetzt auf %s.', watch: 'Abspielen',
        none: 'Gerade keine andere Version', noneIn: 'Auf %s nichts gefunden', stuck: 'Das ist h\u00e4ngen geblieben',
        often: 'Genug f\u00fcr jetzt', oftenMore: 'Du hast schon viel gemeldet. Versuch es sp\u00e4ter noch einmal.', title: 'Schon ein paar Mal ersetzt',
        failed: 'Das hat nicht geklappt', failedMore: 'Pr\u00fcf deine Verbindung und versuch es noch einmal.',
        waits: '1 Meldung wartet auf dich', wait: '%s Meldungen warten auf dich'
    };

    var root = document.documentElement, still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var turn = 0, box = null, on = {};              // on: user -> whether the add-on is there

    function lang() { return (root.lang || 'en').slice(0, 2) === 'de' ? 'de' : 'en'; }
    function t(key, name) { return (lang() === 'de' ? DE : EN)[key].replace('%s', name); }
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
    /* A language as Sonarr and Radarr call it, in the page's language */
    function called(name, code) {
        try { return (code && new Intl.DisplayNames([lang()], { type: 'language' }).of(code)) || name; } catch (e) { return name; }
    }
    function going(r) { return !!(r && r.Swap && /^(searching|loading|landing)$/.test(r.Swap.State)); }

    /* Plays a title from its own page, as a press of Play there does. track: the number of the sound track */
    function play(id, track) {
        var page = function () { return document.querySelector('#itemDetailPage:not(.hide)'); }, began = Date.now();
        if (new URLSearchParams(location.hash.split('?')[1] || '').get('id') !== id) location.hash = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId();
        (function wait() {
            if (Date.now() - began > 12000) return;
            var p = page(), whose = p && p.querySelector('.mainDetailButtons .btnUserRating');
            var b = whose && whose.dataset.id === id && [].find.call(p.querySelectorAll('.mainDetailButtons .btnPlay'), function (x) { return x.offsetWidth; });
            if (!b) return setTimeout(wait, 80);
            var s = p.querySelector('.selectAudio');
            if (s && track !== null && track !== undefined) {
                /* (Right after a swap under the same name the page still has the old file's tracks) */
                if (![].some.call(s.options, function (o) { return o.value === String(track); })) s.add(new Option('', track));
                s.value = track;
                s.dispatchEvent(new Event('change', { bubbles: true }));
            }
            b.click();
        }());
    }

    /* ---------- the window ---------- */
    function open(item, from, now) {
        if (box) return;
        var me = box = el('dialog', 'jf-report'), card = el('div', 'jf-report-card'), body = el('div', 'jf-report-body'), timer = 0, after = null, kind = '', moving = null, tries = 0, misses = 0;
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
                if (after) after();
                else if (from.isConnected) from.focus({ preventScroll: true });
            }, still.matches ? 0 : 260);
        }
        /* The new content fades in while the window takes its size */
        function show(part, focus) {
            var before = card.offsetHeight;
            moving = null;
            body.textContent = '';
            body.appendChild(part);
            var to = card.offsetHeight;
            if (before && me.classList.contains('jf-on') && !still.matches && card.animate) {
                card.animate([{ height: before + 'px' }, { height: to + 'px' }], { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' });
                part.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
            }
            if (focus) focus.focus({ preventScroll: true });
        }
        function mark(symbol) {
            var m = el('div', 'jf-report-mark');
            m.appendChild(icon(symbol));
            return m;
        }
        function button(text, act, more) {
            var b = el('button', 'jf-report-done' + (more || ''), text);
            b.addEventListener('click', act);
            return b;
        }
        function say(look, symbol, big, small, first, second) {
            var part = el('div', 'jf-report-said jf-' + look), main = first || button(t('close'), close);
            part.appendChild(mark(symbol));
            part.appendChild(el('h3', '', big));
            part.appendChild(el('p', '', small));
            part.appendChild(main);
            if (second) part.appendChild(second);
            show(part, main);
        }
        /* One picture from the search to the last percent: only what changes moves */
        function move(look, big, small, done) {
            if (!moving) {
                var part = el('div', 'jf-report-said jf-moving'), m = mark('search');
                m.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30.5"/><circle cx="32" cy="32" r="30.5" pathLength="100"/></svg><b></b>');
                part.appendChild(m);
                part.appendChild(el('h3'));
                part.appendChild(el('p'));
                show(part, shut);
                moving = part;
            }
            [['h3', big], ['p', small]].forEach(function (w) {
                var e = moving.querySelector(w[0]);
                if (e.textContent === w[1]) return;
                var fresh = e.textContent;
                e.textContent = w[1];
                if (fresh && !still.matches) e.animate([{ opacity: 0, transform: 'translateY(5px)' }, {}], { duration: 360, easing: 'ease-out' });
            });
            moving.dataset.look = look;
            moving.querySelector('b').textContent = look === 'loading' ? Math.round(done) + '%' : '';
            moving.querySelector('.material-icons').className = 'material-icons ' + (look === 'landing' ? 'video_library' : 'search');
            moving.style.setProperty('--done', look === 'landing' ? 100 : Math.max(2, done || 0));
        }

        function again(r, wait) {
            timer = setTimeout(function () {
                ask('/' + r.Id).then(function (n) { misses = 0; answer(n); }, function () { if (++misses < 8) again(r, 3000); else failed(); });
            }, wait);
        }
        function answer(r) {
            if (box !== me) return;
            r.Choices = r.Choices || [];            // (an add-on before 1.3 only takes reports)
            var s = r.Swap, want = s && s.Want && (r.Choices.find(function (c) { return c.Name === s.Want; }) || { Name: s.Want, Code: '' });
            want = want && called(want.Name, want.Code);
            if (going(r)) {
                busy(from, true);
                move(s.State, s.State === 'searching' ? (want ? t('searchingIn', want) : t('searching')) : t(s.State), t(s.State === 'landing' ? 'landingMore' : 'searchingMore'), s.Progress);
                return again(r, 1800);
            }
            busy(from, false);
            if (s && s.State === 'done') {
                /* The page below is the old file's: the new one has its own */
                var id = s.New || item.Id, next = function () { if (id !== item.Id) location.hash = '#/details?id=' + id + '&serverId=' + window.ApiClient.serverId(); };
                after = next;
                return say('fine', 'check', t('done'), want ? t('doneIn', want) : t('doneMore'), button(t('watch'), function () { after = function () { play(id, s.Track); }; close(); }, ' jf-main'));
            }
            if (s) return say('unsure', s.State === 'none' ? 'search_off' : 'schedule', s.State !== 'none' ? t('stuck') : want ? t('noneIn', want) : t('none'), t('sentMore'));
            if (r.State === 'checking') {
                /* Three minutes at most: a check that takes longer is on the owner's list anyway */
                if (++tries > 100) return say('unsure', 'schedule', t('unsure'), t('sentMore'));
                move('checking', t('checking'), t('checkingMore'));
                return again(r, 1800);
            }
            if (r.State === 'insisted' || r.State === 'noted') return kind === 'sound' && r.State === 'noted' && r.Choices.length ? choose(r) : say('fine', 'check', t('sent'), t('sentMore'));
            if (r.State === 'fine') return say('fine', 'check', t('fine'), t('fineMore'), null, button(t('still'), function () { insist(r); }, ' jf-quiet'));
            say(r.State, r.State === 'broken' ? 'priority_high' : 'schedule', t(r.State), t('sentMore'));
        }
        function insist(r) { lock(); ask('/' + r.Id + '/Insist', {}).then(answer).catch(failed); }
        function swap(r, name) { lock(); ask('/' + r.Id + '/Swap', { Language: name }).then(answer).catch(failed); }
        function lock() { body.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); }
        function choice(symbol, big, small, act) {
            var b = el('button', 'jf-report-choice'), w = el('span');
            b.appendChild(icon(symbol));
            w.appendChild(el('b', '', big));
            w.appendChild(el('small', '', small));
            b.appendChild(w);
            b.addEventListener('click', act);
            return b;
        }
        /* The languages: what the file has starts at once, for the rest a version is found */
        function choose(r) {
            var part = el('div', 'jf-report-list');
            part.appendChild(el('h3', '', t('which')));
            r.Choices.forEach(function (c) {
                part.appendChild(c.Has
                    ? choice('play_arrow', called(c.Name, c.Code), t('has'), function () { after = function () { play(item.Id, c.Index); }; close(); })
                    : choice(r.Can ? 'search' : 'flag', called(c.Name, c.Code), t(r.Can ? 'hasNot' : 'cannot'), function () { if (r.Can) swap(r, c.Name); else insist(r); }));
            });
            r.Choices.forEach(function (c) {
                if (c.Has && c.Own) part.appendChild(button(t('wrong', called(c.Name, c.Code)), function () { if (r.Can) swap(r, c.Name); else insist(r); }, ' jf-quiet'));
            });
            show(part, part.querySelector('button'));
        }
        function failed(e) {
            if (box !== me) return;
            if (e && e.status === 409) return say('fine', 'check', t('sent'), t('sentMore'));
            if (!e || e.status !== 429) return say('unsure', 'error_outline', t('failed'), t('failedMore'));
            /* (Which of the limits it was is in the answer) */
            Promise.resolve(e.json ? e.json() : {}).catch(function () { return {}; }).then(function (x) {
                if (box === me) say('unsure', 'schedule', t(x && x.Reason === 'title' ? 'title' : 'often'), t(x && x.Reason === 'title' ? 'sentMore' : 'oftenMore'));
            });
        }
        function send(k) {
            kind = k;
            lock();
            if (k === 'play') move('checking', t('checking'), t('checkingMore'));
            var began = Date.now();
            ask('', { Item: item.Id, Kind: k }).then(function (r) {
                /* (An answer within a blink looks as if nothing had been done) */
                timer = setTimeout(function () { answer(r); }, k === 'play' ? Math.max(0, 1200 - (Date.now() - began)) : 0);
            }).catch(failed);
        }

        if (now) answer(now);
        else {
            var list = el('div', 'jf-report-list');
            [['play', 'play_disabled'], ['sound', 'record_voice_over'], ['other', 'more_horiz']].forEach(function (k) {
                list.appendChild(choice(k[1], t(k[0]), t(k[0] + 'More'), function () { send(k[0]); }));
            });
            body.appendChild(list);
        }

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
        (body.querySelector('button') || shut).focus({ preventScroll: true });
        me.getBoundingClientRect();
        me.classList.add('jf-on');
    }

    /* ---------- the button ---------- */
    function busy(b, yes) { b.classList.toggle('jf-busy', yes); }
    function put(page, item, now) {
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
        busy(b, going(now));
        b.addEventListener('click', function () {
            if (!b.classList.contains('jf-busy')) return open(item, b);
            /* Another version is on its way: how far is it? */
            ask('/For/' + item.Id).then(function (r) { open(item, b, going(r) ? r : null); }, function () { open(item, b); });
        });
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
        }).then(function (item) {
            return item && ask('/For/' + item.Id).catch(function () { return null; }).then(function (now) { if (mine === turn) put(page, item, now); });
        }).catch(function () { /* no button then */ });
    }, true);

    /* ---------- for administrators: a note on the home page when a report waits for them ---------- */
    var SEEN = 'jfReportSeen', note = null;
    function tell(all) {
        if (note) note.remove();
        var b = note = el('div', 'jf-report-note'), a = el('button', '', all.length === 1 ? t('waits') : t('wait', all.length)), x = el('button', 'jf-report-close');
        a.insertBefore(icon('flag'), a.firstChild);
        a.appendChild(el('small', '', all[0].Title));
        x.setAttribute('aria-label', t('close'));
        x.appendChild(icon('close'));
        function off() {
            localStorage.setItem(SEEN, all.map(function (r) { return r.Id + r.At; }).join());
            b.classList.remove('jf-on');
            setTimeout(function () { b.remove(); }, 400);
            if (note === b) note = null;
        }
        a.addEventListener('click', function () { off(); location.hash = '#/configurationpage?name=Quick%20Updates'; });
        x.addEventListener('click', off);
        b.setAttribute('role', 'status');
        b.appendChild(a);
        b.appendChild(x);
        document.body.appendChild(b);
        b.getBoundingClientRect();
        b.classList.add('jf-on');
    }
    document.addEventListener('viewshow', function (e) {
        var api = window.ApiClient, user = api && api.getCurrentUserId();
        if (note && !note.contains(document.activeElement)) { note.remove(); note = null; }
        if (!user || !e.target.classList.contains('homePage') || root.classList.contains('layout-tv')) return;
        there(user).then(function (yes) { return yes && api.getCurrentUser(); }).then(function (u) {
            return u && u.Policy && u.Policy.IsAdministrator && ask('/Waiting');
        }).then(function (all) {
            /* Once for each report: what was closed stays closed until there is a new one */
            var seen = localStorage.getItem(SEEN) || '';
            if (all && all.some(function (r) { return seen.indexOf(r.Id + r.At) < 0; }) && e.target.isConnected && !e.target.classList.contains('hide')) tell(all);
        }).catch(function () { /* no note then */ });
    }, true);
}());
