/* =====================================================================================================================
   INVITE: "Invite a friend" as a slim strip between the rows of the home page while there are invites left or links
   nobody has used yet, and always as "Invites" in the menu behind your picture. The window also has the invites that were sent: see
   a link again, copy it, note who it is for, cancel it. Looks are in theme.css, under the same name; the window is the one of REPORT.
   It makes a link that works once. The friend opens it, picks a name and a password, and has an account that sees what yours
   sees. Everybody has a few (three, unless the add-on's settings say otherwise), administrators as many as they like.
   The links, the limits and the page behind a link are in the add-on in quick-updates, from version 1.5 on. Without it nothing
   shows. Not on TVs, where a link can't be sent to anybody. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfInvite) return;
    window.jfInvite = true;
    var BASE = document.currentScript.src.replace(/[^/]*$/, '');

    var EN = {
        name: 'Invite a friend', menu: 'Invites', mine: 'Your invites', hide: 'Hide this', hid: 'Hidden. You can still find it in your profile menu.', close: 'Close',
        left: '%s invites left', left1: '1 invite left', left0: 'No invites left', leftAll: 'Unlimited invites',
        warm: 'Feel free to invite people you trust', warmer: 'Friends, family, anyone you trust. You don\u2019t need to ask first.',
        about: 'Your friend picks their own name and password. The link works once and expires after %s days.', about1: 'Your friend picks their own name and password. The link works once and expires after a day.',
        none: 'You get an invite back if you cancel a link or it expires.',
        second: 'Include %s titles', anime: 'Include anime', also: 'Includes %s.',
        make: 'Create a link', copy: 'Copy link', copied: 'Copied', share: 'Share', cancel: 'Cancel link', again: 'Create another link',
        send: 'Send this link to your friend', text: 'Here\u2019s your invite to watch films and shows with me.', home: 'This link only works on your home network.',
        back: 'Back to your invites', who: 'Who is it for?', note: 'Optional. Only you can see this.', sure: 'It\u2019ll stop working, even if you\u2019ve already sent it.', ask: 'Cancel this link?', askFor: 'Cancel the link for %s?', keep: 'Keep link', sent: '%s unused links', sent1: '1 unused link',
        open: 'Unused link', unused: 'Not used yet', days: 'Expires in %s days', day: 'Expires in less than a day', joined: 'Joined %s',
        failed: 'That didn\u2019t work. Try again in a moment.'
    };
    var DE = {
        name: 'Freunde einladen', menu: 'Einladungen', mine: 'Deine Einladungen', hide: 'Ausblenden', hid: 'Ausgeblendet. Du findest es weiterhin in deinem Profilmen\u00fc.', close: 'Schlie\u00dfen',
        left: 'Noch %s Einladungen', left1: 'Noch 1 Einladung', left0: 'Keine Einladungen mehr', leftAll: 'Unbegrenzt viele Einladungen',
        warm: 'Lad gern Leute ein, denen du vertraust', warmer: 'Freunde, Familie, alle, denen du vertraust. Du musst nicht vorher fragen.',
        about: 'Dein Kontakt w\u00e4hlt Name und Passwort selbst. Der Link gilt einmal und l\u00e4uft nach %s Tagen ab.', about1: 'Dein Kontakt w\u00e4hlt Name und Passwort selbst. Der Link gilt einmal und l\u00e4uft nach einem Tag ab.',
        none: 'Du bekommst eine Einladung zur\u00fcck, wenn du einen Link stornierst oder er abl\u00e4uft.',
        second: 'Mit Titeln auf %s', anime: 'Mit Anime', also: 'Enth\u00e4lt %s.',
        make: 'Link erstellen', copy: 'Link kopieren', copied: 'Kopiert', share: 'Teilen', cancel: 'Link stornieren', again: 'Noch einen Link erstellen',
        send: 'Schick diesen Link deinem Kontakt', text: 'Hier ist deine Einladung, mit mir Filme und Serien zu schauen.', home: 'Dieser Link funktioniert nur in deinem Heimnetz.',
        back: 'Zur\u00fcck zu deinen Einladungen', who: 'F\u00fcr wen ist er?', note: 'Optional. Nur du siehst das.', sure: 'Er funktioniert dann nicht mehr, auch wenn du ihn schon verschickt hast.', ask: 'Diesen Link stornieren?', askFor: 'Link f\u00fcr %s stornieren?', keep: 'Link behalten', sent: '%s unbenutzte Links', sent1: '1 unbenutzter Link',
        open: 'Unbenutzter Link', unused: 'Noch nicht benutzt', days: 'L\u00e4uft in %s Tagen ab', day: 'L\u00e4uft in weniger als einem Tag ab', joined: 'Dabei seit %s',
        failed: 'Das hat nicht geklappt. Versuch es gleich noch einmal.'
    };

    var root = document.documentElement, still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var box = null, whose = '', mine = null, asking = false;              // mine: what the add-on says about this person's invites

    function lang() { return (root.lang || 'en').slice(0, 2) === 'de' ? 'de' : 'en'; }
    function t(key, x) { return (lang() === 'de' ? DE : EN)[key].replace('%s', function () { return x; }); }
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
    function user() { var a = window.ApiClient; return a && a.getCurrentUserId && a.getCurrentUserId() || ''; }
    function ask(type, path, body) {
        var a = window.ApiClient, o = { type: type, url: a.getUrl('QuickUpdates/Invites' + path) };
        if (type !== 'DELETE') o.dataType = 'json';
        if (body) { o.contentType = 'application/json'; o.data = JSON.stringify(body); }
        return a.ajax(o);
    }
    function read() {
        var u = user();
        return ask('GET', '').then(function (r) { if (u === user()) mine = r; return r; });
    }
    /* Somebody with places, or with friends here from when they had some */
    function may() { return !!mine && (mine.Places !== 0 || mine.List.length > 0); }

    function left() { return mine.Left < 0 ? t('leftAll') : mine.Left === 1 ? t('left1') : mine.Left ? t('left', mine.Left) : t('left0'); }

    /* Links that nobody has used yet */
    function sent() { return mine.List.filter(function (i) { return !i.Joined; }).length; }

    /* ---------- the link ---------- */
    function address() { return mine.Address || window.ApiClient.serverAddress().replace(/\/+$/, ''); }
    function link(i) { return address() + '/Join/' + i.Code; }
    function atHome() {
        var h = '';
        try { h = new URL(address()).hostname; } catch (e) { return false; }
        return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[(::1|f[cde]))/.test(h) || /\.(local|lan|home|internal)$/.test(h) || (h.indexOf('.') < 0 && h.indexOf(':') < 0);
    }
    function copy(text, field) {
        if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
        /* (Without https there is no clipboard for scripts, only this old way) */
        field.focus();
        field.select();
        return document.execCommand('copy') ? Promise.resolve() : Promise.reject();
    }

    /* ---------- the window ---------- */
    function open(from) {
        if (box || !mine) return;
        var me = box = el('dialog', 'jf-report jf-invite'), card = el('div', 'jf-report-card'), body = el('div', 'jf-report-body'), fresh = null, sure = false, both = mine.SecondFirst, anime = false;
        var head = card.appendChild(el('header', 'jf-report-head')), words = head.appendChild(el('div')), shut = head.appendChild(el('button', 'jf-report-close'));
        var title = words.appendChild(el('h2', '', t('name'))), count = words.appendChild(el('p'));
        title.id = 'jf-invite-title';
        me.setAttribute('aria-labelledby', title.id);
        count.setAttribute('role', 'status');
        shut.setAttribute('aria-label', t('close'));
        shut.appendChild(icon('close'));
        shut.addEventListener('click', close);
        card.appendChild(body);
        me.appendChild(card);

        /* "Back" on a phone closes the window, not the page: it has a place of its own in the history */
        var token = 'i' + Date.now();
        function close() {
            if (box !== me) return;
            if (history.state && history.state.jfInvite === token) history.back();
            gone();
        }
        function gone() {
            if (box !== me) return;
            keep();
            box = null;
            window.removeEventListener('popstate', gone);
            me.classList.remove('jf-on');
            setTimeout(function () {
                me.close();
                me.remove();
                if (from && from.isConnected) from.focus({ preventScroll: true });
            }, still.matches ? 0 : 260);
            strip();
        }
        function action(text, act, more) {
            var b = el('button', 'jf-report-done' + (more || ''), text);
            b.addEventListener('click', act);
            return b;
        }
        function wrong() {
            if (box !== me) return;
            var p = body.querySelector('.jf-invite-wrong') || body.appendChild(el('p', 'jf-invite-note jf-invite-wrong'));
            p.setAttribute('role', 'alert');
            p.textContent = t('failed');
            body.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
        }
        function lock() { body.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); }

        /* Who the link is for. Kept when the field is left, and with everything else that leaves it */
        function keep() {
            var f = body.querySelector('.jf-invite-who'), i = fresh, name = f && f.value.trim();
            if (!f || !i || name === i.For) return;
            i.For = name;
            mine.List.forEach(function (x) { if (x.Id === i.Id) x.For = name; });
            ask('PUT', '/' + i.Id, { For: name }).catch(wrong);
        }
        function pick(i, cancel, focus) {
            keep();
            fresh = i;
            sure = cancel;
            draw(focus);
            card.scrollTop = body.scrollTop = 0;
        }
        /* "Cancel link" asks once more: it may have been sent already */
        function showSure() {
            var part = el('div', 'jf-invite-new'), row = el('div', 'jf-invite-do');
            part.appendChild(el('h3', 'jf-invite-for', fresh.For ? t('askFor', fresh.For) : t('ask')));
            part.appendChild(el('p', 'jf-invite-note', t('sure')));
            row.appendChild(action(t('keep'), function () { pick(fresh, false, '.jf-main'); }));
            row.appendChild(action(t('cancel'), function () {
                lock();
                ask('DELETE', '/' + fresh.Id).then(read, function (e) { if (e && e.status === 404) return read(); throw e; }).then(function () { pick(null, false); }).catch(wrong);
            }, ' jf-main'));
            part.appendChild(row);
            return part;
        }
        /* The link itself: shown after it was made, and again when it is picked from the list */
        function showLink() {
            var part = el('div', 'jf-invite-new'), field = el('input', 'jf-invite-link'), row = el('div', 'jf-invite-do');
            field.readOnly = true;
            field.value = link(fresh);
            field.setAttribute('aria-label', t('send'));
            field.addEventListener('focus', function () { field.select(); });
            part.appendChild(el('p', 'jf-invite-note', t('send')));
            part.appendChild(field);
            var c = action(t('copy'), function () {
                copy(field.value, field).then(function () {
                    c.textContent = t('copied');
                    setTimeout(function () { c.textContent = t('copy'); }, 2200);
                }, function () { field.focus(); });
            }, ' jf-main');
            c.setAttribute('aria-live', 'polite');
            row.appendChild(c);
            if (navigator.share) row.appendChild(action(t('share'), function () {
                navigator.share({ title: t('name'), text: t('text'), url: field.value }).catch(function () { /* closed again */ });
            }));
            part.appendChild(row);
            var also = [fresh.Second && mine.Second && (lang() === 'de' ? 'Titel auf ' + second() : second() + ' titles'), fresh.Anime && (lang() === 'de' ? 'Anime' : 'anime')].filter(Boolean);
            if (also.length) part.appendChild(el('p', 'jf-invite-note jf-invite-also', t('also', also.join(lang() === 'de' ? ' und ' : ' and '))));
            if (atHome()) part.appendChild(el('p', 'jf-invite-note jf-invite-wrong', t('home')));
            /* (An add-on before 1.5.2 can't keep it) */
            if (fresh.For !== undefined) {
                var who = part.appendChild(el('label', 'jf-invite-name')), name;
                who.appendChild(el('span', '', t('who')));
                name = who.appendChild(el('input', 'jf-invite-link jf-invite-who'));
                name.maxLength = 40;
                name.autocomplete = 'off';
                name.placeholder = t('note');
                name.value = fresh.For;
                name.addEventListener('change', keep);
                name.addEventListener('keydown', function (e) { if (e.key === 'Enter') name.blur(); });
            }
            var last = part.appendChild(el('div', 'jf-invite-do'));
            last.appendChild(action(t(mine.Left !== 0 ? 'again' : 'back'), function () { pick(null, false, '.jf-main'); }, ' jf-quiet'));
            last.appendChild(action(t('cancel'), function () { pick(fresh, true); }, ' jf-quiet'));
            return part;
        }
        function second() { return lang() === 'de' && mine.Second === 'German' ? 'Deutsch' : mine.Second; }
        function choice(text, on, act) {
            var s = el('button', 'jf-invite-both');
            s.setAttribute('role', 'switch');
            s.setAttribute('aria-checked', String(on));
            s.appendChild(el('span', '', text));
            s.appendChild(el('i'));
            s.addEventListener('click', function () { on = !on; s.setAttribute('aria-checked', String(on)); act(on); });
            return s;
        }
        function showMake() {
            var part = el('div', 'jf-invite-new');
            if (mine.Left !== 0) part.appendChild(el('p', 'jf-invite-warm', t('warmer')));
            part.appendChild(el('p', 'jf-invite-note', mine.Left === 0 ? t('none') : mine.Days === 1 ? t('about1') : t('about', mine.Days)));
            if (mine.Left === 0) return part;
            /* (Only for what this person sees too) */
            if (mine.Second) part.appendChild(choice(t('second', second()), both, function (on) { both = on; }));
            if (mine.Anime) part.appendChild(choice(t('anime'), anime, function (on) { anime = on; }));
            part.appendChild(action(t('make'), function () {
                lock();
                ask('POST', '', { Second: !!(mine.Second && both), Anime: !!(mine.Anime && anime) }).then(function (i) {
                    return read().then(function () { fresh = i; anime = false; draw('.jf-main'); });
                }).catch(function (e) {
                    /* (Used up meanwhile, in another window) */
                    if (e && e.status === 409) read().then(function () { draw(); }, wrong); else wrong();
                });
            }, ' jf-main'));
            return part;
        }
        function showList() {
            var part = el('div', 'jf-invite-list');
            if (fresh || mine.Left !== 0) part.appendChild(el('h3', '', t('mine')));
            mine.List.forEach(function (i) {
                var row = part.appendChild(el('div', 'jf-invite-row')), see = row.appendChild(el(i.Joined ? 'div' : 'button', 'jf-invite-see')), w, more;
                see.appendChild(icon(i.Joined ? 'person' : 'link'));
                if (i.Joined) more = t('joined', new Date(i.Joined).toLocaleDateString(lang(), { day: 'numeric', month: 'long', year: 'numeric' }));
                else {
                    var d = Math.round((new Date(i.Ends) - Date.now()) / 864e5);
                    more = d > 1 ? t('days', d) : t('day');
                }
                if (i.For && i.For !== i.Name) more = (i.Joined ? i.For : t('unused')) + ' \u00b7 ' + more;
                w = see.appendChild(el('span'));
                w.appendChild(el('b', '', i.Joined ? i.Name : i.For || t('open')));
                w.appendChild(el('small', '', more));
                if (i.Joined) return;
                see.addEventListener('click', function () { pick(i, false, '.jf-main'); });
                [['content_copy', 'copy', function () { pick(i, false, '.jf-main'); body.querySelector('.jf-main').click(); }], ['close', 'cancel', function () { pick(i, true); }]].forEach(function (x) {
                    var b = row.appendChild(el('button', 'jf-report-close'));
                    b.title = t(x[1]);
                    b.setAttribute('aria-label', t(x[1]));
                    b.appendChild(icon(x[0]));
                    b.addEventListener('click', x[2]);
                });
            });
            return part;
        }
        /* focus: what the keyboard is on afterwards */
        function draw(focus) {
            if (box !== me) return;
            var before = card.offsetHeight;
            title.textContent = t(mine.Left === 0 ? 'mine' : 'name');
            count.textContent = left();
            body.textContent = '';
            var part = body.appendChild(!fresh ? showMake() : sure ? showSure() : showLink());
            /* (The one that is shown large is not listed a second time) */
            if (mine.List.some(function (i) { return !fresh || i.Id !== fresh.Id; })) {
                var all = mine.List;
                mine.List = all.filter(function (i) { return !fresh || i.Id !== fresh.Id; });
                body.appendChild(showList());
                mine.List = all;
            }
            var to = card.offsetHeight;
            if (before && me.classList.contains('jf-on') && !still.matches && card.animate) {
                card.animate([{ height: before + 'px' }, { height: to + 'px' }], { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' });
                part.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
            }
            if (me.open) ((focus && body.querySelector(focus)) || body.querySelector('button') || shut).focus({ preventScroll: true });
        }

        me.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
        me.addEventListener('click', function (e) { if (e.target === me) close(); });
        /* Jellyfin listens to keys too, and "back" would leave the page */
        me.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            e.stopPropagation();
        });
        draw();
        history.pushState(Object.assign({}, history.state, { jfInvite: token }), '', location.href);
        window.addEventListener('popstate', gone);
        document.body.appendChild(me);
        me.showModal();
        (body.querySelector('.jf-main') || shut).focus({ preventScroll: true });
        me.getBoundingClientRect();
        me.classList.add('jf-on');
        /* Somebody may have joined since this was read */
        var was = JSON.stringify(mine);
        read().then(function () { if (!fresh && JSON.stringify(mine) !== was) draw(); }, function () { /* then as it was */ });
    }

    /* ---------- the ways to it ---------- */
    /* In the menu behind the picture, below Settings: made from that entry, so it looks and works like the others */
    function entry() {
        var menu = document.querySelector('#app-user-menu'), old = menu && menu.querySelector('a[href="#/mypreferencesmenu"]'), there = menu && menu.querySelector('.jf-invite-entry');
        /* (The menu stays in the page while it is closed, for the next person too) */
        if (there && !may()) there.remove();
        if (!old || there || !may() || root.classList.contains('layout-tv')) return;
        var a = old.cloneNode(true), symbol = a.querySelector('.MuiListItemIcon-root'), text = a.querySelector('.MuiListItemText-primary');
        if (!symbol || !text) return;
        a.classList.add('jf-invite-entry');
        a.classList.remove('Mui-focusVisible', 'Mui-selected');
        a.href = '#';
        a.tabIndex = -1;
        symbol.textContent = '';
        symbol.appendChild(icon('person_add'));
        text.textContent = t('menu');
        a.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var shade = menu.querySelector('.MuiBackdrop-root');
            if (shade) shade.click();
            /* (The menu gives the keyboard back to the picture first) */
            setTimeout(function () { open(document.querySelector('[aria-controls="app-user-menu"]')); }, 60);
        });
        old.parentNode.insertBefore(a, old.nextSibling);
    }
    /* On the home page, between the rows: a place for each friend, taken or free, and what is left. It can be put away for good,
       then the menu still has it. Gone once no invites are left and every link was used */
    var since = 0;
    function hiddenKey() { return 'jfInviteHidden.' + user(); }
    function hidden() { try { return !!localStorage.getItem(hiddenKey()); } catch (e) { return false; } }
    function strip() {
        /* (Favorites are the home page's second tab) */
        var page = !/[?&]tab=[1-9]/.test(location.hash) && document.querySelector('.homePage:not(.hide), #indexPage:not(.hide)');
        var rows = page && page.querySelector('.homeSectionsContainer'), old = document.querySelector('.jf-invite-strip');
        if (old && old.dataset.bye && rows && rows.contains(old)) return;
        var want = rows && mine && (mine.Left !== 0 || sent()) && !hidden() && !root.classList.contains('layout-tv');
        if (old && (!want || !rows.contains(old))) { old.remove(); old = null; }
        if (!want) { since = 0; return; }
        if (old) { dress(old); return; }
        /* Below the second row. Rows come one after the other: it waits for both, but not forever */
        var full = [].filter.call(rows.children, function (r) { return r.offsetHeight && r.querySelector('.card'); });
        since = since || Date.now();
        if (!full.length || (full.length < 2 && Date.now() - since < 3000)) { setTimeout(soon, 500); return; }
        var box = el('div', 'jf-invite-strip padded-left padded-right'), inner = box.appendChild(el('div')), main = inner.appendChild(el('button', 'jf-invite-open')), words;
        main.appendChild(el('span', 'jf-invite-seats')).setAttribute('aria-hidden', 'true');
        words = main.appendChild(el('span', 'jf-invite-words'));
        words.appendChild(el('b', '', t('name')));
        words.appendChild(el('small'));
        main.appendChild(icon('chevron_right'));
        main.addEventListener('click', function () { open(main); });
        var off = inner.appendChild(el('button', 'jf-invite-off'));
        off.title = t('hide');
        off.setAttribute('aria-label', t('hide'));
        off.appendChild(icon('close'));
        off.addEventListener('click', function () {
            try { localStorage.setItem(hiddenKey(), '1'); } catch (e) { /* not allowed: only until the page is built anew */ }
            /* (It says where to find it from now on, and goes) */
            box.dataset.bye = '1';
            inner.textContent = '';
            inner.appendChild(el('p', 'jf-invite-bye', t('hid'))).setAttribute('role', 'status');
            setTimeout(function () {
                box.classList.remove('jf-on');
                setTimeout(function () { box.remove(); }, still.matches ? 0 : 400);
            }, 3200);
        });
        dress(box);
        full[Math.min(full.length, 2) - 1].after(box);
        box.getBoundingClientRect();
        box.classList.add('jf-on');
    }
    /* The places: who is here with a letter, links that are out, then the free ones. Five at most, and one free one for administrators */
    function dress(box) {
        var here = mine.List.filter(function (i) { return i.Joined; }).map(function (i) { return i.Name; }), free = mine.Left < 0 ? 1 : mine.Left;
        var out = sent(), links = out === 1 ? t('sent1') : t('sent', out), text = mine.Left !== 0 ? t('warm') : links, state = JSON.stringify([here, out, free, text]);
        if (box.dataset.state === state) return;
        box.dataset.state = state;
        var seats = box.querySelector('.jf-invite-seats');
        seats.textContent = '';
        free = Math.min(free, 3);
        out = Math.min(out, 5 - free, 2);
        here.slice(0, 5 - free - out).forEach(function (n) { seats.appendChild(el('i', 'jf-here', (Array.from(n)[0] || '').toUpperCase())); });
        for (var j = 0; j < out; j++) seats.appendChild(el('i', 'jf-out')).appendChild(icon('link'));
        for (var k = 0; k < free; k++) seats.appendChild(el('i')).appendChild(icon('add'));
        box.querySelector('b').textContent = t(mine.Left === 0 ? 'mine' : 'name');
        box.querySelector('small').textContent = text;
        /* (The free places are only drawn, so they are said here) */
        box.querySelector('.jf-invite-open').setAttribute('aria-label', t(mine.Left === 0 ? 'mine' : 'name') + '. ' + text + (mine.Left !== 0 ? '. ' + left() : ''));
    }
    /* Somebody who has just made an account is shown around, once: guide.js, which nobody else loads */
    var guided = '';
    function guide(u) {
        var key = 'jfGuide.' + u, on = false;
        try { on = !!localStorage.getItem(key); } catch (e) { /* not allowed: no guide */ }
        if (!on || guided === u || !/^#?\/?(home)?$/.test(location.hash)) return;
        guided = u;
        var s = document.createElement('script');
        s.src = BASE + 'guide.js';
        s.onload = function () {
            var tries = 0;
            (function wait() {
                if (user() !== u) return;
                /* (Once the page stands still, with its rows and both bars. Whoever has moved on already sees it next time) */
                var page = document.querySelector('.homePage:not(.hide), #indexPage:not(.hide)');
                if (!/^#?\/?(home)?$/.test(location.hash)) { guided = ''; return; }
                if (tries++ < 20 && (!page || !page.querySelector('.card') || tries < 4)) { setTimeout(wait, 500); return; }
                if (!document.querySelector('dialog[open]')) window.jfGuide(function () { localStorage.removeItem(key); });
            }());
        };
        document.head.appendChild(s);
    }
    var timer = 0;
    function look() {
        timer = 0;
        var u = user();
        if (root.classList.contains('layout-tv')) return;
        if (u !== whose) { whose = u; mine = null; asking = false; }
        if (u && !mine && !asking) {
            asking = true;
            read().then(soon, function (e) {
                /* No add-on, or an old one: not again until the next visit. No answer: once more on the next page */
                if (!e || e.status !== 404) window.addEventListener('hashchange', function () { asking = false; soon(); }, { once: true });
            });
        }
        if (u) guide(u);
        strip();
        entry();
    }
    function soon() { if (!timer) timer = setTimeout(look, 80); }
    new MutationObserver(function (all) {
        /* (At once, before the menu is painted) */
        if (all.some(function (m) { return m.target === document.body && m.addedNodes.length; })) entry();
        soon();
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', soon);
    document.addEventListener('viewshow', soon);
    soon();
}());
