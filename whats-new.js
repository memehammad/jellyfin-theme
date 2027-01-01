/* =====================================================================================================================
   NEWS: a short message about what is new, once, on the next visit to the home page. Looks are in theme.css, same name.
   For new news: change ID, UNTIL and the sentences below. Each has a condition, so that nobody reads about
   something they don't have. People who have just joined get the guide (guide.js) and not this. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfNews) return;
    window.jfNews = true;

    var ID = '2027-01', UNTIL = Date.UTC(2027, 1, 1);   // (after that it is no news, also not in a browser that never showed it)
    /* A message to friends, not a list of changes: whole sentences, as one would write them */
    var HELLO = { en: 'Hey %s :)', de: 'Hey %s :)' }, DONE = { en: 'Nice, thanks!', de: 'Cool, danke!' };
    var NEWS = [
        { when: function () { return see('.jf-request-first, .jf-request-nav'); },
            en: 'I’ve made requests a lot faster. When you ask for something now, it shows up here seconds after it’s downloaded.',
            de: 'Wünsche gehen jetzt viel schneller. Wenn du dir etwas wünschst, ist es Sekunden nach dem Download hier.' },
        { when: function () { return see('.jf-picks'); },
            en: 'And if you’re ever stuck on what to watch, there’s a new list of films on the home page every Friday.',
            de: 'Und falls du mal nicht weißt, was du schauen sollst: Jeden Freitag gibt es auf der Startseite eine neue Liste mit Filmen.' },
        { when: function () { return see('.jf-picks, .jf-invite-strip'); },
            en: 'If a video won’t play, tap the little flag on its page and I’ll take care of it.',
            de: 'Wenn ein Video nicht läuft, tipp auf seiner Seite auf die kleine Flagge, dann kümmere ich mich darum.' },
        { when: function () { return see('.jf-invite-strip'); },
            en: 'Oh, and you can invite friends now. Anyone you trust is welcome :)',
            de: 'Ach ja, du kannst jetzt auch Freunde einladen. Wem du vertraust, der ist hier willkommen :)' }
    ];
    if (Date.now() > UNTIL) return;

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

    function home() {
        return !document.hidden && /^#\/home(?!.*tab=[1-9])/.test(location.hash) && see('.page:not(.hide) .homeSectionsContainer .card')
            && !see('dialog[open], .dialogContainer, .jf-arrived, .jf-request, .jf-page, .jf-sheet.jf-on, .videoPlayerContainer:not(.hide)');
    }

    function show(list, name) {
        var me = el('dialog', 'jf-news'), l = lang(), token = 'n' + Date.now();
        var title = me.appendChild(el('h2', '', HELLO[l].replace('%s', function () { return name; })));
        list.forEach(function (n) { me.appendChild(el('p', '', n[l])); });
        var ok = me.appendChild(el('button', '', DONE[l]));
        title.id = 'jf-news-title';
        me.setAttribute('aria-labelledby', title.id);
        ok.type = 'button';
        function close() {
            if (!open) return;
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
        window.ApiClient.getCurrentUser().then(function (who) { if (u === user() && !open) show(list, who.Name); });
    }, 500);
}());
