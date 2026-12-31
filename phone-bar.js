/* =====================================================================================================================
   PHONE BAR: a floating bar at the bottom of phones. Looks and movement are in theme.css ("PHONE BAR").
   Home, Favorites and Libraries, and a round search button beside them. While the page scrolls down it folds up: the tabs
   become one round button and what is playing slides in between. Scrolling up unfolds it.
   Libraries opens Jellyfin's own menu as a sheet that grows out of the bar, so entries of plugins stay in it.
   The bar at the top keeps the plugins' buttons, cast and the profile.
   Loaded by glass/glass.js. Works without the glass. Without this script phones have Jellyfin's bar.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfPhoneBar) return;
    window.__jfPhoneBar = true;

    var root = document.documentElement;
    var small = window.matchMedia('(max-width: 700px), (max-height: 500px)');
    var LIBRARY = /^#\/(movies|tv|music|livetv|list|homevideos|books|boxsets|musicvideos|playlists)\b/;
    /* The player has its own controls, the server's pages their own menu */
    var WITHOUT = /^#\/(video|dashboard|metadata|configurationpage|wizard|login|selectserver|addserver|forgotpassword)/;
    var NAMES = ['home', 'favorites', 'libraries'], ICONS = ['home', 'favorite', 'video_library'];
    var bar = null, tabs = [], search = null, title = null, current = 0, folded = false;

    function signedIn() { var a = window.ApiClient; return !!(a && a.getCurrentUserId && a.getCurrentUserId()); }
    function top() { return document.querySelector('header.MuiAppBar-root .MuiToolbar-root:has([aria-controls="app-user-menu"])'); }
    function menuButton() { return document.querySelector('header.MuiAppBar-root .MuiToolbar-root > .MuiIconButton-root:first-child'); }
    function drawer() { return document.querySelector('.MuiDrawer-root:not(.MuiModal-hidden)'); }
    function el(tag, className) { var e = document.createElement(tag); if (className) e.className = className; return e; }

    /* Jellyfin's words, in the language it shows, where they are on the page */
    function word(i) {
        var at = ['#/home', '#/home?tab=1'][i];
        var a = i < 2 && document.querySelector('.MuiDrawer-root .MuiListItem-root:not(:has(.MuiListItemText-multiline)) > a:is([href="' + at + '"], [href="' + at.replace('home', i ? 'home' : '') + '"]) .MuiListItemText-primary');
        var l = i === 2 && document.querySelector('#libraries-subheader');
        return (a || l || {}).textContent || ['Home', 'Favorites', 'Libraries'][i];
    }

    function build() {
        bar = el('nav', 'jf-dock-bar');
        bar.setAttribute('aria-label', 'Navigation');
        var box = bar.appendChild(el('div', 'jf-dock-tabs'));
        box.appendChild(el('i', 'jf-dock-mark'));
        tabs = NAMES.map(function (name, i) {
            var b = box.appendChild(el('button', 'jf-dock-tab'));
            b.type = 'button';
            b.dataset.tab = name;
            b.style.setProperty('--i', i);
            b.appendChild(el('span', 'material-icons ' + ICONS[i])).setAttribute('aria-hidden', 'true');
            b.appendChild(el('span', 'jf-dock-name'));
            b.addEventListener('click', function () { press(i); });
            return b;
        });
        /* (No link: KefinTweaks puts its own icons beside every link to the search page) */
        search = bar.appendChild(el('button', 'jf-dock-search'));
        search.type = 'button';
        search.appendChild(el('span', 'material-icons search')).setAttribute('aria-hidden', 'true');
        search.addEventListener('click', function () {
            closeDrawer();
            /* Already there: into the field, with the keyboard */
            var field = document.querySelector('#searchPage:not(.hide) #searchTextInput');
            if (field) { window.scrollTo({ top: 0, behavior: 'smooth' }); field.focus(); } else location.hash = '#/search';
        });
        title = el('span', 'jf-dock-title');
        document.body.appendChild(bar);
    }

    function closeDrawer() {
        var d = drawer(), shade = d && d.querySelector('.MuiBackdrop-root');
        if (shade) shade.click();
        return !!d;
    }
    function press(i) {
        if (folded) { fold(false); return; }
        var open = closeDrawer();
        if (i === 2) {
            if (!open && menuButton()) menuButton().click();
            return;
        }
        var hash = i ? '#/home?tab=1' : '#/home';
        if (tabOf(location.hash) === i) window.scrollTo({ top: 0, behavior: 'smooth' });
        else location.hash = hash;
    }

    /* The tab a page belongs to; -1: search; undefined: titles, settings and the like stay with the tab they were opened from */
    function tabOf(hash) {
        if (/^#\/search/.test(hash)) return -1;
        if (/^#\/(home|$)/.test(hash) || !hash) return /[?&]tab=1\b/.test(hash) ? 1 : 0;
        if (LIBRARY.test(hash)) return 2;
    }

    function mark() {
        var tab = tabOf(location.hash), at = drawer() ? 2 : tab === undefined || tab === -1 ? current : tab;
        if (tab >= 0) current = tab;
        var from = +bar.dataset.at || 0;
        /* The edge in front goes first, so the mark stretches on its way */
        if (from !== at) bar.dataset.way = at > from ? 'right' : 'left';
        bar.dataset.at = at;
        bar.style.setProperty('--at', at);
        bar.classList.toggle('jf-searching', tab === -1 && !drawer());
        bar.classList.toggle('jf-sheet-open', !!drawer());
        tabs.forEach(function (b, i) {
            b.classList.toggle('jf-on', i === at);
            if (i === at && tab !== -1) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
            var name = b.lastChild, w = word(i);
            if (name.textContent !== w) name.textContent = w;
        });
        var s = document.querySelector('header.MuiAppBar-root a[href^="#/search"]'), label = s && s.getAttribute('aria-label') || 'Search';
        if (search.getAttribute('aria-label') !== label) search.setAttribute('aria-label', label);
    }

    function fold(yes) {
        if (folded === yes) return;
        folded = yes;
        root.classList.toggle('jf-dock-folded', yes);
    }

    /* The page's name, at the top left; a library's own row has it already, and a title's page shows it large */
    function name(row) {
        if (title.parentNode !== row) row.appendChild(title);
        var second = row.nextElementSibling, hash = location.hash;
        var text = second && second.querySelector('.MuiTypography-root') || /^#\/details/.test(hash) ? '' : tabOf(hash) === 0 || tabOf(hash) === 1 ? word(tabOf(hash)) : document.title;
        if (title.textContent !== text) title.textContent = text;
        /* A library's name moves up into this row: as far as the first button */
        var first = [].find.call(row.querySelectorAll('.MuiBox-root > *'), function (b) { return b.offsetWidth; });
        if (first) root.style.setProperty('--jf-dock-room', Math.max(90, Math.round(first.getBoundingClientRect().left - 20)) + 'px');
    }

    function look() {
        var row = root.classList.contains('layout-mobile') && small.matches && signedIn() && !WITHOUT.test(location.hash) && top();
        root.classList.toggle('jf-dock', !!row);
        if (!row) { fold(false); return; }
        if (!bar) build();
        mark();
        name(row);
        var music = !!document.querySelector('.appfooter .nowPlayingBar:not(.hide)');
        root.classList.toggle('jf-dock-music', music);
    }

    var timer = 0;
    function soon() {
        if (timer) return;
        timer = setTimeout(function () { timer = 0; look(); }, 60);
    }

    /* Folding: a little way down folds, a little way up unfolds */
    var last = window.scrollY, went = 0, waiting = false;
    window.addEventListener('scroll', function () {
        if (waiting || !bar) return;
        waiting = true;
        requestAnimationFrame(function () {
            waiting = false;
            var y = Math.max(0, window.scrollY), step = y - last;
            last = y;
            if (step > 0 !== went > 0) went = 0;
            went += step;
            root.classList.toggle('jf-dock-down', y > 60);
            if (y < 40 || went < -20) fold(false);
            else if (went > 28 && !drawer() && root.classList.contains('jf-dock')) fold(true);
        });
    }, { passive: true });

    window.addEventListener('hashchange', function () { went = 0; fold(false); if (bar) look(); else soon(); });
    document.addEventListener('viewshow', function () { last = window.scrollY; went = 0; root.classList.toggle('jf-dock-down', last > 60); soon(); });
    small.addEventListener('change', soon);
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
    /* The menu and the music bar come and go by class */
    new MutationObserver(function (all) {
        if (all.some(function (m) { return m.target === root || m.target.matches('.MuiDrawer-root, .nowPlayingBar'); })) soon();
    }).observe(root, { attributes: true, subtree: true, attributeFilter: ['class'] });
    soon();
}());
