/* =====================================================================================================================
   PHONE BAR: a floating bar at the bottom of phones. Looks and movement are in theme.css ("PHONE BAR").
   Home, Favorites and Libraries, and a round search button beside them. While the page scrolls down it folds up: the tabs
   become one round button and what is playing slides in between, or else the title to go on with. Scrolling up unfolds it.
   Libraries opens a small sheet above the bar. It is filled from Jellyfin's own menu, which stays closed: the libraries, and
   behind "More" what plugins added. It is built ahead of time, so opening it only moves something that is already there.
   The bar at the top keeps the plugins' buttons, cast and the profile.
   Loaded by glass/glass.js. Without this script phones have Jellyfin's bar.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfPhoneBar) return;
    window.__jfPhoneBar = true;

    var root = document.documentElement;
    var small = window.matchMedia('(max-width: 899.98px), (max-height: 500px)');
    var LIBRARY = /^#\/(movies|tv|music|livetv|list|homevideos|books|boxsets|musicvideos|playlists)\b/;
    /* The player has its own controls, the server's pages their own menu */
    var WITHOUT = /^#\/(video|dashboard|metadata|configurationpage|wizard|login|selectserver|addserver|forgotpassword)/;
    var NAMES = ['home', 'favorites', 'libraries'], ICONS = ['home', 'favorite', 'video_library'];
    var bar = null, tabs = [], search = null, title = null, back = null, current = 0, folded = false;

    function signedIn() { var a = window.ApiClient; return !!(a && a.getCurrentUserId && a.getCurrentUserId()); }
    function top() { return document.querySelector('header.MuiAppBar-root .MuiToolbar-root:has([aria-controls="app-user-menu"])'); }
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
            show(false);
            /* Already there: into the field, with the keyboard */
            var field = document.querySelector('#searchPage:not(.hide) #searchTextInput');
            if (field) { window.scrollTo({ top: 0, behavior: 'smooth' }); field.focus(); } else location.hash = '#/search';
        });
        title = el('span', 'jf-dock-title');
        back = el('button', 'jf-dock-back');
        back.setAttribute('aria-label', 'Back');
        back.appendChild(el('span', 'material-icons arrow_back')).setAttribute('aria-hidden', 'true');
        tabs[2].setAttribute('aria-controls', 'jf-sheet-panel');
        tabs[2].setAttribute('aria-expanded', 'false');
        buildSheet();
        resume = bar.insertBefore(el('button', 'jf-dock-resume'), search);
        resume.type = 'button';
        resume.hidden = true;
        resume.innerHTML = '<i></i><span class="jf-dock-what"><b></b><small></small></span><span class="material-icons play_arrow" aria-hidden="true"></span><em></em>';
        resume.addEventListener('click', play);
        document.body.appendChild(bar);
        askResume();
    }

    /* What to go on with: the film or episode that was started last, or else the next episode */
    var resume = null, next = null, asked = 0;
    function left(ticks) {
        var m = Math.max(1, Math.round(ticks / 6e8));
        return (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '')) + ' left';
    }
    /* For request.js: whether there is something, as soon as that is known. After a few visits it stands above the bar at the
       top of the home page, where the large request button was (jf-go-on) */
    function tell(item) {
        root.dataset.jfNext = item ? 'yes' : 'no';
        window.dispatchEvent(new Event('jf-next'));
        look();
    }
    function askResume() {
        var a = window.ApiClient, user = a.getCurrentUserId();
        asked = Date.now();
        var common = { Limit: 1, EnableTotalRecordCount: false, ImageTypeLimit: 1, EnableImageTypes: 'Primary,Backdrop,Thumb' };
        a.getJSON(a.getUrl('Users/' + user + '/Items/Resume', Object.assign({ MediaTypes: 'Video' }, common))).then(function (r) {
            return r.Items[0] || a.getJSON(a.getUrl('Shows/NextUp', Object.assign({ UserId: user }, common))).then(function (n) { return n.Items[0]; });
        }).then(function (item) {
            next = item || null;
            resume.hidden = !item;
            tell(item);
            if (!item) return;
            var at = item.UserData && item.UserData.PlaybackPositionTicks || 0, episode = item.Type === 'Episode';
            var number = episode && item.IndexNumber != null ? 'S' + item.ParentIndexNumber + ':E' + item.IndexNumber : '';
            resume.querySelector('b').textContent = episode && item.SeriesName || item.Name;
            resume.querySelector('small').textContent = [number, at && item.RunTimeTicks ? left(item.RunTimeTicks - at) : episode ? item.Name : ''].filter(Boolean).join(' \u00b7 ');
            resume.setAttribute('aria-label', 'Continue: ' + resume.querySelector('b').textContent + ' ' + resume.querySelector('small').textContent);
            resume.style.setProperty('--done', item.RunTimeTicks ? at / item.RunTimeTicks : 0);
            resume.toggleAttribute('data-started', at > 0);
            var tag = episode && item.SeriesPrimaryImageTag || item.ImageTags && item.ImageTags.Primary, of = episode && item.SeriesPrimaryImageTag ? item.SeriesId : item.Id;
            resume.firstChild.style.backgroundImage = tag ? 'url("' + a.getUrl('Items/' + of + '/Images/Primary', { fillHeight: 120, quality: 90, tag: tag }) + '")' : '';
        }, function () { resume.hidden = true; next = null; tell(); });
    }
    /* Opens the title and presses its Play (or Resume) there: the player cannot be reached from outside */
    function play() {
        if (!next) return;
        var id = next.Id, since = Date.now(), arrived = false;
        location.hash = '#/details?id=' + id + '&serverId=' + (next.ServerId || window.ApiClient.serverId());
        (function wait() {
            /* (moves.js lets the address change a moment later) */
            var there = location.hash.indexOf(id) >= 0;
            if (Date.now() - since > 8000 || (!there && (arrived || Date.now() - since > 2000))) return;
            arrived = arrived || there;
            /* (The page can still hold the title it showed before: its heart tells whose it is) */
            var p = document.querySelector('#itemDetailPage:not(.hide)'), whose = p && p.querySelector('.mainDetailButtons .btnUserRating');
            var b = whose && whose.dataset.id === id && [].find.call(p.querySelectorAll('.mainDetailButtons .btnPlay'), function (x) { return x.offsetWidth; });
            if (b) b.click(); else setTimeout(wait, 80);
        }());
    }

    /* The sheet */
    var sheet = null, panel = null, libs = null, more = null, others = null, opened = false, watcher = null, filled = '';

    function buildSheet() {
        sheet = el('div', 'jf-sheet');
        sheet.appendChild(el('div', 'jf-sheet-shade')).addEventListener('click', function () { show(false); });
        panel = sheet.appendChild(el('nav', 'jf-sheet-panel'));
        panel.id = 'jf-sheet-panel';
        libs = panel.appendChild(el('div', 'jf-sheet-list'));
        more = panel.appendChild(el('button', 'jf-sheet-more'));
        more.type = 'button';
        more.appendChild(el('span')).textContent = 'More';
        more.appendChild(el('span', 'material-icons expand_more')).setAttribute('aria-hidden', 'true');
        more.addEventListener('click', function () { spread(others.hidden); });
        others = panel.appendChild(el('div', 'jf-sheet-list jf-sheet-others'));
        spread(false);
        document.body.appendChild(sheet);
    }
    function spread(yes) {
        others.hidden = !yes;
        more.setAttribute('aria-expanded', yes);
        if (yes) others.scrollIntoView({ block: 'nearest' });
    }
    function tile(from) {
        var a = el('a', 'jf-sheet-item'), href = from.getAttribute('href') || '#', icon = from.querySelector('.MuiListItemIcon-root > *');
        a.href = href;
        if (icon) a.appendChild(icon.cloneNode(true)).setAttribute('aria-hidden', 'true');
        a.appendChild(el('span', 'jf-sheet-name')).textContent = (from.querySelector('.MuiListItemText-root') || from).textContent.trim();
        a.addEventListener('click', function (e) {
            /* Entries without an address do something in their plugin's script */
            if (href.length < 3) { e.preventDefault(); from.click(); }
            show(false);
        });
        return a;
    }
    function fill() {
        var all = [].filter.call(document.querySelectorAll('.MuiDrawer-paper .MuiListItem-root > a'), function (a) {
            /* The server's name, and the two pages that have a tab */
            return !a.querySelector('.MuiListItemText-multiline') && !/^#\/(home(\?tab=[01])?)?$/.test(a.getAttribute('href'));
        });
        var here = location.hash.match(/topParentId=(\w+)/i), key = all.map(function (a) { return a.getAttribute('href') + a.textContent; }).join('|');
        if (key !== filled || all.some(function (a, i) { return a !== fill.from[i]; })) {
            filled = key;
            fill.from = all;
            libs.textContent = others.textContent = '';
            all.forEach(function (a) { (a.closest('ul').querySelector('#libraries-subheader') ? libs : others).appendChild(tile(a)); });
            more.hidden = !others.children.length;
            if (!libs.children.length) spread(true);
        }
        [].forEach.call(panel.querySelectorAll('a'), function (a) {
            var h = a.getAttribute('href');
            var on = h.length > 2 && (here && h.indexOf(here[1]) > 0 || h.split('?')[0] === '#/livetv' && /^#\/livetv/.test(location.hash));
            if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
        panel.setAttribute('aria-label', word(2));
    }
    function show(yes) {
        if (opened === yes || !sheet) return false;
        if (yes) {
            fill();
            if (!libs.children.length && !others.children.length) return false;
            if (libs.children.length) spread(false);
            panel.scrollTop = 0;
        }
        opened = yes;
        sheet.classList.toggle('jf-open', yes);
        tabs[2].setAttribute('aria-expanded', yes);
        /* The phone's Back closes the sheet and leaves the page alone, where the browser can do that */
        if (yes && window.CloseWatcher) {
            try { watcher = new window.CloseWatcher(); watcher.onclose = function () { watcher = null; show(false); }; } catch (e) { watcher = null; }
        } else if (!yes && watcher) { var w = watcher; watcher = null; w.destroy(); }
        mark();
        return true;
    }
    document.addEventListener('keydown', function (e) {
        if (opened && e.key === 'Escape') { show(false); tabs[2].focus(); }
    });

    function press(i) {
        if (folded) { fold(false); return; }
        if (i === 2) { show(!opened); return; }
        show(false);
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
        var tab = tabOf(location.hash), at = opened ? 2 : tab === undefined || tab === -1 ? current : tab;
        if (tab >= 0) current = tab;
        var from = +bar.dataset.at || 0;
        /* The edge in front goes first, so the mark stretches on its way */
        if (from !== at) bar.dataset.way = at > from ? 'right' : 'left';
        bar.dataset.at = at;
        bar.style.setProperty('--at', at);
        bar.classList.toggle('jf-searching', tab === -1 && !opened);
        bar.classList.toggle('jf-sheet-open', opened);
        /* The settings belong to none of the three */
        var nowhere = !opened && /^#\/(mypreferences|userprofile|quickconnect)/.test(location.hash);
        bar.classList.toggle('jf-nowhere', nowhere);
        tabs.forEach(function (b, i) {
            b.classList.toggle('jf-on', i === at);
            if (i === at && tab !== -1 && !nowhere) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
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
        var text = covered() || second && second.querySelector('.MuiTypography-root') || /^#\/details/.test(hash) ? '' : tabOf(hash) === 0 || tabOf(hash) === 1 ? word(tabOf(hash)) : document.title;
        if (title.textContent !== text) title.textContent = text;
        /* Back, wherever the bar at the bottom does not lead: titles, lists, settings */
        var from = covered() || !(second && second.querySelector('.MuiTypography-root')) && tabOf(hash) === undefined;
        if (back.parentNode !== row) row.appendChild(back);
        back.classList.toggle('jf-on', from);
        back.tabIndex = from ? 0 : -1;
        /* A library's name moves up into this row: as far as the first button */
        var first = [].find.call(row.querySelectorAll('.MuiBox-root > *'), function (b) { return b.offsetWidth; });
        if (first) root.style.setProperty('--jf-dock-room', Math.max(90, Math.round(first.getBoundingClientRect().left - 20)) + 'px');
    }

    function look() {
        var row = root.classList.contains('layout-mobile') && small.matches && signedIn() && !WITHOUT.test(location.hash) && top();
        root.classList.toggle('jf-dock', !!row);
        if (!row) { fold(false); show(false); return; }
        if (!bar) build();
        fill();
        mark();
        name(row);
        var music = !!document.querySelector('.appfooter .nowPlayingBar:not(.hide)');
        root.classList.toggle('jf-dock-music', music);
        /* Not beside a title's own Play button */
        root.classList.toggle('jf-dock-more', !music && !!next && !/^#\/details/.test(location.hash) && !covered());
    }

    var timer = 0;
    function soon() {
        if (timer) return;
        timer = setTimeout(function () { timer = 0; look(); }, 60);
    }

    /* Folding: a little way down folds, a little way up unfolds */
    var last = window.scrollY, went = 0, waiting = false;
    /* A requested title's window lies over the page, like a page of its own (title-window.js) */
    function covered() { return root.classList.contains('jf-window-on'); }
    function moved(y) {
        var step = y - last;
        last = y;
        if (step > 0 !== went > 0) went = 0;
        went += step;
        root.classList.toggle('jf-dock-down', y > 60 || covered());
        if (y < 40 || went < -20) fold(false);
        else if (went > 28 && byHand && !opened && root.classList.contains('jf-dock')) fold(true);
    }
    /* (On the window, so that it comes before title-window.js, which closes a window for anything else pressed up here) */
    window.addEventListener('click', function (e) {
        if (!back || !e.target.closest || !e.target.closest('.jf-dock-back')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        var close = covered() && document.querySelector(':is(.je-more-info-modal.active, .jf-page):not(.jf-window-copy) .modal-close');
        if (close) close.click();
        /* (Opened from a link: nothing to go back to) */
        else if (window.navigation ? navigation.canGoBack : history.length > 1) history.back();
        else location.hash = '#/home';
    }, true);
    /* The bar takes the colours of a title's page by itself (theme.css). What lies over a page gives its own here:
       { ground: '24, 24, 37', tint: '170, 178, 210' } as from window.jfColours, and null when it goes */
    window.jfDockColours = function (c) {
        if (!bar) return;
        [bar, sheet].filter(Boolean).forEach(function (el) {
            el.classList.toggle('jf-own', !!c);
            ['ground', 'tint'].forEach(function (n) {
                if (c) el.style.setProperty('--jf-' + n, c[n]);
                else el.style.removeProperty('--jf-' + n);
            });
        });
    };
    document.addEventListener('jf-window', function (e) {
        if (!bar) return;
        if (e.detail.y !== undefined) { moved(e.detail.y); return; }
        last = covered() ? 0 : window.scrollY;
        went = 0;
        root.classList.toggle('jf-dock-down', last > 60 || covered());
        fold(false);
        look();
    });
    /* Only by hand: while a page loads, it can move by itself */
    var byHand = false;
    ['touchmove', 'wheel', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { byHand = true; }, { passive: true, capture: true }); });
    window.addEventListener('scroll', function () {
        if (waiting || !bar) return;
        waiting = true;
        requestAnimationFrame(function () {
            waiting = false;
            if (!covered()) moved(Math.max(0, window.scrollY));
        });
    }, { passive: true });

    /* After watching something, and when the phone comes back to this page */
    window.addEventListener('hashchange', function (e) { if (bar && /#\/video/.test(e.oldURL)) setTimeout(askResume, 1500); });
    document.addEventListener('visibilitychange', function () { if (bar && !document.hidden && signedIn() && Date.now() - asked > 60000) askResume(); });
    window.addEventListener('hashchange', function () { went = 0; byHand = false; fold(false); show(false); if (bar) look(); else soon(); });
    document.addEventListener('viewshow', function () { last = window.scrollY; went = 0; root.classList.toggle('jf-dock-down', last > 60); soon(); });
    small.addEventListener('change', soon);
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
    /* The layout and the music bar come and go by class */
    new MutationObserver(function (all) {
        if (all.some(function (m) { return m.target === root || m.target.matches('.nowPlayingBar'); })) soon();
    }).observe(root, { attributes: true, subtree: true, attributeFilter: ['class'] });
    soon();
}());
