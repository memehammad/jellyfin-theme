/* =====================================================================================================================
   LIQUID GLASS for Jellyfin (off by default)
   "Liquid Glass" in the user settings menu turns it on and off. The controls that float over pictures are glass
   that bends what is behind it: the top bar, the buttons of the banner and of a title's page, and those of the hovered card.
   So are the small things on every card in view: how many episodes are left, the tick and, on phones, the card's button.
   Not glass on purpose: anything on a plain background, where glass shows nothing.
   Phones and touch screens get the same glass on the banner's buttons. Their top bar is plain frosted glass, and a title's
   buttons stay as they are: they lie below the picture there.
   The TV layout (Jellyfin Media Player) gets the same glass on a title's buttons, the banner and the capsules at the top.
   There is no mouse there: the button in focus is lit instead.
   The bar that shows what is playing, dialogs, a library's filter, sort and view menus and the player's controls have
   the buttons' glass too. On phones those are frosted glass in plain CSS.
   The choice is stored per browser. The engine (glass/engine.js) is only downloaded while it is on.
   Buttons by Bilal Gürsen, MIT: https://github.com/bilalgursen/liquid-glass
   Top bar by quick-liquid, MIT: https://github.com/amarnath3003/quickLiquid
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfGlass) return;
    window.__jfGlass = true;

    var KEY = 'jfThemeGlass';
    /* The experimental glass: a second switch that shows while the first is on. It has an engine of its own (lab.js). */
    var LAB = 'jfThemeGlassLab';
    var BASE = document.currentScript.src.replace(/[^/]*$/, '');
    var root = document.documentElement;

    /* Tells the Dark Reader extension that this page is already dark. It recoloured the theme and slowed scrolling. */
    var lock = document.createElement('meta');
    lock.name = 'darkreader-lock';
    document.head.appendChild(lock);

    /* Not glass, but this file is the one that updates itself: the pages of films, shows and people */
    var title = document.createElement('script');
    title.src = BASE + '../title-page.js';
    document.head.appendChild(title);

    /* Not glass either: the light (light.js), with a switch of its own */
    var light = document.createElement('script');
    light.src = BASE + '../light.js';
    document.head.appendChild(light);

    /* Nor this: posters are made ready on the server while nobody touches the page (administrators only) */
    var warm = document.createElement('script');
    warm.src = BASE + '../poster-warm.js';
    document.head.appendChild(warm);

    /* Nor these: a field on the home page that asks Seerr for films and shows, and what was asked for as it downloads */
    var way = document.createElement('script');
    way.src = BASE + '../on-the-way.js';
    document.head.appendChild(way);
    /* The window of a title that is not there yet looks like its page, and becomes it */
    var titleWindow = document.createElement('script');
    titleWindow.src = BASE + '../title-window.js';
    document.head.appendChild(titleWindow);
    var request = document.createElement('script');
    request.src = BASE + '../request.js';
    document.head.appendChild(request);

    /* Nor this: "Something's wrong" on the pages of films and episodes */
    var report = document.createElement('script');
    report.src = BASE + '../report.js';
    document.head.appendChild(report);

    /* Nor this: "Invite a friend" in the menu behind your picture */
    var invite = document.createElement('script');
    invite.src = BASE + '../invite.js';
    document.head.appendChild(invite);

    /* Nor these: colour, search page, quick jump and more */
    var extras = document.createElement('script');
    extras.src = BASE + '../extras.js';
    document.head.appendChild(extras);
    /* The floating bar at the bottom of phones */
    var phoneBar = document.createElement('script');
    phoneBar.src = BASE + '../phone-bar.js';
    document.head.appendChild(phoneBar);
    /* The video player on touch screens */
    var player = document.createElement('script');
    player.src = BASE + '../player.js';
    document.head.appendChild(player);
    /* One page melts into the next */
    var moves = document.createElement('script');
    moves.src = BASE + '../moves.js';
    document.head.appendChild(moves);
    /* Coming back shows what was there */
    var kept = document.createElement('script');
    kept.src = BASE + '../kept.js';
    document.head.appendChild(kept);

    var unmount = null;
    var host = null;
    var dressedBy = null;
    /* The files that are loading or loaded */
    var loads = {};
    var failed = false;
    /* The experimental glass did not load: the normal one takes its place */
    var labFailed = false;

    /* What has small glass on every card in view */
    var BADGE = 'html.jf-glass .card .cardIndicators > :is(.countIndicator, .playedIndicator).indicator.indicator ';
    /* (Libraries keep them in a row, the home and title pages lay each one on the poster by itself) */
    var PHONE_BUTTON = 'html.jf-glass.jf-glass-touch.layout-mobile .card.card.card :is(.cardOverlayButton-br > .cardOverlayButton, .cardOverlayButton-br.cardOverlayButton) ';
    var REMOVE = 'html.jf-glass:not(.jf-glass-touch) .card.card.card .cardOverlayContainer > .remove-continue-button.remove-continue-button ';
    var SMALL_CSS = ':is(' + [BADGE, PHONE_BUTTON, REMOVE].map(function (s) { return s.trim(); }).join(', ') + ')';
    var CARD = 'html.jf-glass:not(.jf-glass-touch) .card.card.card .cardOverlayContainer ';

    var FROSTED = '  background: rgba(24, 24, 37, 0.5) !important; -webkit-backdrop-filter: blur(8px) saturate(1.5) !important; backdrop-filter: blur(8px) saturate(1.5) !important;'
        + ' box-shadow: inset 0 0.5px 0.5px rgba(255, 255, 255, 0.5), inset 0 0 0 0.5px rgba(255, 255, 255, 0.25), 0 1px 4px rgba(0, 0, 0, 0.3) !important;';

    var style = document.createElement('style');
    style.textContent = [
        'html.jf-glass div#reactRoot header.MuiAppBar-root.MuiAppBar-root {',
        '  top: 8px !important; left: 12px !important; right: 12px !important; width: auto !important;',
        '  border: 0 !important; border-radius: 24px !important; overflow: visible !important;',
        '  background: transparent !important; box-shadow: none !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '}',
        'html.jf-glass:not(.jf-glass-touch) div#reactRoot header.MuiAppBar-root .MuiToolbar-root > .MuiIconButton-root:first-child:has(+ .MuiStack-root) {',
        '  top: 12px !important; left: 20px !important;',
        '}',
        /* The drop of glass marks the button under the mouse, so no second background */
        'html.jf-glass:not(.jf-glass-touch) header.MuiAppBar-root.MuiAppBar-root :is(.MuiButton-root, .MuiIconButton-root):hover { background: transparent !important; }',
        /* (Plugins put their buttons in a box with a ground of its own: on glass they stand like the others) */
        'html.jf-glass header.MuiAppBar-root .headerRight.headerRight { background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; filter: none; }',
        /* Phones and touch screens: the bar as frosted glass with a lit edge */
        'html.jf-glass.jf-glass-touch div#reactRoot header.MuiAppBar-root.MuiAppBar-root {',
        '  background: rgba(24, 24, 37, 0.42) !important;',
        '  -webkit-backdrop-filter: blur(14px) saturate(1.6) !important; backdrop-filter: blur(14px) saturate(1.6) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.12), 0 6px 24px rgba(0, 0, 0, 0.35) !important;',
        '}',
        /* TV: the capsules at the top hold the glass, so no frosted background of their own */
        'html.jf-glass.layout-tv .skinHeader :is(.headerRight, .headerTabs).headerRight, html.jf-glass.layout-tv .skinHeader .headerTabs.headerTabs {',
        '  position: relative; isolation: isolate; overflow: visible !important; background: transparent !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '}',
        'html.jf-glass.layout-tv .skinHeader .headerLeft > :is(.headerBackButton, .headerHomeButton) { position: relative; isolation: isolate; overflow: visible !important; border-radius: 999px !important; margin-right: 0.35em; }',
        'html.jf-glass.layout-tv .skinHeader .headerLeft > :is(.headerBackButton, .headerHomeButton):focus { outline: 2px solid rgba(255, 255, 255, 0.9) !important; outline-offset: -2px; transform: none !important; }',
        /* TV: no mouse, so the button in focus is lit: a ring of light and a little larger */
        'html.jf-glass.layout-tv :is(.jf-glass-round, .jf-glass-main).jf-glass-round:focus, html.jf-glass.layout-tv .jf-glass-main.jf-glass-main:focus {',
        '  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.9), 0 0 18px rgba(var(--accent), 0.7) !important; transform: scale(1.12);',
        '}',
        /* TV: the buttons grow with the TV layout's larger text */
        'html.jf-glass.layout-tv .mainDetailButtons > .jf-glass-round.jf-glass-round.jf-glass-round { width: 2.5em !important; height: 2.5em !important; margin: 0 0.3em !important; }',
        'html.jf-glass.layout-tv .mainDetailButtons > .jf-glass-main.jf-glass-main.jf-glass-main.jf-glass-main { height: 2.5em !important; padding: 0 1.1em !important; margin: 0 0.6em 0 0 !important; }',
        'html.jf-glass.layout-tv .skinHeader .headerRight .headerButton:focus { background: rgba(255, 255, 255, 0.22) !important; border-radius: 999px; }',
        /* Banner and title page: the round buttons, the arrows, and Play in the accent colour, the main action */
        'html.jf-glass .jf-glass-round.jf-glass-round.jf-glass-round, html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main {',
        '  background: transparent !important; border: 0 !important; box-shadow: none !important; overflow: visible !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important; opacity: 1 !important;',
        /* The glass is cut to the button's shape at once, so the shape must not still be on its way */
        '  transition: none !important;',
        '}',
        /* One that goes is swallowed by its neighbour, which slides over it */
        'html.jf-glass .mainDetailButtons > .detailButton.jf-glass-round.jf-glass-round.jf-glass-round {',
        '  transition: display 0.42s allow-discrete, margin 0.42s cubic-bezier(0.3, 0.9, 0.3, 1.1), transform 0.36s cubic-bezier(0.5, 0, 0.3, 1), opacity 0.14s ease 0.2s !important;',
        '}',
        'html.jf-glass .mainDetailButtons > .detailButton.jf-glass-round.jf-glass-round:is(.hide, [style*="display: none"]),',
        'html.jf-glass .mainDetailButtons:has(button[data-played].playstatebutton-played) > .watchlist-icon.jf-glass-round.jf-glass-round.jf-glass-round {',
        '  margin: 0 -54px 0 6px !important; transform: scale(0.35); opacity: 0 !important;',
        '}',
        '@starting-style { html.jf-glass .mainDetailButtons > .detailButton.jf-glass-round.jf-glass-round.jf-glass-round {',
        '  margin: 0 -54px 0 6px !important; transform: scale(0.35); opacity: 0 !important;',
        '} }',
        'html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main { border-radius: 999px !important; }',
        /* No glass drawn: the browser has no WebGL, or lost it. Then they are frosted. */
        'html.jf-glass :is(.jf-glass-round, .jf-glass-main, .jf-glass-row):is(.jf-glass-round, .jf-glass-main, .jf-glass-row):is(.jf-glass-round, .jf-glass-main, .jf-glass-row):not([data-glass-ready]) {',
        FROSTED,
        '}',
        'html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main:not([data-glass-ready]) { background: rgba(var(--accent), 0.55) !important; }',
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
        /* How far something is watched: a bead of light at the end of the slim bar */
        'html.jf-glass .itemProgressBar, html.jf-glass .card .itemLinearProgress.itemLinearProgress.itemLinearProgress { height: 6px; background: rgba(20, 20, 30, 0.4) !important; -webkit-backdrop-filter: blur(8px) saturate(1.4); backdrop-filter: blur(8px) saturate(1.4); box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.4), 0 1px 3px rgba(0, 0, 0, 0.35); }',
        'html.jf-glass .itemProgressBarForeground, html.jf-glass .card .itemLinearProgress > .MuiLinearProgress-bar.MuiLinearProgress-bar.MuiLinearProgress-bar { min-width: 6px; background: radial-gradient(circle at calc(100% - 3px) 50%, #fff 0 1px, rgba(255, 255, 255, 0) 7px), rgb(var(--accent)); }',
        /* (Short bars on phones: there the light at the end would be all there is to see) */
        'html.jf-glass.jf-glass-touch .card .itemLinearProgress > .MuiLinearProgress-bar.MuiLinearProgress-bar.MuiLinearProgress-bar { background: rgb(var(--accent)); }',
        /* Pause and the dots on the banner */
        'html.jf-glass .pause-button.jf-glass-round.jf-glass-round.jf-glass-round { padding: 8px; margin: -8px; box-sizing: content-box; border-radius: 999px !important; }',
        'html.jf-glass .dots-container.jf-glass-row {',
        '  background: transparent !important; border-radius: 999px !important; padding: 9px 9px !important; margin: 0 0 8px; overflow: visible !important;',
        '}',
        /* On a wide window they hang on their right end, which stays where it was */
        'html.jf-glass.layout-desktop .dots-container.jf-glass-row { margin: -9px -9px 0 0; }',
        /* Small glass on cards: the buttons on phones, how many episodes are left, the tick, and "remove" */
        SMALL_CSS + '{',
        '  position: relative; isolation: isolate; box-sizing: border-box; overflow: visible !important; border: 0 !important; border-radius: 999px !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '  box-shadow: inset 0 0.5px 0.5px rgba(255, 255, 255, 0.5), inset 0 0 0 0.5px rgba(255, 255, 255, 0.2), 0 1px 4px rgba(0, 0, 0, 0.3) !important;',
        '}',
        BADGE + '{',
        '  display: flex; align-items: center; justify-content: center; width: auto !important; min-width: 24px; height: 24px !important; margin: 7px 7px 0 0 !important; padding: 0 7px !important;',
        '  font-size: 13px !important; line-height: 1 !important; background: rgba(var(--accent), 0.6) !important; color: #fff !important; text-shadow: 0 0 2px rgba(0, 0, 0, 0.6), 0 1px 3px rgba(0, 0, 0, 0.5);',
        '}',
        'html.jf-glass .card .cardIndicators > .playedIndicator.playedIndicator.playedIndicator { width: 24px !important; padding: 0 !important; }',
        BADGE + '> :is(svg, .material-icons) { width: 16px; height: 16px; font-size: 16px; color: #fff; }',
        PHONE_BUTTON + '{',
        '  width: 36px !important; height: 36px !important; min-width: 0 !important; margin: 0 8px 8px 0 !important; padding: 0 !important; color: #fff !important; background: rgba(17, 17, 27, 0.4) !important;',
        '}',
        PHONE_BUTTON.trim() + '.cardOverlayButton-br { position: absolute; }',
        PHONE_BUTTON.trim() + '.cardOverlayButton-centered { margin: -18px 0 0 -18px !important; }',
        PHONE_BUTTON + '> .cardOverlayButtonIcon.cardOverlayButtonIcon.cardOverlayButtonIcon {',
        '  width: 36px !important; height: 36px !important; margin: 0 !important; font-size: 22px !important; line-height: 36px !important;',
        '  color: inherit !important; background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; text-shadow: 0 0 3px rgba(0, 0, 0, 0.55), 0 1px 5px rgba(0, 0, 0, 0.45);',
        '}',
        PHONE_BUTTON + '> svg { width: 22px; height: 22px; filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.5)); }',
        PHONE_BUTTON + '[data-glass-tone="light"] { color: #171717 !important; }',
        PHONE_BUTTON + '[data-glass-tone="light"] > * { text-shadow: none; filter: none; }',
        REMOVE + '{ position: absolute; width: 30px !important; height: 30px !important; min-width: 0 !important; margin: 0 !important; padding: 0 !important; background: transparent !important; color: #fff !important; }',
        REMOVE + '> .material-icons { font-size: 18px !important; line-height: 30px !important; background: transparent !important; color: inherit !important; text-shadow: 0 0 3px rgba(0, 0, 0, 0.55); }',
        REMOVE + '[data-glass-tone="light"] { color: #171717 !important; }',
        /* Once the glass is drawn, it brings its own body and light */
        SMALL_CSS + '[data-glass-ready] { background: transparent !important; box-shadow: none !important; }',
        /* (The mark on an entry and the lines end before the bent rim) */
        'html.jf-glass .jf-glass-sheet .actionSheetMenuItem.actionSheetMenuItem.actionSheetMenuItem { border: 0 solid transparent !important; border-width: 0 6px !important; background-clip: padding-box !important; }',
        'html.jf-glass .jf-glass-sheet .actionsheetDivider { margin-left: 8px; margin-right: 8px; }',
        /* Menus unfold (see unfold(): out of the button, in place of Jellyfin's own ways) */
        'html.jf-glass .dialogContainer > .actionSheet.actionSheet[style*="scaleup"] { animation: none !important; }',
        'html.jf-glass .actionSheet .actionSheetMenuItem:is(:hover, :focus) { background: rgba(255, 255, 255, 0.14) !important; color: #fff !important; box-shadow: none !important; }',
        /* Phones: the title page's buttons lie on a plain ground, so they are lit glass without a lens */
        'html.jf-glass.jf-glass-touch .mainDetailButtons.mainDetailButtons > .detailButton {',
        '  background: linear-gradient(rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05)) !important; color: #fff !important;',
        '  box-shadow: inset 0 1px 0.5px rgba(255, 255, 255, 0.45), inset 0 -1px 0.5px rgba(255, 255, 255, 0.16), inset 0 0 0 0.5px rgba(255, 255, 255, 0.2), 0 4px 14px rgba(0, 0, 0, 0.3) !important;',
        '}',
        'html.jf-glass.jf-glass-touch .mainDetailButtons.mainDetailButtons > .btnPlay.detailButton { background: linear-gradient(rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0) 60%), rgba(var(--accent), 0.62) !important; }',
        'html.jf-glass.jf-glass-touch .mainDetailButtons.mainDetailButtons > .btnPlay.detailButton :is(.material-icons, span), html.jf-glass.jf-glass-touch .mainDetailButtons.mainDetailButtons > .btnPlay.detailButton::after { color: #fff !important; }',
        '@media (prefers-reduced-motion: reduce) { html.jf-glass :is(.actionSheet, .cardOverlayButton-br, .detailButton) { animation: none !important; transition: none !important; } }',
        /* Menus without a lens (phones): lighter frosted glass with a lit edge */
        'html.jf-glass .actionSheet.actionSheet {',
        '  background: rgba(24, 24, 37, 0.5) !important; border: 0 !important; border-radius: 20px !important;',
        '  -webkit-backdrop-filter: blur(18px) saturate(1.5) !important; backdrop-filter: blur(18px) saturate(1.5) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        /* A library's filter, sort and view menus, until or without a lens */
        'html.jf-glass .MuiPopover-paper.MuiPopover-paper:not(.MuiMenu-paper) {',
        '  background: rgba(24, 24, 37, 0.5) !important; border: 0 !important; border-radius: 20px !important;',
        '  -webkit-backdrop-filter: blur(18px) saturate(1.5) !important; backdrop-filter: blur(18px) saturate(1.5) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        'html.jf-glass .MuiPopover-paper:not(.MuiMenu-paper) .MuiAccordion-root.MuiAccordion-root { background: transparent !important; }',
        /* Menus: the same frosted glass as Jellyfin's other menus (.actionSheet above) */
        'html.jf-glass .MuiPaper-root.MuiPopover-paper.MuiMenu-paper.MuiMenu-paper {',
        '  background: rgba(24, 24, 37, 0.5) !important; border: 0 !important; border-radius: 20px !important;',
        '  -webkit-backdrop-filter: blur(18px) saturate(1.5) !important; backdrop-filter: blur(18px) saturate(1.5) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        /* What is playing: a bar like the one at the top */
        'html.jf-glass .appfooter:has(> .nowPlayingBar) { background: transparent !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }',
        'html.jf-glass .appfooter > .nowPlayingBar {',
        '  position: relative; isolation: isolate; margin: 0 12px 8px; border-radius: 24px; background: rgba(24, 24, 37, 0.42);',
        '  -webkit-backdrop-filter: blur(14px) saturate(1.6); backdrop-filter: blur(14px) saturate(1.6);',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.12), 0 6px 24px rgba(0, 0, 0, 0.35);',
        '}',
        /* (As near to its glass as it gets, for the time the page scrolls) */
        'html.jf-glass:not(.jf-glass-touch) .appfooter > .nowPlayingBar { background: rgba(24, 24, 37, 0.36); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); }',
        'html.jf-glass.layout-tv .skinHeader .headerLeft > :is(.headerBackButton, .headerHomeButton):not([data-glass-ready]) { background: rgba(24, 24, 37, 0.3) !important; -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); }',
        'html.jf-glass:not(.jf-glass-touch) .appfooter > .nowPlayingBar[data-glass-ready] { background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; }',
        'html.jf-glass .nowPlayingBar .nowPlayingBarTop { background: transparent !important; }',
        /* (Its line of time ends before the round corners) */
        'html.jf-glass .nowPlayingBar .nowPlayingBarPositionContainer { left: 20px !important; right: 20px !important; width: auto !important; }',
        'html.jf-glass .nowPlayingBar .nowPlayingBarInfoContainer { padding-left: 12px; }',
        /* The player: its controls and its top bar float over the film. Only frosted, by the browser itself: glass that copies
           a running film with every frame makes it stutter. */
        /* (A box that is about to fade is a page of its own to the browser, and glass in it cannot see the film.) */
        'html.jf-glass .videoOsdBottom.videoOsdBottom { background: none !important; will-change: auto !important; }',
        /* (On a TV the title stands there without a bar.) */
        'html.jf-glass:not(.layout-tv) .skinHeader.osdHeader.osdHeader { background: none !important; }',
        /* (With player.js theme.css draws the pane: a filter on the controls would catch the buttons in the middle of the picture) */
        'html.jf-glass:not(.jf-player) .videoOsdBottom .osdControls { box-sizing: border-box; width: auto; margin: 0 16px 16px; padding: 10px 18px 6px; border-radius: 24px; }',
        'html.jf-glass:not(.jf-player) .osdHeader .videoOsd-appBar { margin: 8px 12px 0; border-radius: 24px; }',
        'html.jf-glass:not(.jf-player) :is(.videoOsdBottom .osdControls, .osdHeader .videoOsd-appBar) {',
        '  background: rgba(24, 24, 37, 0.55) !important; -webkit-backdrop-filter: blur(14px) saturate(1.6); backdrop-filter: blur(14px) saturate(1.6);',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.12), 0 6px 24px rgba(0, 0, 0, 0.35);',
        '}',
        /* Dialogs: one sheet of frosted glass, head and foot too. (Those that fill a phone keep their square corners.) */
        'html.jf-glass .dialog.dialog.dialog:not(.actionSheet), html.jf-glass .MuiDialog-paper.MuiDialog-paper {',
        '  background: rgba(24, 24, 37, 0.55) !important; border: 0 !important;',
        '  -webkit-backdrop-filter: blur(20px) saturate(1.5) !important; backdrop-filter: blur(20px) saturate(1.5) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        'html.jf-glass:not(.layout-mobile) .dialog.dialog.dialog:not(.actionSheet, .dialog-fullscreen), html.jf-glass:not(.layout-mobile) .MuiDialog-paper.MuiDialog-paper { border-radius: 24px !important; }',
        'html.jf-glass .dialog .formDialogHeader.formDialogHeader, html.jf-glass .dialog .formDialogFooter.formDialogFooter {',
        '  background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; box-shadow: none !important;',
        '}',
        /* With glass in them */
        'html.jf-glass :is(.dialog, .MuiPaper-root).jf-glass-sheet.jf-glass-sheet.jf-glass-sheet.jf-glass-sheet {',
        '  background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '  isolation: isolate; opacity: 1 !important; will-change: auto !important; border-radius: 24px !important; border: 0 !important; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45) !important;',
        '}',
        '.jf-still { position: sticky; top: 0; left: 0; flex: none; align-self: flex-start; width: 0; height: 0; z-index: -1; pointer-events: none; }',
        '.jf-still > div { position: absolute; top: 0; left: 0; border-radius: 24px; }',
        /* (Without WebGL) */
        '.jf-still > div:not([data-glass-ready]) { background: rgba(24, 24, 37, 0.55); -webkit-backdrop-filter: blur(20px) saturate(1.5); backdrop-filter: blur(20px) saturate(1.5); }',
        '.MuiPopover-root[aria-hidden="true"] .jf-still { display: none; }',
        /* Jellyfin's own menu while the docs' glass menu stands in for it: never shown, whatever else says so */
        'html .jf-lab-hidden.jf-lab-hidden.MuiMenu-root > .MuiPaper-root.MuiPaper-root.MuiPaper-root.MuiPaper-root.MuiPaper-root, html .jf-lab-hidden.jf-lab-hidden:is(.dialogContainer, .dialogBackdrop).jf-lab-hidden { opacity: 0 !important; pointer-events: none !important; }',
        /* Cards: always styled like this, so nothing changes shape while the mouse is on one. Only the card under the mouse
           has glass. */
        CARD + '{ background: rgba(0, 0, 0, 0.2) !important; }',
        CARD + '> .cardOverlayFab-primary {',
        '  width: 48px !important; height: 48px !important; padding: 0 !important; top: 50% !important;',
        '  border-radius: 999px !important; background: transparent !important; transition: none !important; overflow: visible !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important; box-shadow: none !important;',
        '}',
        /* The same for the card in use. (After a moment, so that it does not flash before the glass.) */
        CARD.replace('.card.card.card', '.card.card.card:is(:hover, :focus-within)') + '> :is(.cardOverlayFab-primary, .cardOverlayButton-br, .remove-continue-button.remove-continue-button):not([data-glass-ready]) {',
        FROSTED,
        '  transition: background-color 0s 0.25s, box-shadow 0s 0.25s, backdrop-filter 0s 0.25s !important;',
        '}',
        CARD + '> .cardOverlayFab-primary:hover { transform: translate(-50%, -50%) !important; }',
        CARD + '> .cardOverlayButton-br {',
        '  z-index: 2; box-sizing: border-box; height: 32px; padding: 2px; border-radius: 999px;',
        '  left: 50% !important; right: auto !important; bottom: 10px !important; transform: translateX(-50%); box-shadow: none !important;',
        '  background: transparent !important;',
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
        /* The poster of a library page stands in a box without a height, which the glass passes over when it looks behind itself */
        'html.jf-glass .cardImageContainer > div:has(> img) { position: absolute; inset: 0; }',
        /* The bar hangs a little lower as glass */
        'html.jf-glass .libraryPage .padded-bottom-page { padding-top: 12px; }',
        /* The top bar's lenses. No blend mode in them, and no partly transparent parent: it would blind them. */
        '.jf-plate.jf-plate { position: absolute !important; inset: 0; z-index: -1; pointer-events: none; margin: 0; }',
        '.jf-plate .ql-content { display: none; }',
        /* Jellyfin keeps its closed menus in the page */
        '.MuiPopover-root[aria-hidden="true"] .jf-plate { display: none; }',
        /* Some browsers let the lens show past its round ends */
        '.jf-plate > .ql-lens { clip-path: inset(0 round 999px); }',
        '.jf-plate-bar > .ql-lens { clip-path: inset(0 round 24px); }',
        '.layout-tv .jf-plate-bar > .ql-lens { clip-path: inset(0 round 999px); }',
        /* A hairline of light on the edge */
        '.jf-plate::before {',
        '  content: ""; position: absolute; inset: 0; border-radius: inherit;',
        '  box-shadow: inset 0.5px 1px 0.5px rgba(255, 255, 255, 0.6), inset -0.5px -1px 0.5px rgba(255, 255, 255, 0.3), inset 0 0 0 0.5px rgba(255, 255, 255, 0.2);',
        '}'
    ].join('\n');
    document.head.appendChild(style);

    function chosen(key) {
        try { return localStorage.getItem(key) === '1'; } catch (e) { return false; }
    }

    function wanted() { return chosen(KEY); }
    function experimental() { return wanted() && chosen(LAB) && !labFailed; }

    function supported() {
        return (root.classList.contains('layout-desktop') || root.classList.contains('layout-mobile') || isTv())
            && !!window.WebGL2RenderingContext;
    }

    function isTv() { return root.classList.contains('layout-tv'); }

    function touch() {
        return !isTv() && (root.classList.contains('layout-mobile')
            || !window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    }

    /* The TV layout has Jellyfin's older header: the capsule of buttons on the right, and the tabs */
    function header() {
        return isTv() ? document.querySelector('.skinHeader .headerRight') : document.querySelector('#reactRoot header.MuiAppBar-root');
    }

    function tvBar() {
        var offs = Array.prototype.map.call(document.querySelectorAll('.skinHeader :is(.headerRight, .headerTabs)'), function (el) {
            return window.__jfGlassMount.bar(el);
        });
        return function () { offs.forEach(function (off) { off(); }); };
    }

    /* Each file once, however often it is asked for while it is still on its way. One that failed may be tried again. */
    function load(file) {
        if (!loads[file]) {
            loads[file] = new Promise(function (resolve, reject) {
                var s = document.createElement('script');
                s.src = BASE + file;
                s.onload = resolve;
                s.onerror = function () { delete loads[file]; s.remove(); reject(new Error(file)); };
                document.head.appendChild(s);
            });
        }
        return loads[file];
    }

    function loadEngine() {
        if (experimental()) return load('lab.js').catch(function () { labFailed = true; return loadEngine(); });
        /* (One engine is enough: lab.js holds everything engine.js does) */
        return window.__jfGlassMount ? Promise.resolve() : load('engine.js');
    }

    function stop() {
        if (window.__jfGlassLab) window.__jfGlassLab.stop();
        if (window.__jfGlassMount && window.__jfGlassMount.menus) window.__jfGlassMount.menus.stop();
        root.classList.remove('jf-glass', 'jf-glass-touch');
        clearCard();
        clearButtons();
        clearSmall();
        menus.forEach(function (off, el) { off(); el.classList.remove('jf-glass-sheet'); });
        menus.clear();
        if (unmount) unmount();
        unmount = null;
        clearPanels();
        host = null;
    }

    function update() {
        var bar = header();
        if (!wanted() || !supported() || failed || !bar) { stop(); return; }
        if (bar === host && (!experimental() || window.__jfGlassLab)) {
            root.classList.add('jf-glass');
            dressButtons();
            dressPanels();
            dressLab();
            return;
        }
        loadEngine().then(function () {
            if (!wanted() || !bar.isConnected) return;
            /* (Asked for more than once while it was loading) */
            if (bar === host && dressedBy === window.__jfGlassMount) { dressLab(); return; }
            stop();
            host = bar;
            dressedBy = window.__jfGlassMount;
            root.classList.add('jf-glass');
            root.classList.toggle('jf-glass-touch', touch());
            unmount = isTv() ? tvBar() : touch() ? null : window.__jfGlassMount.bar(bar);
            dressButtons();
            dressLab();
            lookAround();
        }, function () { failed = true; });
    }

    function dressLab() {
        /* The docs' glass menu draws from a copy of the page with every frame while it opens: too slow for every day, so
           only in the experimental glass. Otherwise menus are frosted glass that swells out of the button. */
        var docs = window.__jfGlassMount && window.__jfGlassMount.menus;
        if (docs) { if (experimental()) docs.start(); else docs.stop(); }
        if (!window.__jfGlassLab) return;
        if (experimental()) window.__jfGlassLab.start(); else window.__jfGlassLab.stop();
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
        /* Jellyfin keeps its newer menus in the page and only shows them again: they unfold at once */
        if (host && changes.some(function (c) { return c.target.matches('.MuiPopover-root'); })) dressMenus();
    }).observe(document.body, { subtree: true, attributeFilter: ['class', 'aria-hidden'] });

    /* A pressed button is squeezed and springs back, and its neighbours give way like drops on a surface */
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.addEventListener('click', function (e) {
        var pressed = host && e.target.closest && e.target.closest('.jf-glass-round, .jf-glass-main, .cardOverlayButton-br > .cardOverlayButton, .cardOverlayButton-br.cardOverlayButton');
        if (!pressed || calm.matches || !pressed.matches('.mainDetailButtons > *, .button-container > *, .cardOverlayButton-br > *, .cardOverlayButton-br')) return;
        /* The experimental glass keeps to what its library does by itself */
        if (experimental()) {
            var lens = pressed.closest('[data-glass-host]');
            if (lens) lens.dispatchEvent(new Event('jf-pulse'));
            return;
        }
        var all = pressed.matches('.cardOverlayButton-br') ? [pressed] :
            Array.prototype.filter.call(pressed.parentElement.children, function (el) { return el.offsetWidth; });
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

    /* The menus that open over the page */
    var menus = new Map();
    /* Menus and dialogs. They may scroll as a whole. */
    var SHEET = '.dialogContainer > .dialog, .MuiDialog-paper, .MuiPopover-paper';

    /* What was pressed last: menus and dialogs grow out of it */
    var from = null;
    function pressed(e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        var el = e.target.closest && e.target.closest('button, a, select, [role="button"]');
        var r = el && e.type !== 'contextmenu' && el.getBoundingClientRect();
        /* (A wide row is no button to grow out of: the finger is) */
        from = r && r.width && r.width < 420 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }
            : e.type === 'keydown' ? null : { x: e.clientX, y: e.clientY, w: 32, h: 32 };
    }
    ['pointerdown', 'contextmenu', 'keydown'].forEach(function (type) { document.addEventListener(type, pressed, true); });

    var unfolded = new WeakSet();
    /* Every menu and dialog opens the same way: it swells out of the button that was pressed */
    function unfold(el) {
        var shown = el.offsetWidth && !el.closest('[aria-hidden="true"]');
        if (!shown) { unfolded.delete(el); return; }
        if (unfolded.has(el)) return;
        unfolded.add(el);
        if (calm.matches || !from || !el.animate || el.offsetWidth > innerWidth * 0.95) return;
        /* (Where it will lie, without the page's own way of opening it) */
        var own = [el.style.transition, el.style.transform];
        el.style.transition = 'none';
        el.style.transform = 'none';
        var r = el.getBoundingClientRect();
        el.style.transform = own[1];
        el.style.transition = own[0];
        var least = el.matches('.actionSheet, .MuiPopover-paper') ? 0.12 : 0.4;
        var spring = getComputedStyle(root).getPropertyValue('--jf-spring').trim() || 'ease-out';
        var small = 'scale(' + Math.max(least, Math.min(1, from.w / r.width)) + ', ' + Math.max(least, Math.min(1, from.h / r.height)) + ')';
        var origin = (from.x - r.left) + 'px ' + (from.y - r.top) + 'px';
        el.animate([{ transform: small, transformOrigin: origin }, { transform: 'none', transformOrigin: origin }], { duration: 480, easing: spring })
            .finished.then(function () {
                var pane = el.querySelector('.jf-still > div');
                if (pane) pane.dispatchEvent(new Event('glass-measure'));
            }, function () { /* closed before it was open */ });
    }

    /* Whether the docs' glass menu draws it (glass/src/menus.tsx) */
    function takes(el) { return !!(window.__jfGlassMount && window.__jfGlassMount.menus && window.__jfGlassMount.menus.takes(el)); }

    function dressMenus() {
        /* A menu that the docs' glass menu took over once it had its entries (plugins add theirs late): no glass of its own,
           which would show it next to the docs' menu */
        menus.forEach(function (off, el) {
            if (!takes(el)) return;
            off();
            el.classList.remove('jf-glass-sheet');
            menus.delete(el);
        });
        document.querySelectorAll(SHEET).forEach(function (el) {
            if (!takes(el)) unfold(el);
        });
        if (touch()) return;
        /* (The experimental glass draws menus itself) */
        document.querySelectorAll(SHEET).forEach(function (el) {
            /* (Menus are frosted by CSS alone: see dressLab) */
            if (menus.has(el) || !el.offsetWidth || takes(el) || el.matches('.actionSheet, .MuiMenu-paper')) return;
            el.classList.add('jf-glass-sheet');
            menus.set(el, window.__jfGlassMount.sheet(el));
        });
    }

    /* The buttons' glass on what comes and goes with the page: the bar that shows what is playing (with touch it is frosted
       by CSS alone), and on a TV Back and Home. The page scrolls under them, and copying it with every frame made that
       slow. So while something scrolls they are frosted, and glass again once it rests. */
    var PANELS = { desktop: '.nowPlayingBar:not(.hide)', tv: '.skinHeader:not(.osdHeader) .headerLeft > :is(.headerBackButton, .headerHomeButton):not(.hide)' };
    var panels = new Map();

    function clearPanels() {
        panels.forEach(function (off) { off(); });
        panels.clear();
    }

    var resting = 0;
    function rest() {
        clearTimeout(resting);
        resting = setTimeout(dressPanels, 200);
    }

    function dressPanels() {
        /* (Over a film Back is only frosted, like the player's controls) */
        panels.forEach(function (off, el) { if (!el.isConnected || !el.matches(PANELS[isTv() ? 'tv' : 'desktop'])) { off(); panels.delete(el); } });
        if (!host || touch()) return;
        if (performance.now() - scrolled < 180) { rest(); return; }
        document.querySelectorAll(PANELS[isTv() ? 'tv' : 'desktop']).forEach(function (el) {
            if (!panels.has(el) && el.offsetWidth) panels.set(el, window.__jfGlassMount.button(el, isTv() ? 'round' : 'panel'));
        });
    }

    function lookAround() {
        if (!host || !window.__jfGlassMount) return;
        dressMenus();
        dressPanels();
        findSmall();
    }

    /* The small glass on the cards. Only what is in view, or nearly, has a lens. New ones are made one per frame and
       never while something scrolls; until then they look like tinted glass. */
    var known = new Set();
    var due = new Set();
    var small = new Map();
    var near = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (e.isIntersecting) due.add(e.target);
            else { due.delete(e.target); dropSmall(e.target); }
        });
        work();
    }, { rootMargin: '250px 100px' });
    var working = 0;
    var scrolled = -1000;

    function dropSmall(el) {
        var off = small.get(el);
        if (off) off();
        small.delete(el);
    }

    function clearSmall() {
        near.disconnect();
        small.forEach(function (off) { off(); });
        small.clear();
        known.clear();
        due.clear();
    }

    function findSmall() {
        known.forEach(function (el) {
            if (el.isConnected) return;
            near.unobserve(el);
            dropSmall(el);
            due.delete(el);
            known.delete(el);
        });
        document.querySelectorAll(BADGE + ', ' + PHONE_BUTTON).forEach(function (el) {
            if (known.has(el)) return;
            known.add(el);
            near.observe(el);
        });
    }

    function work() {
        if (!working && due.size) working = requestAnimationFrame(next);
    }

    function next(now) {
        working = 0;
        if (!host) return;
        if (now - scrolled < 160) { working = requestAnimationFrame(next); return; }
        var el = due.values().next().value;
        due.delete(el);
        if (el && el.isConnected && !small.has(el)) small.set(el, window.__jfGlassMount.button(el, el.matches('.cardOverlayButton') ? 'small' : 'badge'));
        work();
    }

    document.addEventListener('scroll', function () {
        scrolled = performance.now();
        if (panels.size) { clearPanels(); rest(); }
    }, { passive: true, capture: true });

    /* A poster that comes in after its glass */
    function posterIn(e) {
        var box = small.size && e.target.closest && e.target.closest('.card');
        if (box) box.querySelectorAll('[data-glass-host]').forEach(function (el) { if (small.has(el)) el.dispatchEvent(new Event('glass-measure')); });
    }
    document.addEventListener('load', posterIn, true);
    document.addEventListener('animationend', posterIn, true);

    var looking = 0;
    new MutationObserver(function (changes) {
        if (!host) return;
        menus.forEach(function (off, el) { if (!el.isConnected) { off(); menus.delete(el); } });
        if (changes.some(function (c) { return c.addedNodes.length && (c.target === document.body || c.target.matches('.dialogContainer')); })) dressMenus();
        if (!looking) looking = setTimeout(function () { looking = 0; lookAround(); }, 300);
    }).observe(document.body, { subtree: true, childList: true });

    /* The hovered card: only one at a time has lenses */
    var card = null;
    var cardOff = null;

    function clearCard() {
        if (cardOff) cardOff();
        cardOff = card = null;
    }

    function dressCard(next) {
        if (next === card) return;
        clearCard();
        if (!next || !host || touch() || isTv()) return;
        card = next;
        cardOff = window.__jfGlassMount.card(
            next.querySelector('.cardOverlayContainer > .cardOverlayFab-primary'),
            next.querySelector('.cardOverlayContainer > .cardOverlayButton-br'),
            next.querySelector('.cardOverlayContainer > .remove-continue-button'));
    }

    document.addEventListener('mouseover', function (e) {
        var next = e.target.closest ? e.target.closest('.card') : null;
        /* (The page scrolls along with the keyboard, under a mouse that rests beside the cards.) */
        if (!next && card && card.querySelector(':focus-visible')) return;
        dressCard(next);
    }, { passive: true });
    /* The keyboard shows a card's buttons too */
    document.addEventListener('focusin', function (e) {
        if (e.target.matches('.card :focus-visible')) dressCard(e.target.closest('.card'));
    });
    document.addEventListener('focusout', function (e) {
        if (card && card.contains(e.target) && !card.contains(e.relatedTarget) && !card.matches(':hover')) clearCard();
    });
    document.documentElement.addEventListener('mouseleave', clearCard);

    /* The switch on the user settings menu, not on the pages below it */
    function addSwitch() {
        var section = document.querySelector('#myPreferencesMenuPage:not(.hide) .verticalSection');
        if (!section || section.querySelector('.jfGlassSwitch') || !supported()) return;
        var lab;
        function add(key, name, icon, changed) {
            var row = document.createElement('a');
            row.className = 'emby-button listItem-border jfGlassSwitch';
            row.href = '#';
            row.style.cssText = 'display:block;margin:0;padding:0';
            row.setAttribute('role', 'switch');
            row.innerHTML = '<div class="listItem"><span class="material-icons listItemIcon listItemIcon-transparent ' + icon + '" aria-hidden="true"></span>'
                + '<div class="listItemBody"><div class="listItemBodyText"></div></div></div>';
            var text = row.querySelector('.listItemBodyText');
            function label() {
                text.textContent = name;
                row.setAttribute('aria-checked', String(chosen(key)));
            }
            row.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                try { localStorage.setItem(key, chosen(key) ? '0' : '1'); } catch (err) { /* storage blocked: stays off */ }
                failed = labFailed = false;
                label();
                changed(row);
            });
            label();
            section.appendChild(row);
            return row;
        }
        function showLab() { lab.style.display = wanted() ? 'block' : 'none'; }
        add(KEY, 'Liquid Glass', 'water_drop', function () { showLab(); update(); });
        lab = add(LAB, 'Liquid Glass, experimental', 'science', function (row) {
            if (!experimental()) { update(); return; }
            /* lab.js holds a whole engine of its own. Two engines on one page draw every menu twice, or not at all: the page
               starts again with lab.js alone. */
            if (window.__jfGlassMount && !window.__jfGlassLab) { location.reload(); return; }
            loadEngine().then(function () { if (window.__jfGlassLab) window.__jfGlassLab.sweep(row, update); else update(); }, update);
        });
        showLab();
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
        ['../theme.css', '../title-page.js', '../poster-warm.js', '../extras.js', '../request.js', '../report.js', '../invite.js', '../on-the-way.js', '../title-window.js', '../phone-bar.js', '../player.js', '../moves.js', '../kept.js', 'glass.js'].concat(Object.keys(loads)).forEach(function (file) {
            fetch(new URL(file, BASE), { cache: 'no-cache' }).catch(function () { /* offline: keep the old one */ });
        });
    }, 5000);
}());
