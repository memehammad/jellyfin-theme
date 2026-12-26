/* =====================================================================================================================
   LIQUID GLASS for Jellyfin (on by default)
   The controls that float over pictures are glass: the top bar, the buttons of the banner, those of a title's page
   (desktop) and those of the card under the mouse. The buttons bend what is behind them at the rim, the bar is frosted.
   Not glass on purpose: badges, and anything on a plain background, where glass shows nothing.

   All of it is CSS that the browser draws itself. Nothing is copied or redrawn by a script, also not while scrolling.
   The bend is an SVG displacement filter, which only Chrome, Edge and other Chromium browsers can use here.
   Safari and Firefox get lightly blurred buttons instead.

   "Liquid Glass" in the user settings menu turns it off, per browser. Not for TVs.
   Look after https://github.com/bilalgursen/liquid-glass
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfGlass) return;
    window.__jfGlass = true;

    var KEY = 'jfThemeGlass';
    var BASE = document.currentScript.src.replace(/[^/]*$/, '');
    var root = document.documentElement;

    /* Tells the Dark Reader extension that this page is already dark. It recoloured the theme, wiped out the lit edges
       of the glass and slowed scrolling down. */
    var lock = document.createElement('meta');
    lock.name = 'darkreader-lock';
    document.head.appendChild(lock);

    var RIM = 'inset 1px 1px 1px -0.5px rgba(255, 255, 255, 0.75), inset -1px -1px 1px -0.5px rgba(255, 255, 255, 0.5), '
        + 'inset 0 0 0 1px rgba(255, 255, 255, 0.14), inset 0 0 8px rgba(255, 255, 255, 0.1), 0 2px 10px rgba(0, 0, 0, 0.28)';
    var CARD = 'html.jf-glass.layout-desktop .card.card.card .cardOverlayContainer ';
    var CARD_HOVER = 'html.jf-glass.layout-desktop .card.card.card:hover .cardOverlayContainer > ';

    var style = document.createElement('style');
    style.textContent = [
        'html.jf-glass div#reactRoot header.MuiAppBar-root.MuiAppBar-root {',
        '  top: 8px !important; left: 12px !important; right: 12px !important; width: auto !important;',
        '  border: 0 !important; border-radius: 24px !important; overflow: visible !important;',
        '  background: rgba(24, 24, 37, 0.42) !important;',
        '  -webkit-backdrop-filter: blur(14px) saturate(1.6) !important; backdrop-filter: blur(14px) saturate(1.6) !important;',
        '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.12), 0 6px 24px rgba(0, 0, 0, 0.35) !important;',
        '}',
        'html.jf-glass.layout-desktop div#reactRoot header.MuiAppBar-root .MuiToolbar-root > .MuiIconButton-root:first-child {',
        '  top: 1px !important; left: 8px !important;',
        '}',
        /* Banner and title page: the round buttons, the arrows, and Play in the accent colour, the main action */
        'html.jf-glass .jf-glass-round.jf-glass-round.jf-glass-round, html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main {',
        '  background: transparent !important; border: 0 !important; opacity: 1 !important; transition: transform 0.2s ease !important;',
        '  -webkit-backdrop-filter: var(--jf-lens) !important; backdrop-filter: var(--jf-lens) !important;',
        '  box-shadow: ' + RIM + ' !important;',
        '}',
        'html.jf-glass .jf-glass-main.jf-glass-main.jf-glass-main { border-radius: 999px !important; background: rgba(var(--accent), 0.42) !important; }',
        'html.jf-glass :is(.jf-glass-round, .jf-glass-main), html.jf-glass :is(.jf-glass-round, .jf-glass-main)::before,',
        'html.jf-glass .detailButton.detailButton.jf-glass-main.jf-glass-main::after,',
        'html.jf-glass .mainDetailButtons :is(.jf-glass-round, .jf-glass-main) .detailButton-icon.detailButton-icon.detailButton-icon {',
        '  color: #fff !important; text-shadow: 0 0 3px rgba(0, 0, 0, 0.55), 0 1px 6px rgba(0, 0, 0, 0.45) !important;',
        '}',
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
        /* Cards: always styled like this, so nothing changes shape while the mouse is on one.
           Only the card under the mouse bends its picture: hundreds of invisible lenses would slow the page down. */
        CARD + '{ background: rgba(0, 0, 0, 0.2) !important; }',
        CARD + '> .cardOverlayFab-primary {',
        '  width: 48px !important; height: 48px !important; padding: 0 !important; top: 50% !important;',
        '  border-radius: 999px !important; background: transparent !important; transition: none !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important; box-shadow: ' + RIM + ' !important;',
        '}',
        CARD + '> .cardOverlayFab-primary:hover { transform: translate(-50%, -50%) !important; }',
        CARD + '> .cardOverlayButton-br {',
        '  z-index: 2; box-sizing: border-box; height: 32px; padding: 2px; border-radius: 999px;',
        '  left: 50% !important; right: auto !important; bottom: 10px !important; transform: translateX(-50%); box-shadow: ' + RIM + ';',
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
        CARD_HOVER + ':is(.cardOverlayFab-primary, .cardOverlayButton-br) {',
        '  -webkit-backdrop-filter: var(--jf-lens) !important; backdrop-filter: var(--jf-lens) !important;',
        '}'
    ].join('\n');
    document.head.appendChild(style);

    function wanted() {
        try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; }
    }

    function supported() {
        return root.classList.contains('layout-desktop') || root.classList.contains('layout-mobile');
    }

    /* ---------- the lens ---------- */
    var BENDS = !!(window.chrome || navigator.userAgentData);
    var svg = null;
    var lenses = {};

    /* A picture that tells the filter where to look for each pixel: red is left and right, green is up and down,
       grey is "straight through". Only a band along the rim of the pill looks elsewhere, towards the middle. */
    function lensMap(w, h) {
        var c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        var g = c.getContext('2d');
        var img = g.createImageData(w, h);
        var r = Math.min(w, h) / 2;
        var band = r * 0.6;
        for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
                var px = x + 0.5, py = y + 0.5;
                var dx = px - Math.max(r, Math.min(w - r, px));
                var dy = py - Math.max(r, Math.min(h - r, py));
                var far = Math.sqrt(dx * dx + dy * dy) || 1;
                var f = Math.max(0, Math.min(1, 1 - (r - far) / band));
                var i = (y * w + x) * 4;
                img.data[i] = 128 - 127 * f * f * dx / far;
                img.data[i + 1] = 128 - 127 * f * f * dy / far;
                img.data[i + 2] = 128;
                img.data[i + 3] = 255;
            }
        }
        g.putImageData(img, 0, 0);
        return c.toDataURL();
    }

    function lens(w, h, blur) {
        if (!BENDS) return 'blur(4px) saturate(1.3)';
        var id = 'jf-lens-' + w + 'x' + h;
        if (!lenses[id]) {
            lenses[id] = true;
            if (!svg) {
                svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('aria-hidden', 'true');
                svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
                document.body.appendChild(svg);
            }
            var size = 'x="0" y="0" width="' + w + '" height="' + h + '"';
            svg.insertAdjacentHTML('beforeend',
                '<filter id="' + id + '" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" ' + size + '>'
                + '<feImage href="' + lensMap(w, h) + '" result="map" preserveAspectRatio="none" ' + size + '/>'
                + '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="' + Math.round(Math.min(w, h) * 0.8) + '"/>'
                + '</filter>');
        }
        return 'url(#' + id + ')' + (blur ? ' blur(' + blur + 'px)' : '') + ' saturate(1.15)';
    }

    function grind(el, blur) {
        var w = el.offsetWidth, h = el.offsetHeight;
        if (w && h) el.style.setProperty('--jf-lens', lens(w, h, blur));
    }

    /* ---------- where it goes ---------- */
    var BANNER = '.slide .button-container > button, #slides-container .arrow';
    var TITLE = '.itemDetailPage:not(.hide) .mainDetailButtons > .detailButton';
    var on = false;

    /* On phones a title's buttons lie below the picture, on plain ground. */
    function dressButtons() {
        document.querySelectorAll(root.classList.contains('layout-mobile') ? BANNER : BANNER + ', ' + TITLE).forEach(function (el) {
            el.classList.add(el.classList.contains('btnPlay') ? 'jf-glass-main' : 'jf-glass-round');
            grind(el);
        });
    }

    function update() {
        on = wanted() && supported();
        root.classList.toggle('jf-glass', on);
        if (on) dressButtons();
        else document.querySelectorAll('.jf-glass-round, .jf-glass-main').forEach(function (el) { el.classList.remove('jf-glass-round', 'jf-glass-main'); });
    }

    new MutationObserver(function (changes) {
        if (on && changes.some(function (c) { return c.target.matches('.slide, .itemDetailPage, .mainDetailButtons > .detailButton:not(.jf-glass-round, .jf-glass-main)'); })) dressButtons();
    }).observe(document.body, { subtree: true, attributeFilter: ['class'] });

    var card = null;
    document.addEventListener('mouseover', function (e) {
        var next = on && e.target.closest ? e.target.closest('.card') : null;
        if (next === card) return;
        card = next;
        if (!card) return;
        var play = card.querySelector('.cardOverlayContainer > .cardOverlayFab-primary');
        var row = card.querySelector('.cardOverlayContainer > .cardOverlayButton-br');
        if (play) grind(play);
        if (row) grind(row, 2);                 /* softened: it lies over titles printed on posters */
    }, { passive: true });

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
            try { localStorage.setItem(KEY, wanted() ? '0' : '1'); } catch (err) { /* storage blocked: stays on */ }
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
        ['../theme.css', 'glass.js'].forEach(function (file) {
            fetch(new URL(file, BASE), { cache: 'no-cache' }).catch(function () { /* offline: keep the old one */ });
        });
    }, 5000);
}());
