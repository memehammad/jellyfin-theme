/* =====================================================================================================================
   LIQUID GLASS for Jellyfin (optional, off by default)
   Adds a switch to the user settings page. While it is on, the top bar and the buttons of the
   hovered card are glass that bends what is behind it.
   The choice is stored per browser. The engine (glass/engine.js) is only downloaded when the switch is on.
   Glass by Bilal Gürsen, MIT: https://github.com/bilalgursen/liquid-glass
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfGlass) return;
    window.__jfGlass = true;

    var KEY = 'jfThemeGlass';
    var BASE = document.currentScript.src.replace(/[^/]*$/, '');
    var root = document.documentElement;
    var unmount = null;
    var host = null;
    var engine = null;
    var failed = false;

    var style = document.createElement('style');
    style.textContent = [
        'html.jf-glass div#reactRoot header.MuiAppBar-root.MuiAppBar-root {',
        '  top: 8px !important; left: 12px !important; right: 12px !important; width: auto !important;',
        '  border: 0 !important; border-radius: 24px !important; overflow: visible !important;',
        '  background: transparent !important; box-shadow: none !important;',
        '  -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '}',
        'html.jf-glass div#reactRoot header.MuiAppBar-root .MuiToolbar-root > .MuiIconButton-root:first-child {',
        '  top: 9px !important; left: 20px !important;',
        '}',
        /* hovered card: less dimming, and the glass replaces the dark circles */
        '.card.card.jf-glass-card .cardOverlayContainer { background: rgba(0, 0, 0, 0.2) !important; }',
        '.card.card.jf-glass-card .cardOverlayFab-primary { overflow: visible !important; }',
        '.card.card.jf-glass-card .cardOverlayButton-br { z-index: 1; border-radius: 999px; right: 6px !important; bottom: 6px !important; }',
        '.card.card.jf-glass-card .cardOverlayFab-primary,',
        '.card.card.jf-glass-card .cardOverlayFab-primary .cardOverlayButtonIcon,',
        '.card.card.jf-glass-card .cardOverlayButton-br .cardOverlayButtonIcon {',
        '  background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
        '  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7));',
        '}'
    ].join('\n');
    document.head.appendChild(style);

    function wanted() {
        try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
    }

    /* Desktop layout with a mouse only: phones and TVs are too slow for it. */
    function supported() {
        return root.classList.contains('layout-desktop')
            && window.matchMedia('(hover: hover) and (pointer: fine)').matches
            && !!window.WebGL2RenderingContext;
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
        root.classList.remove('jf-glass');
        clearCard();
        if (unmount) unmount();
        unmount = null;
        host = null;
    }

    function update() {
        var bar = document.querySelector('#reactRoot header.MuiAppBar-root');
        if (!wanted() || !supported() || failed || !bar) { stop(); return; }
        if (bar === host) return;
        loadEngine().then(function () {
            if (!wanted() || !bar.isConnected || bar === host) return;
            stop();
            host = bar;
            root.classList.add('jf-glass');
            unmount = window.__jfGlassMount(bar, 'bar');
        }, function () { failed = true; });
    }

    /* The hovered card: only one at a time has glass, and it goes when the mouse leaves */
    var card = null;
    var cardOff = [];
    var cardTimer = 0;

    function clearCard() {
        clearTimeout(cardTimer);
        cardOff.forEach(function (off) { off(); });
        cardOff = [];
        if (card) card.classList.remove('jf-glass-card');
        card = null;
    }

    document.addEventListener('mouseover', function (e) {
        var next = e.target.closest ? e.target.closest('.card') : null;
        if (next === card) return;
        clearCard();
        if (!next || !host || !window.__jfGlassMount) return;
        card = next;
        cardTimer = setTimeout(function () {                    /* not for cards the mouse only passes */
            if (!next.isConnected) return;
            var play = next.querySelector('.cardOverlayContainer > .cardOverlayFab-primary');
            var row = next.querySelector('.cardOverlayContainer > .cardOverlayButton-br');
            if (!play && !row) return;
            next.classList.add('jf-glass-card');
            if (play) cardOff.push(window.__jfGlassMount(play, 'play'));
            if (row && row.offsetWidth) cardOff.push(window.__jfGlassMount(row, 'row'));
        }, 80);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', clearCard);

    /* The switch on the user settings page */
    function addSwitch() {
        var section = document.querySelector('.userPreferencesPage:not(.hide) .verticalSection');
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
}());
