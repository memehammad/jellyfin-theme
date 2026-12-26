/* =====================================================================================================================
   LIQUID GLASS for Jellyfin (off by default)
   Adds a switch to the user settings menu to turn it on. While it is on, the controls that float over pictures are glass
   that bends what is behind it: the top bar, the buttons of the banner and of a title's page, and those of the hovered card.
   Not glass on purpose: badges, and anything on a plain background, where glass shows nothing.
   The lenses move: they swell and lean towards the mouse, give way to a press, and their light follows it. A drop of glass
   slides to the button under the mouse in the top bar and in the row on a card.
   Phones and touch screens get the same lenses on the banner's buttons. Their top bar is plain frosted glass, and a title's
   buttons stay as they are: they lie below the picture there.
   The choice is stored per browser. The engine (glass/engine.js) is only downloaded while it is on. Not for TVs.
   The bending needs Chrome, Edge or another Chromium browser. Safari and Firefox show light frosted glass instead.
   Lenses by quick-liquid, MIT: https://github.com/amarnath3003/quickLiquid
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfGlass) return;
    window.__jfGlass = true;

    var KEY = 'jfThemeGlass';
    var BASE = document.currentScript.src.replace(/[^/]*$/, '');
    var root = document.documentElement;

    /* Tells the Dark Reader extension that this page is already dark. It recoloured the theme and slowed scrolling. */
    var lock = document.createElement('meta');
    lock.name = 'darkreader-lock';
    document.head.appendChild(lock);

    var unmount = null;
    var host = null;
    var engine = null;
    var failed = false;

    var CARD = 'html.jf-glass:not(.jf-glass-touch) .card.card.card .cardOverlayContainer ';

    var style = document.createElement('style');
    style.textContent = [
        'html.jf-glass div#reactRoot header.MuiAppBar-root.MuiAppBar-root {',
        '  top: 8px !important; left: 12px !important; right: 12px !important; width: auto !important;',
        '  border: 0 !important; border-radius: 24px !important; overflow: visible !important;',
        '  background: transparent !important; box-shadow: none !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '}',
        'html.jf-glass:not(.jf-glass-touch) div#reactRoot header.MuiAppBar-root .MuiToolbar-root > .MuiIconButton-root:first-child {',
        '  top: 9px !important; left: 20px !important;',
        '}',
        /* The drop of glass marks the button under the mouse, so no second background */
        'html.jf-glass:not(.jf-glass-touch) header.MuiAppBar-root.MuiAppBar-root :is(.MuiButton-root, .MuiIconButton-root):hover { background: transparent !important; }',
        /* Phones and touch screens: the bar as frosted glass with a lit edge */
        'html.jf-glass.jf-glass-touch div#reactRoot header.MuiAppBar-root.MuiAppBar-root {',
        '  background: rgba(24, 24, 37, 0.42) !important;',
        '  -webkit-backdrop-filter: blur(14px) saturate(1.6) !important; backdrop-filter: blur(14px) saturate(1.6) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.12), 0 6px 24px rgba(0, 0, 0, 0.35) !important;',
        '}',
        /* Banner and title page: the round buttons, the arrows, and Play in the accent colour, the main action */
        'html.jf-glass .jf-glass-round.jf-glass-round.jf-glass-round, html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main {',
        '  background: transparent !important; border: 0 !important; box-shadow: none !important; overflow: visible !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important; opacity: 1 !important;',
        '}',
        'html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main { border-radius: 999px !important; }',
        'html.jf-glass :is(.jf-glass-round, .jf-glass-main), html.jf-glass :is(.jf-glass-round, .jf-glass-main)::before,',
        'html.jf-glass .detailButton.detailButton.jf-glass-main.jf-glass-main::after,',
        'html.jf-glass .mainDetailButtons :is(.jf-glass-round, .jf-glass-main) .detailButton-icon.detailButton-icon.detailButton-icon {',
        '  color: #fff !important; text-shadow: 0 0 3px rgba(0, 0, 0, 0.55), 0 1px 6px rgba(0, 0, 0, 0.45) !important;',
        '}',
        'html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main.jf-glass-main, html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main.jf-glass-main > * { color: #fff !important; }',
        /* What is already on (watchlist, watched, favourite) keeps the accent, as on the cards */
        'html.jf-glass .jf-glass-round:is([data-active="true"], [data-isfavorite="true"], [data-played="true"], .favorited).jf-glass-round.jf-glass-round,',
        'html.jf-glass .mainDetailButtons .jf-glass-round:is([data-active="true"], [data-isfavorite="true"], [data-played="true"]) .detailButton-icon.detailButton-icon.detailButton-icon.detailButton-icon {',
        '  color: rgb(var(--accent)) !important;',
        '}',
        'html.jf-glass .mainDetailButtons { align-items: center; filter: none; }',
        'html.jf-glass .mainDetailButtons > .jf-glass-main.jf-glass-main.jf-glass-main { height: 48px !important; min-height: 0 !important; margin: 0 14px 0 0 !important; }',
        'html.jf-glass .mainDetailButtons > .jf-glass-round.jf-glass-round {',
        '  width: 48px !important; height: 48px !important; min-width: 0 !important; padding: 0 !important; margin: 0 6px !important; border-radius: 999px !important;',
        '}',
        /* Menus: lighter frosted glass with a lit edge */
        'html.jf-glass .actionSheet.actionSheet {',
        '  background: rgba(24, 24, 37, 0.5) !important; border: 0 !important; border-radius: 20px !important;',
        '  -webkit-backdrop-filter: blur(18px) saturate(1.5) !important; backdrop-filter: blur(18px) saturate(1.5) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        /* Cards: always styled like this, so nothing changes shape while the mouse is on one. Only the card under the mouse
           has lenses: hundreds of invisible ones would slow the page down. The controls must not fade in, because a lens
           sees nothing behind a parent that is partly transparent. They swell instead. */
        CARD + '{ background: rgba(0, 0, 0, 0.2) !important; }',
        CARD + '> .cardOverlayFab-primary {',
        '  width: 48px !important; height: 48px !important; padding: 0 !important; top: 50% !important;',
        '  border-radius: 999px !important; background: transparent !important; transition: none !important; overflow: visible !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important; box-shadow: none !important;',
        '}',
        CARD + '> .cardOverlayFab-primary:hover { transform: translate(-50%, -50%) !important; }',
        CARD + '> .cardOverlayButton-br {',
        '  z-index: 2; box-sizing: border-box; height: 32px; padding: 2px; border-radius: 999px;',
        '  left: 50% !important; right: auto !important; bottom: 10px !important; transform: translateX(-50%); box-shadow: none !important;',
        '}',
        CARD + '> .cardOverlayButton-br .cardOverlayButton {',
        '  width: 28px !important; height: 28px !important; min-width: 0 !important; margin: 0 !important; padding: 0 !important;',
        '  background: transparent !important; border-radius: 999px !important;',
        '}',
        CARD + '> .cardOverlayButton-br .cardOverlayButton:hover { background: rgba(255, 255, 255, 0.22) !important; }',
        CARD + '.cardOverlayButton .cardOverlayButtonIcon.cardOverlayButtonIcon {',
        '  width: 28px !important; height: 28px !important; font-size: 18px !important; line-height: 28px !important; margin: 0 !important;',
        '  background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; transition: none !important;',
        '  color: #fff !important; text-shadow: 0 0 3px rgba(0, 0, 0, 0.55), 0 1px 6px rgba(0, 0, 0, 0.45) !important;',
        '}',
        CARD + '> .cardOverlayFab-primary .cardOverlayButtonIcon.cardOverlayButtonIcon.cardOverlayButtonIcon {',
        '  width: 48px !important; height: 48px !important; font-size: 28px !important; line-height: 48px !important;',
        '}',
        CARD + ':is([data-active="true"], [data-isfavorite="true"], [data-played="true"]) .cardOverlayButtonIcon.cardOverlayButtonIcon {',
        '  color: rgb(var(--accent)) !important;',
        '}',
        CARD + '{ transition: none !important; }',
        /* The lenses */
        '.jf-plate.jf-plate { position: absolute !important; inset: 0; z-index: -1; pointer-events: none; margin: 0; }',
        '.jf-plate .ql-content { display: none; }',
        /* A hairline of light on the edge */
        '.jf-plate::before {',
        '  content: ""; position: absolute; inset: 0; border-radius: inherit;',
        '  box-shadow: inset 0.5px 1px 0.5px rgba(255, 255, 255, 0.6), inset -0.5px -1px 0.5px rgba(255, 255, 255, 0.3), inset 0 0 0 0.5px rgba(255, 255, 255, 0.2);',
        '}',
        /* The glow under the mouse. No blend mode here: it would blind the lens. */
        '.jf-plate::after {',
        '  content: ""; position: absolute; inset: 0; opacity: 0; transition: opacity 0.25s;',
        '  background: radial-gradient(circle 60px at var(--x, 50%) var(--y, 50%), rgba(255, 255, 255, 0.2), transparent);',
        '}',
        ':hover > .jf-plate:not(.jf-plate-bar, .jf-plate-drop)::after { opacity: 1; }'
    ].join('\n');
    document.head.appendChild(style);

    function wanted() {
        try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
    }

    function supported() {
        return root.classList.contains('layout-desktop') || root.classList.contains('layout-mobile');
    }

    function touch() {
        return root.classList.contains('layout-mobile')
            || !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    }

    function loadEngine() {
        if (!engine) {
            engine = new Promise(function (resolve, reject) {
                var s = document.createElement('script');
                s.src = BASE + 'engine.js';
                s.onload = resolve;
                s.onerror = reject;
                document.head.appendChild(s);
            });
        }
        return engine;
    }

    function stop() {
        root.classList.remove('jf-glass', 'jf-glass-touch');
        clearCard();
        clearButtons();
        if (unmount) unmount();
        unmount = null;
        host = null;
    }

    function update() {
        var bar = document.querySelector('#reactRoot header.MuiAppBar-root');
        if (!wanted() || !supported() || failed || !bar) { stop(); return; }
        if (bar === host) { root.classList.add('jf-glass'); dressButtons(); return; }
        loadEngine().then(function () {
            if (!wanted() || !bar.isConnected || bar === host) return;
            stop();
            host = bar;
            root.classList.add('jf-glass');
            root.classList.toggle('jf-glass-touch', touch());
            if (!touch()) {
                unmount = window.__jfGlassMount.mount(bar, 'bar');
                window.__jfGlassMount.warm();
            }
            dressButtons();
        }, function () { failed = true; });
    }

    /* The buttons of the slide that is showing in the banner, its arrows, and the buttons on a title's page */
    var BANNER = '.slide.active .button-container > button, #slides-container .arrow';
    var TITLE = '.itemDetailPage:not(.hide) .mainDetailButtons > .detailButton';
    var glazed = new Map();

    function clearButtons() {
        glazed.forEach(function (off, el) { off(); el.classList.remove('jf-glass-round', 'jf-glass-main'); });
        glazed.clear();
    }

    function dressButtons() {
        if (!host || !window.__jfGlassMount) return;
        var now = Array.prototype.filter.call(
            document.querySelectorAll(root.classList.contains('layout-mobile') ? BANNER : BANNER + ', ' + TITLE),
            function (el) { return el.offsetWidth; });
        glazed.forEach(function (off, el) {
            if (now.indexOf(el) >= 0) return;
            off();
            el.classList.remove('jf-glass-round', 'jf-glass-main');
            glazed.delete(el);
        });
        now.forEach(function (el) {
            if (glazed.has(el)) return;
            var kind = el.classList.contains('btnPlay') ? 'main' : 'round';
            el.classList.add('jf-glass-' + kind);
            glazed.set(el, window.__jfGlassMount.mount(el, kind));
        });
    }

    new MutationObserver(function (changes) {
        if (host && changes.some(function (c) { return c.target.matches('.slide, .detailButton, .itemDetailPage'); })) dressButtons();
    }).observe(document.body, { subtree: true, attributeFilter: ['class'] });

    /* The hovered card: only one at a time has lenses */
    var card = null;
    var cardOff = null;

    function clearCard() {
        if (cardOff) cardOff();
        cardOff = card = null;
    }

    document.addEventListener('mouseover', function (e) {
        var next = e.target.closest ? e.target.closest('.card') : null;
        if (next === card) return;
        clearCard();
        if (!next || !host || touch()) return;
        card = next;
        cardOff = window.__jfGlassMount.card(
            next.querySelector('.cardOverlayContainer > .cardOverlayFab-primary'),
            next.querySelector('.cardOverlayContainer > .cardOverlayButton-br'));
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', clearCard);

    /* The switch on the user settings menu, not on the pages below it */
    function addSwitch() {
        var section = document.querySelector('#myPreferencesMenuPage:not(.hide) .verticalSection');
        if (!section || section.querySelector('.jfGlassSwitch') || !supported()) return;
        var row = document.createElement('a');
        row.className = 'emby-button listItem-border jfGlassSwitch';
        row.href = '#';
        row.style.cssText = 'display:block;margin:0;padding:0';
        row.setAttribute('role', 'switch');
        row.innerHTML = '<div class="listItem"><span class="material-icons listItemIcon listItemIcon-transparent water_drop" aria-hidden="true"></span>'
            + '<div class="listItemBody"><div class="listItemBodyText"></div></div></div>';
        var text = row.querySelector('.listItemBodyText');
        function label() {
            text.textContent = 'Liquid Glass: ' + (wanted() ? 'On' : 'Off');
            row.setAttribute('aria-checked', String(wanted()));
        }
        row.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            try { localStorage.setItem(KEY, wanted() ? '0' : '1'); } catch (err) { /* storage blocked: stays off */ }
            label();
            update();
        });
        label();
        section.appendChild(row);
    }

    function check() { update(); addSwitch(); }

    /* Jellyfin swaps pages, and sometimes the bar, without reloading */
    var timer = 0;
    function soon() {
        clearTimeout(timer);
        check();
        timer = setTimeout(check, 1000);
    }
    document.addEventListener('viewshow', soon);
    window.addEventListener('hashchange', soon);
    soon();

    /* Browsers keep these files for 10 minutes. Ask for newer ones once the page is up, so that a change shows on the
       next reload. Unchanged files are not downloaded again. */
    setTimeout(function () {
        ['../theme.css', 'glass.js'].concat(engine ? 'engine.js' : []).forEach(function (file) {
            fetch(new URL(file, BASE), { cache: 'no-cache' }).catch(function () { /* offline: keep the old one */ });
        });
    }, 5000);
}());
