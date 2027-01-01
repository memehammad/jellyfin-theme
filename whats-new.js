/* =====================================================================================================================
   NEWS: a short message about what is new, once, on the next visit to the home page. Looks are in theme.css, same name.
   For new news: change ID, UNTIL and the sentences below. Each has a condition, so that nobody reads about
   something they don't have. People who have just joined get the guide (guide.js) and not this. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfNews) return;
    window.jfNews = true;

    var ID = '2027-01', UNTIL = Date.UTC(2027, 0, 16);   // (after that it is no news, also not in a browser that never showed it)
    /* A message to friends, not a list of changes: short and loose, as one would text them */
    var HELLO = { en: 'Happy new year %s! :)', de: 'Frohes neues Jahr %s! :)' }, DONE = { en: 'Nice', de: 'Cool' };
    /* (%flag: the button's own symbol. \n: a new paragraph) */
    var NEWS = [
        { when: function () { return see('.jf-request-first, .jf-request-nav'); },
            en: 'I’ve been working on this a lot lately.\nYou can request films and shows right here now, no need to go to Seerr anymore.\nThey’re usually there within seconds or a few minutes, and you’ll see a little note when they’re ready.',
            de: 'Ich habe in letzter Zeit viel hieran gearbeitet.\nFilme und Serien kannst du dir jetzt direkt hier wünschen, Seerr brauchst du dafür nicht mehr.\nMeistens sind sie in Sekunden oder ein paar Minuten da, und du siehst dann einen kleinen Hinweis.' },
        /* (Both come with the add-on, as the button does) */
        { when: function () { return see('.jf-picks, .jf-invite-strip'); },
            en: 'If a video won’t play or is in the wrong language, press %flag on its page. That usually fixes it.',
            de: 'Wenn ein Video nicht läuft oder die falsche Sprache hat, drück auf seiner Seite auf %flag. Das hilft meistens.' },
        /* (Only people who may invite have the strip) */
        { when: function () { return see('.jf-invite-strip'); },
            en: 'And feel free to invite friends you trust, no need to ask me first :)',
            de: 'Und lad gern Freunde ein, denen du vertraust. Du musst mich nicht vorher fragen :)' }
    ];
    if (Date.now() > UNTIL) return;

    var HOLD = 5000;            // for this long it can't be clicked away, so that it gets read
    var still = window.matchMedia('(prefers-reduced-motion: reduce)'), since = 0, open = false;
    function see(what) { return !!document.querySelector(what); }
    function user() { var a = window.ApiClient; return a && a.getCurrentUserId && a.getCurrentUserId(); }
    function lang() { return (document.documentElement.lang || 'en').slice(0, 2) === 'de' ? 'de' : 'en'; }
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    /* (Where nothing can be kept it would come each time, so then it never does) */
    function told(u, now) {
        try {
            if (now) localStorage.setItem('jfNews.' + u, ID);
            return localStorage.getItem('jfNews.' + u) === ID;
        } catch (e) { return !now; }
    }
    function fresh(u) { try { return !!localStorage.getItem('jfGuide.' + u); } catch (e) { return false; } }

    /* Once for each person, on whichever device comes first: Jellyfin keeps it with the account. (If that fails, once in each browser) */
    function once(u) {
        var a = window.ApiClient, where = ['jellyfin-theme-news', u, 'jellyfin-theme'];
        return a.getDisplayPreferences(where[0], where[1], where[2]).then(function (p) {
            var kept = p.CustomPrefs = p.CustomPrefs || {};
            if (kept.news === ID) return false;
            kept.news = ID;
            return a.updateDisplayPreferences(where[0], p, where[1], where[2]).then(function () { return true; }, function () { return true; });
        }, function () { return true; });
    }

    function home() {
        return !document.hidden && /^#\/home(?!.*tab=[1-9])/.test(location.hash) && see('.page:not(.hide) .homeSectionsContainer .card')
            && !see('dialog[open], .dialogContainer, .jf-arrived, .jf-request, .jf-page, .jf-sheet.jf-on, .videoPlayerContainer:not(.hide)');
    }

    function show(list, name) {
        var me = el('dialog', 'jf-news'), l = lang(), token = 'n' + Date.now();
        var title = me.appendChild(el('h2', '', HELLO[l].replace('%s', function () { return name; })));
        list.map(function (n) { return n[l]; }).join('\n').split('\n').forEach(function (text) {
            var p = me.appendChild(el('p')), parts = text.split('%flag');
            p.append(parts[0]);
            if (parts.length < 2) return;
            var sign = p.appendChild(el('span', 'material-icons flag'));
            sign.setAttribute('role', 'img');
            sign.setAttribute('aria-label', l === 'de' ? 'die Flagge' : 'the flag');
            p.append(parts[1]);
        });
        var ok = me.appendChild(el('button', '', DONE[l]));
        title.id = 'jf-news-title';
        me.setAttribute('aria-labelledby', title.id);
        ok.type = 'button';
        function close() {
            if (!open || ok.getAttribute('aria-disabled')) return;
            if (history.state && history.state.jfNews === token) history.back();
            gone();
        }
        function gone() {
            if (!open) return;
            open = false;
            window.removeEventListener('popstate', gone);
            me.classList.remove('jf-on');
            setTimeout(function () { me.close(); me.remove(); }, still.matches ? 0 : 240);
        }
        open = true;
        ok.addEventListener('click', close);
        me.addEventListener('click', function (e) { if (e.target === me) close(); });
        me.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
        /* (A phone's second "back" closes it whatever is said here) */
        me.addEventListener('close', function () { ok.removeAttribute('aria-disabled'); close(); });
        /* (Jellyfin listens to keys too) */
        me.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); close(); } e.stopPropagation(); });
        document.body.appendChild(me);
        /* A phone's back button closes it, and the page stays */
        history.pushState(Object.assign({}, history.state, { jfNews: token }), '', location.href);
        window.addEventListener('popstate', gone);
        me.showModal();
        /* (A ring around the button is for keys and remote controls) */
        me.tabIndex = -1;
        (document.documentElement.classList.contains('layout-mobile') ? me : ok).focus({ preventScroll: true });
        me.getBoundingClientRect();
        me.classList.add('jf-on');
        /* (Not "disabled": a remote control would lose its place) */
        ok.setAttribute('aria-disabled', 'true');
        ok.style.setProperty('--hold', HOLD + 'ms');
        setTimeout(function () { ok.removeAttribute('aria-disabled'); }, HOLD);
    }

    var clock = setInterval(function () {
        var u = user();
        if (!u || open) return;
        if (fresh(u)) told(u, true);
        if (told(u)) return;
        /* After the page has settled: its rows come one by one */
        if (!home()) { since = 0; return; }
        if (!since) { since = Date.now(); return; }
        if (Date.now() - since < 3500) return;
        var list = NEWS.filter(function (n) { return n.when(); });
        since = 0;
        if (!list.length || !told(u, true)) { clearInterval(clock); return; }
        once(u).then(function (first) {
            if (!first) return;
            return window.ApiClient.getCurrentUser().then(function (who) { if (u === user() && !open && home()) show(list, who.Name); });
        });
    }, 500);
}());
