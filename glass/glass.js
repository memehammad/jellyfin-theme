/* =====================================================================================================================
   LIQUID GLASS for Jellyfin (off by default)
   "Liquid Glass" in the user settings menu turns it on and off. The controls that float over pictures are glass
   that bends what is behind it: the top bar, the buttons of the banner and of a title's page, and those of the hovered card.
   Not glass on purpose: badges, and anything on a plain background, where glass shows nothing.
   Phones and touch screens get the same glass on the banner's buttons. Their top bar is plain frosted glass, and a title's
   buttons stay as they are: they lie below the picture there.
   The choice is stored per browser. The engine (glass/engine.js) is only downloaded while it is on. Not for TVs.
   Buttons by Bilal Gürsen, MIT: https://github.com/bilalgursen/liquid-glass
   Top bar by quick-liquid, MIT: https://github.com/amarnath3003/quickLiquid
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

    /* Not glass, but this file is the one that updates itself: the picture behind a title's page in the TV layout */
    var tv = document.createElement('script');
    tv.src = BASE + '../tv-backdrop.js';
    document.head.appendChild(tv);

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
        /* The glass is cut to the button's shape at once, so the shape must not still be on its way */
        '  transition: none !important;',
        '}',
        /* One that goes is swallowed by its neighbour, which slides over it */
        'html.jf-glass .mainDetailButtons > .detailButton.jf-glass-round.jf-glass-round.jf-glass-round {',
        '  transition: display 0.7s allow-discrete, margin 0.7s var(--jf-spring), transform 0.42s cubic-bezier(0.5, 0, 0.3, 1), opacity 0.16s ease 0.26s !important;',
        '}',
        'html.jf-glass .mainDetailButtons > .detailButton.jf-glass-round.jf-glass-round:is(.hide, [style*="display: none"]),',
        'html.jf-glass .mainDetailButtons:has(button[data-played].playstatebutton-played) > .watchlist-icon.jf-glass-round.jf-glass-round.jf-glass-round {',
        '  margin: 0 -54px 0 6px !important; transform: scale(0.35); opacity: 0 !important;',
        '}',
        '@starting-style { html.jf-glass .mainDetailButtons > .detailButton.jf-glass-round.jf-glass-round.jf-glass-round {',
        '  margin: 0 -54px 0 6px !important; transform: scale(0.35); opacity: 0 !important;',
        '} }',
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
        /* The tube that shows how far something is watched: clear glass with the accent colour standing in it */
        'html.jf-glass .itemProgressBar.jf-glass-tube.jf-glass-tube {',
        '  height: 14px; background: transparent !important; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35) !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important; position: relative;',
        '}',
        'html.jf-glass .jf-glass-tube > .itemProgressBarForeground {',
        '  position: absolute; left: 3px; top: 3px; bottom: 3px; height: auto; max-width: calc(100% - 6px); min-width: 8px; border-radius: 99px;',
        '  background: linear-gradient(rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0) 60%, rgba(255, 255, 255, 0.28)), rgba(var(--accent), 0.8) !important;',
        '  box-shadow: 0 0 10px rgba(var(--accent), 0.6), inset 0 -1px 2px rgba(120, 30, 45, 0.35), inset -3px 0 3px -2px rgba(255, 255, 255, 0.9) !important;',
        '}',
        /* Light on the tube: a sharp streak above, a faint one below, and the edge of the glass */
        'html.jf-glass .jf-glass-tube::after {',
        '  content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 2;',
        '  background: linear-gradient(rgba(255, 255, 255, 0) 12%, rgba(255, 255, 255, 0.6) 20%, rgba(255, 255, 255, 0.12) 42%, rgba(255, 255, 255, 0) 52%) 50% 0 / calc(100% - 12px) 100% no-repeat;',
        '  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.34), inset 0 1.5px 1px rgba(255, 255, 255, 0.45), inset 0 -3px 4px -2px rgba(255, 255, 255, 0.3);',
        '}',
        /* On the hovered card the tube draws together in the middle and opens into the row of buttons */
        'html.jf-glass:not(.jf-glass-touch) .card.card:hover .cardScalable .itemProgressBar {',
        '  clip-path: inset(0 calc(50% - 40px) round 30px) !important; opacity: 0 !important;',
        '  transition: clip-path 0.22s cubic-bezier(0.5, 0, 0.3, 1), opacity 0.1s ease 0.14s !important;',
        '}',
        'html.jf-glass:not(.jf-glass-touch) .card.card.card:hover .cardOverlayButton-br > .cardOverlayButton.cardOverlayButton { animation: none; }',
        'html.jf-glass:not(.jf-glass-touch) .card.card:hover .cardOverlayContainer > .cardOverlayButton-br { animation: jf-open 0.5s var(--jf-spring) backwards; }',
        '@keyframes jf-open { from { transform: translateX(-50%) scale(0.7, 0.35); } }',
        /* Pause and the dots on the banner */
        'html.jf-glass .pause-button.jf-glass-round.jf-glass-round.jf-glass-round { padding: 8px; margin: -8px; box-sizing: content-box; border-radius: 999px !important; }',
        'html.jf-glass .dots-container.jf-glass-row {',
        '  position: absolute; background: transparent !important; border-radius: 999px !important; padding: 8px 20px 14px; margin: -8px -20px -14px; overflow: visible !important;',
        '}',
        'html.jf-glass .dots-container.jf-glass-row > .dot { transition: width 0.5s var(--jf-spring), background-color 0.3s !important; }',
        'html.jf-glass .dots-container.jf-glass-row > .dot.active { width: 20px !important; transform: none !important; border-radius: 99px !important; }',
        'html.jf-glass .dots-container.jf-glass-row ~ .media-bar-progress-bar, html.jf-glass .media-bar-progress-bar:has(~ .jf-glass-row) {',
        '  height: 3px !important; clip-path: inset(0 14px round 99px); pointer-events: none;',
        '}',
        /* Menus: a frosted lens that unfolds. It must never be partly transparent, that would blind it. */
        'html.jf-glass :is(.actionSheet, .MuiMenu-paper).jf-glass-menu.jf-glass-menu.jf-glass-menu {',
        '  background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '  isolation: isolate; opacity: 1 !important; will-change: auto !important; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        'html.jf-glass .actionSheet.jf-glass-menu.jf-glass-menu[style*="scaleup"] { animation: jf-unfold 0.45s var(--jf-spring) !important; }',
        '@keyframes jf-unfold { from { transform: scale(0.6, 0.4); } }',
        '@media (prefers-reduced-motion: reduce) { html.jf-glass :is(.actionSheet, .cardOverlayButton-br, .detailButton) { animation: none !important; transition: none !important; } }',
        /* Menus without a lens (phones): lighter frosted glass with a lit edge */
        'html.jf-glass .actionSheet.actionSheet {',
        '  background: rgba(24, 24, 37, 0.5) !important; border: 0 !important; border-radius: 20px !important;',
        '  -webkit-backdrop-filter: blur(18px) saturate(1.5) !important; backdrop-filter: blur(18px) saturate(1.5) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        /* Cards: always styled like this, so nothing changes shape while the mouse is on one. Only the card under the mouse
           has glass. */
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
        CARD + '> .cardOverlayButton-br > .cardOverlayButton.cardOverlayButton {',
        '  transition: display 0.45s allow-discrete, margin 0.45s var(--jf-spring), transform 0.3s ease, opacity 0.2s ease !important;',
        '}',
        'html.jf-glass:not(.jf-glass-touch) .card.card.card:has(button[data-played="true"]) .cardOverlayContainer > .cardOverlayButton-br > .watchlist-button.watchlist-button {',
        '  margin: 0 -28px 0 0 !important; transform: scale(0.2); opacity: 0;',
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
        /* Icons are black or white after what is behind the glass, as in the library */
        CARD + '[data-glass-tone="light"] .cardOverlayButtonIcon.cardOverlayButtonIcon.cardOverlayButtonIcon {',
        '  color: #171717 !important; text-shadow: none !important;',
        '}',
        CARD + ':is([data-active="true"], [data-isfavorite="true"], [data-played="true"]) .cardOverlayButtonIcon.cardOverlayButtonIcon.cardOverlayButtonIcon.cardOverlayButtonIcon {',
        '  color: rgb(var(--accent)) !important;',
        '}',
        CARD + '{ transition: none !important; }',
        /* The top bar's lenses. No blend mode in them, and no partly transparent parent: it would blind them. */
        '.jf-plate.jf-plate { position: absolute !important; inset: 0; z-index: -1; pointer-events: none; margin: 0; }',
        '.jf-plate .ql-content { display: none; }',
        /* Jellyfin keeps its closed menus in the page */
        '.MuiPopover-root[aria-hidden="true"] .jf-plate { display: none; }',
        /* Some browsers let the lens show past its round ends */
        '.jf-plate > .ql-lens { clip-path: inset(0 round 999px); }',
        '.jf-plate-bar > .ql-lens { clip-path: inset(0 round 24px); }',
        '.jf-plate-menu > .ql-lens { clip-path: inset(0 round 20px); }',
        /* A hairline of light on the edge */
        '.jf-plate::before {',
        '  content: ""; position: absolute; inset: 0; border-radius: inherit;',
        '  box-shadow: inset 0.5px 1px 0.5px rgba(255, 255, 255, 0.6), inset -0.5px -1px 0.5px rgba(255, 255, 255, 0.3), inset 0 0 0 0.5px rgba(255, 255, 255, 0.2);',
        '}'
    ].join('\n');
    document.head.appendChild(style);

    function wanted() {
        try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
    }

    function supported() {
        return (root.classList.contains('layout-desktop') || root.classList.contains('layout-mobile'))
            && !!window.WebGL2RenderingContext;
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
        clearTubes();
        menus.forEach(function (off, el) { off(); el.classList.remove('jf-glass-menu'); });
        menus.clear();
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
            unmount = touch() ? null : window.__jfGlassMount.bar(bar);
            dressButtons();
            lookAround();
        }, function () { failed = true; });
    }

    /* The buttons of the slide that is showing in the banner, its arrows, and the buttons on a title's page */
    var BANNER = '.slide.active .button-container > button, #slides-container > :is(.arrow, .pause-button, .dots-container)';
    var TITLE = '.itemDetailPage:not(.hide) .mainDetailButtons > .detailButton';
    var glazed = new Map();

    function clearButtons() {
        glazed.forEach(function (off, el) { off(); el.classList.remove('jf-glass-round', 'jf-glass-main', 'jf-glass-row'); });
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
            el.classList.remove('jf-glass-round', 'jf-glass-main', 'jf-glass-row');
            glazed.delete(el);
        });
        now.forEach(function (el) {
            if (glazed.has(el)) return;
            var kind = el.classList.contains('btnPlay') ? 'main' : el.classList.contains('dots-container') ? 'row' : 'round';
            el.classList.add('jf-glass-' + kind);
            glazed.set(el, window.__jfGlassMount.button(el, kind));
        });
    }

    new MutationObserver(function (changes) {
        if (host && changes.some(function (c) { return c.target.matches('.slide, .detailButton, .itemDetailPage'); })) dressButtons();
    }).observe(document.body, { subtree: true, attributeFilter: ['class'] });

    /* A pressed button is squeezed and springs back, and its neighbours give way like drops on a surface */
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.addEventListener('click', function (e) {
        var pressed = host && e.target.closest && e.target.closest('.jf-glass-round, .jf-glass-main, .cardOverlayButton-br > .cardOverlayButton');
        if (!pressed || calm.matches || !pressed.matches('.mainDetailButtons > *, .button-container > *, .cardOverlayButton-br > *')) return;
        var all = Array.prototype.filter.call(pressed.parentElement.children, function (el) { return el.offsetWidth; });
        var at = all.indexOf(pressed);
        var room = pressed.matches('.cardOverlayButton') ? 0.35 : 1;
        all.forEach(function (el, i) {
            var away = i - at;
            if (!away) {
                el.animate({ transform: ['scale(1)', 'scale(0.82, 0.88)', 'scale(1.2, 1.12)', 'scale(0.94, 0.97)', 'scale(1.03)', 'scale(1)'] },
                    { duration: 620, easing: 'ease-in-out' });
            } else if (Math.abs(away) < 4) {
                var push = Math.sign(away) * 9 * room / Math.abs(away);
                el.animate({ translate: ['0', push + 'px', -push * 0.35 + 'px', push * 0.12 + 'px', '0'] },
                    { duration: 560, delay: 60 * Math.abs(away), easing: 'ease-in-out' });
            }
        });
        /* The page's picture lies differently behind them once all have come to rest */
        setTimeout(function () { all.forEach(function (el) { el.dispatchEvent(new Event('glass-measure')); }); }, 900);
    }, true);

    /* The tubes, from the first time they are near the screen. They keep their glass when scrolled away: grinding it
       again each time made scrolling stutter. */
    var tubes = new Map();
    var seen = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            var el = entry.target;
            if (!entry.isIntersecting || !host || !el.isConnected || tubes.get(el)) return;
            seen.unobserve(el);
            el.classList.add('jf-glass-tube');
            tubes.set(el, window.__jfGlassMount.button(el, 'tube'));
        });
    }, { rootMargin: '200px' });

    function clearTubes() {
        tubes.forEach(function (off, el) { if (off) off(); seen.unobserve(el); el.classList.remove('jf-glass-tube'); });
        tubes.clear();
    }

    /* The menus that open over the page */
    var menus = new Map();

    function dressMenus() {
        document.querySelectorAll('.dialogContainer > .actionSheet, .MuiMenu-paper').forEach(function (el) {
            /* One that scrolls as a whole would carry its lens away */
            if (menus.has(el) || el.matches('.MuiMenu-paper') && el.scrollHeight > el.clientHeight + 1) return;
            el.classList.add('jf-glass-menu');
            menus.set(el, window.__jfGlassMount.menu(el));
        });
    }

    function lookAround() {
        if (!host || !window.__jfGlassMount) return;
        if (!touch()) dressMenus();
        tubes.forEach(function (off, el) {
            if (el.isConnected) return;
            if (off) off();
            seen.unobserve(el);
            tubes.delete(el);
        });
        document.querySelectorAll('.card .itemProgressBar').forEach(function (el) {
            if (tubes.has(el)) return;
            tubes.set(el, null);
            seen.observe(el);
        });
    }

    var looking = 0;
    new MutationObserver(function (changes) {
        if (!host) return;
        menus.forEach(function (off, el) { if (!el.isConnected) { off(); menus.delete(el); } });
        if (!touch() && changes.some(function (c) { return c.addedNodes.length && (c.target === document.body || c.target.matches('.dialogContainer')); })) dressMenus();
        if (!looking) looking = setTimeout(function () { looking = 0; lookAround(); }, 300);
    }).observe(document.body, { subtree: true, childList: true });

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
        ['../theme.css', '../tv-backdrop.js', 'glass.js'].concat(engine ? 'engine.js' : []).forEach(function (file) {
            fetch(new URL(file, BASE), { cache: 'no-cache' }).catch(function () { /* offline: keep the old one */ });
        });
    }, 5000);
}());
