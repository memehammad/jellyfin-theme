/* =====================================================================================================================
   INVITE: "Invite a friend" as a slim strip between the rows of the home page while there are invites left, and in the menu
   behind your picture. Looks are in theme.css, under the same name; the window is the one of REPORT.
   It makes a link that works once. The friend opens it, picks a name and a password, and has an account that sees what yours
   sees. Everybody has a few (three, unless the add-on's settings say otherwise), administrators as many as they like.
   The links, the limits and the page behind a link are in the add-on in quick-updates, from version 1.5 on. Without it nothing
   shows. Not on TVs, where a link can't be sent to anybody. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfInvite) return;
    window.jfInvite = true;

    var EN = {
        name: 'Invite a friend', hide: 'Don\u2019t show this here', close: 'Close',
        left: '%s invites left', left1: '1 invite left', left0: 'No invites left', leftAll: 'Invite as many as you like',
        about: 'They pick their own name and password. The link works once, for %s days.', about1: 'They pick their own name and password. The link works once, for one day.',
        none: 'You get an invite back when you cancel a link, or when one runs out.',
        second: 'Show %s titles too',
        make: 'Create a link', copy: 'Copy link', copied: 'Copied', share: 'Share', cancel: 'Cancel link', again: 'Create another link',
        send: 'Send this to your friend', text: 'Here\u2019s your invite to watch with me.', home: 'This address only works in your own network.',
        list: 'Your invites', open: 'Link not used yet', days: '%s days left', day: 'Less than a day left', joined: 'Joined %s',
        failed: 'That didn\u2019t work. Try again in a moment.'
    };
    var DE = {
        name: 'Freunde einladen', hide: 'Hier nicht mehr zeigen', close: 'Schlie\u00dfen',
        left: 'Noch %s Einladungen', left1: 'Noch 1 Einladung', left0: 'Keine Einladungen mehr', leftAll: 'Lade so viele ein, wie du willst',
        about: 'Name und Passwort w\u00e4hlen sie selbst. Der Link gilt einmal, %s Tage lang.', about1: 'Name und Passwort w\u00e4hlen sie selbst. Der Link gilt einmal, einen Tag lang.',
        none: 'Du bekommst eine zur\u00fcck, wenn du einen Link zur\u00fccknimmst oder einer abl\u00e4uft.',
        second: 'Auch Titel auf %s zeigen',
        make: 'Link erstellen', copy: 'Link kopieren', copied: 'Kopiert', share: 'Teilen', cancel: 'Link zur\u00fccknehmen', again: 'Noch einen Link erstellen',
        send: 'Schick das deinem Kontakt', text: 'Hier ist deine Einladung, mit mir zu schauen.', home: 'Diese Adresse geht nur in deinem eigenen Netz.',
        list: 'Deine Einladungen', open: 'Link noch nicht benutzt', days: 'Noch %s Tage', day: 'Noch weniger als ein Tag', joined: 'Dabei seit %s',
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
        var me = box = el('dialog', 'jf-report jf-invite'), card = el('div', 'jf-report-card'), body = el('div', 'jf-report-body'), fresh = null, both = mine.SecondFirst;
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
            if (atHome()) part.appendChild(el('p', 'jf-invite-note jf-invite-wrong', t('home')));
            if (mine.Left !== 0) part.appendChild(action(t('again'), function () { fresh = null; draw('.jf-main'); }, ' jf-quiet'));
            return part;
        }
        function showMake() {
            var part = el('div', 'jf-invite-new');
            part.appendChild(el('p', 'jf-invite-note', mine.Left === 0 ? t('none') : mine.Days === 1 ? t('about1') : t('about', mine.Days)));
            if (mine.Left === 0) return part;
            if (mine.Second) {
                var name = mine.Second;
                if (lang() === 'de' && name === 'German') name = 'Deutsch';
                var s = part.appendChild(el('button', 'jf-invite-both'));
                s.setAttribute('role', 'switch');
                s.setAttribute('aria-checked', String(both));
                s.appendChild(el('span', '', t('second', name)));
                s.appendChild(el('i'));
                s.addEventListener('click', function () { both = !both; s.setAttribute('aria-checked', String(both)); });
            }
            part.appendChild(action(t('make'), function () {
                lock();
                ask('POST', '', { Second: !!(mine.Second && both) }).then(function (i) {
                    return read().then(function () { fresh = i; draw('.jf-main'); });
                }).catch(function (e) {
                    /* (Used up meanwhile, in another window) */
                    if (e && e.status === 409) read().then(function () { draw(); }, wrong); else wrong();
                });
            }, ' jf-main'));
            return part;
        }
        function showList() {
            var part = el('div', 'jf-invite-list');
            part.appendChild(el('h3', '', t('list')));
            mine.List.forEach(function (i) {
                var row = part.appendChild(el('div', 'jf-invite-row')), w, more;
                row.appendChild(icon(i.Joined ? 'person' : 'link'));
                if (i.Joined) more = t('joined', new Date(i.Joined).toLocaleDateString(lang(), { day: 'numeric', month: 'long', year: 'numeric' }));
                else {
                    var d = Math.round((new Date(i.Ends) - Date.now()) / 864e5);
                    more = d > 1 ? t('days', d) : t('day');
                }
                w = row.appendChild(el('span'));
                w.appendChild(el('b', '', i.Joined ? i.Name : t('open')));
                w.appendChild(el('small', '', more));
                if (i.Joined) return;
                [['content_copy', 'copy', function () { fresh = i; draw('.jf-main'); body.querySelector('.jf-main').click(); }], ['close', 'cancel', function () {
                    lock();
                    ask('DELETE', '/' + i.Id).then(read, function (e) { if (e && e.status === 404) return read(); throw e; }).then(function () { if (fresh && fresh.Id === i.Id) fresh = null; draw(); }).catch(wrong);
                }]].forEach(function (x) {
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
            count.textContent = left();
            body.textContent = '';
            var part = body.appendChild(fresh ? showLink() : showMake());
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
        text.textContent = t('name');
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
       then the menu still has it. Gone once no invites are left */
    var since = 0;
    function hiddenKey() { return 'jfInviteHidden.' + user(); }
    function hidden() { try { return !!localStorage.getItem(hiddenKey()); } catch (e) { return false; } }
    function strip() {
        /* (Favorites are the home page's second tab) */
        var page = !/[?&]tab=[1-9]/.test(location.hash) && document.querySelector('.homePage:not(.hide), #indexPage:not(.hide)');
        var rows = page && page.querySelector('.homeSectionsContainer'), old = document.querySelector('.jf-invite-strip');
        var want = rows && mine && mine.Left !== 0 && !hidden() && !root.classList.contains('layout-tv');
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
            box.classList.remove('jf-on');
            setTimeout(function () { box.remove(); }, still.matches ? 0 : 400);
        });
        dress(box);
        full[Math.min(full.length, 2) - 1].after(box);
        box.getBoundingClientRect();
        box.classList.add('jf-on');
    }
    /* The places: who is here with a letter, then the free ones. Five at most, and one free one for administrators */
    function dress(box) {
        var here = mine.List.filter(function (i) { return i.Joined; }).map(function (i) { return i.Name; }), free = mine.Left < 0 ? 1 : mine.Left;
        var sent = mine.List.length - here.length, text = left(), state = JSON.stringify([here, sent, free, text]);
        if (box.dataset.state === state) return;
        box.dataset.state = state;
        var seats = box.querySelector('.jf-invite-seats');
        seats.textContent = '';
        here.slice(0, 5 - Math.min(free, 3)).forEach(function (n) { seats.appendChild(el('i', 'jf-here', (Array.from(n)[0] || '').toUpperCase())); });
        for (var k = 0; k < Math.min(free, 3); k++) seats.appendChild(el('i')).appendChild(icon('add'));
        box.querySelector('small').textContent = text;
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
