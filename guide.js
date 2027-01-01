/* =====================================================================================================================
   GUIDE: six short notes on the first visit, each beside the thing it is about: where everything is, asking for something
   new, favorites, what to do when something won't play, the menu behind the picture, and the apps. Looks are in theme.css, same name.
   invite.js loads this, and only for somebody who has just made an account with an invite: the page behind the link (join.html
   in quick-updates) leaves "jfGuide.<user id>" in the browser. Gone for good once it was finished, skipped or closed.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfGuide) return;

    var EN = {
        next: 'Next', done: 'Done', skip: 'Skip', of: '%a of %b', label: 'Quick guide',
        browse: ['Browse everything', 'All the films and shows are here. If you know the title, use search.'],
        ask: ['Can\u2019t find something?', 'Request it here. New films and shows are often added within minutes.'],
        heart: ['Favorites', 'Tap the heart on a film or show to save it here.'],
        flag: ['Something wrong with a video?', 'Tap the flag on its page if it won\u2019t play or has the wrong language.'],
        you: ['Your profile', 'Change your picture, password and settings here.'],
        apps: ['Watch on your TV and phone', 'Search for Jellyfin in the app store. On Apple TV it\u2019s called Swiftfin. Sign in to %s with your name and password, or with Quick Connect from your profile menu.']
    };
    var DE = {
        next: 'Weiter', done: 'Fertig', skip: '\u00dcberspringen', of: '%a von %b', label: 'Kurze Einf\u00fchrung',
        browse: ['Alles durchst\u00f6bern', 'Hier sind alle Filme und Serien. Wenn du den Titel kennst, nimm die Suche.'],
        ask: ['Nicht gefunden?', 'W\u00fcnsch es dir hier. Neue Filme und Serien sind oft in wenigen Minuten da.'],
        heart: ['Favoriten', 'Tipp bei einem Film oder einer Serie auf das Herz, um sie hier zu speichern.'],
        flag: ['Stimmt etwas mit einem Video nicht?', 'Tipp auf seiner Seite auf die Flagge, wenn es nicht l\u00e4uft oder die falsche Sprache hat.'],
        you: ['Dein Profil', 'Hier \u00e4nderst du Bild, Passwort und Einstellungen.'],
        apps: ['Am Fernseher und Handy schauen', 'Such im App-Store nach Jellyfin. Auf Apple TV hei\u00dft die App Swiftfin. Melde dich bei %s mit Name und Passwort an, oder mit Quick Connect aus deinem Profilmen\u00fc.']
    };
    var root = document.documentElement, still = window.matchMedia('(prefers-reduced-motion: reduce)');
    /* What each note is about: the first of these that can be seen. Without one the note is left out, except for those
       that have a symbol instead: the flag, which is on the pages of films, and the apps. (+: all of them together) */
    var SYMBOLS = { flag: 'flag', apps: 'devices' };
    var STEPS = [
        ['browse', '.jf-dock-tab[data-tab]:nth-of-type(3)', '+header.MuiAppBar-root a:is([href*="topParentId"], [href^="#/livetv"], [href^="#/search"])'],
        ['ask', '.jf-request-first:not(.jf-off)', '.jf-request-nav'],
        ['heart', '.jf-dock-tab[data-tab]:nth-of-type(2)', 'header.MuiAppBar-root a[href="#/home?tab=1"]'],
        ['flag'],
        ['you', '[aria-controls="app-user-menu"]'],
        ['apps']
    ];

    function t(key) { return ((root.lang || 'en').slice(0, 2) === 'de' ? DE : EN)[key]; }
    function el(tag, className, text) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        if (tag === 'button') e.type = 'button';
        return e;
    }
    /* Where it is on the screen */
    function find(step) {
        for (var i = 1; i < step.length; i++) {
            var many = step[i][0] === '+', all = document.querySelectorAll(step[i].slice(many ? 1 : 0)), sum = null;
            for (var k = 0; k < all.length; k++) {
                var r = all[k].getBoundingClientRect();
                if (r.width > 8 && r.height > 8 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && getComputedStyle(all[k]).visibility === 'visible') {
                    if (!many) return r;
                    sum = sum ? { left: Math.min(sum.left, r.left), top: Math.min(sum.top, r.top), right: Math.max(sum.right, r.right), bottom: Math.max(sum.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
                }
            }
            if (sum) return { left: sum.left, top: sum.top, width: sum.right - sum.left, height: sum.bottom - sum.top };
        }
        return null;
    }

    var open = false;
    window.jfGuide = function (finished) {
        if (open) return;
        var steps = STEPS.filter(function (s) { return s.length < 2 || find(s); }), at = 0, token = 'g' + Date.now(), timer = 0;
        if (steps.length < 3) return;
        open = true;
        var me = el('dialog', 'jf-guide'), hole = me.appendChild(el('div', 'jf-guide-hole')), card = me.appendChild(el('div', 'jf-guide-card'));
        var flag = card.appendChild(el('span', 'material-icons jf-guide-flag')), title = card.appendChild(el('h2')), text = card.appendChild(el('p'));
        var feet = card.appendChild(el('div', 'jf-guide-feet')), count = feet.appendChild(el('span', 'jf-guide-count'));
        var skip = feet.appendChild(el('button', 'jf-guide-skip', t('skip'))), next = feet.appendChild(el('button', 'jf-guide-next'));
        flag.setAttribute('aria-hidden', 'true');
        title.id = 'jf-guide-title';
        text.id = 'jf-guide-text';
        me.setAttribute('aria-label', t('label'));
        card.setAttribute('aria-live', 'polite');

        function place() {
            var r = find(steps[at]), w = card.offsetWidth, h = card.offsetHeight, edge = 16;
            if (!r) {
                hole.classList.add('jf-none');
                card.style.transform = 'translate(' + Math.round((innerWidth - w) / 2) + 'px,' + Math.round((innerHeight - h) / 2) + 'px)';
                return;
            }
            var gap = 6, left = r.left - gap, top = r.top - gap, wide = r.width + 2 * gap, high = r.height + 2 * gap;
            hole.classList.remove('jf-none');
            hole.style.transform = 'translate(' + left + 'px,' + top + 'px)';
            hole.style.width = wide + 'px';
            hole.style.height = high + 'px';
            var x = Math.max(edge, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - edge));
            var y = r.top + r.height / 2 < innerHeight / 2 ? top + high + 14 : top - h - 14;
            card.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(Math.max(edge, y)) + 'px)';
        }
        function show() {
            var words = t(steps[at][0]), last = at === steps.length - 1;
            flag.hidden = steps[at].length > 1;
            flag.className = 'material-icons jf-guide-flag ' + (SYMBOLS[steps[at][0]] || '');
            title.textContent = words[0];
            text.textContent = words[1].replace('%s', function () { return window.ApiClient.serverAddress().replace(/\/+$/, ''); });
            count.textContent = t('of').replace('%a', at + 1).replace('%b', steps.length);
            skip.hidden = last;
            next.textContent = t(last ? 'done' : 'next');
            place();
        }
        function close() {
            if (!open) return;
            if (history.state && history.state.jfGuide === token) history.back();
            gone();
        }
        function gone() {
            if (!open) return;
            open = false;
            clearInterval(timer);
            window.removeEventListener('popstate', gone);
            window.removeEventListener('resize', place);
            finished();
            me.classList.remove('jf-on');
            setTimeout(function () { me.close(); me.remove(); }, still.matches ? 0 : 260);
        }
        skip.addEventListener('click', close);
        next.addEventListener('click', function () { if (++at < steps.length) show(); else { at--; close(); } });
        me.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
        /* Jellyfin listens to keys too, and "back" would leave the page */
        me.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            if (e.key === 'ArrowRight' || (e.key === 'Enter' && e.target === card)) next.click();
            if (e.key === 'ArrowLeft' && at) { at--; show(); }
            e.stopPropagation();
        });
        document.body.appendChild(me);
        history.pushState(Object.assign({}, history.state, { jfGuide: token }), '', location.href);
        window.addEventListener('popstate', gone);
        window.addEventListener('resize', place);
        me.showModal();
        card.tabIndex = -1;
        card.focus({ preventScroll: true });
        show();
        /* (The bars still move a little while the page loads) */
        timer = setInterval(place, 400);
        me.getBoundingClientRect();
        me.classList.add('jf-on');
    };
}());
