/* =====================================================================================================================
   GUIDE: five short notes on the first visit, each beside the thing it is about: where everything is, asking for something
   new, favorites, what to do when something won't play, and the menu behind the picture. Looks are in theme.css, same name.
   invite.js loads this, and only for somebody who has just made an account with an invite: the page behind the link (join.html
   in quick-updates) leaves "jfGuide.<user id>" in the browser. Gone for good once it was finished, skipped or closed.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.jfGuide) return;

    var EN = {
        next: 'Next', done: 'Start watching', skip: 'Skip', of: '%a of %b', label: 'Quick guide',
        browse: ['Everything\u2019s in here', 'Films, shows and everything else, sorted by kind. Search is right beside it.'],
        ask: ['Missing something?', 'Request a film or show here. It gets added for you, often within minutes.'],
        heart: ['Save it for later', 'Tap the heart on a film or show and you\u2019ll find it here.'],
        flag: ['Something won\u2019t play?', 'Open its page and tap the flag. Wrong language counts too.'],
        you: ['This is you', 'Change your picture, password and settings here. Quick Connect signs you in on a TV without typing your password.']
    };
    var DE = {
        next: 'Weiter', done: 'Los geht\u2019s', skip: '\u00dcberspringen', of: '%a von %b', label: 'Kurze Einf\u00fchrung',
        browse: ['Hier ist alles drin', 'Filme, Serien und der Rest, nach Art sortiert. Die Suche ist gleich daneben.'],
        ask: ['Fehlt etwas?', 'W\u00fcnsch dir hier einen Film oder eine Serie. Sie kommen von selbst dazu, oft in wenigen Minuten.'],
        heart: ['F\u00fcr sp\u00e4ter merken', 'Tipp bei einem Film oder einer Serie auf das Herz, dann findest du sie hier wieder.'],
        flag: ['Etwas l\u00e4uft nicht?', '\u00d6ffne die Seite davon und tipp auf die Flagge. Auch bei der falschen Sprache.'],
        you: ['Das bist du', 'Hier \u00e4nderst du Bild, Passwort und Einstellungen. Quick Connect meldet dich am Fernseher an, ohne dass du dein Passwort tippst.']
    };
    var root = document.documentElement, still = window.matchMedia('(prefers-reduced-motion: reduce)');
    /* What each note is about: the first of these that can be seen. Without one the note is left out, except for the flag,
       which is on the pages of films and has its picture in the note instead. (+: all of them together) */
    var STEPS = [
        ['browse', '.jf-dock-tab[data-tab]:nth-of-type(3)', '+header.MuiAppBar-root a:is([href*="topParentId"], [href^="#/livetv"], [href^="#/search"])'],
        ['ask', '.jf-request-first:not(.jf-off)', '.jf-request-nav'],
        ['heart', '.jf-dock-tab[data-tab]:nth-of-type(2)', 'header.MuiAppBar-root a[href="#/home?tab=1"]'],
        ['flag'],
        ['you', '[aria-controls="app-user-menu"]']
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
        var flag = card.appendChild(el('span', 'material-icons flag jf-guide-flag')), title = card.appendChild(el('h2')), text = card.appendChild(el('p'));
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
            title.textContent = words[0];
            text.textContent = words[1];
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
