/* =====================================================================================================================
   CARD HOVER GROW (companion to the CSS block "CARD HOVER GROW v3")
   - Decides the hovered card from the cards' ORIGINAL positions, so moving cards can never steal the hover (no shaking).
   - Hover intent: a card only grows once the mouse settles on it; fast sweeps across a row do nothing.
   - Finds every container that clips the row and gives exactly those the extra room.
   Desktop with mouse only.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__cardHoverGrow) return;
    window.__cardHoverGrow = true;

    var ENTER_DELAY = 60;    // ms the mouse has to rest on a card before it grows
    var SWITCH_DELAY = 0;   // ms when moving from one grown card to the next
    var LEAVE_DELAY = 90;    // ms before the row resets after the mouse left it
    var MAX_WAIT = 180;      // ms after which a card grows even if the mouse is still gliding slowly over it
    var SLOW_SPEED = 450;    // px/s: below this the mouse counts as "gliding", above it as "sweeping past"
    var MOVE_TOLERANCE = 14; // px of movement still counted as "resting"

    var mq = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;

    var active = null, activeRow = null;
    var pending, pendingSince = 0, timer = 0, sx = 0, sy = 0;
    var lx = -1, ly = -1, lt = null, raf = 0;
    var px = -1, py = -1, pt = 0, speed = 0;   // pointer speed (smoothed)

    function enabled() {
        if (!mq || !mq.matches) return false;
        var h = document.documentElement.classList, b = document.body ? document.body.classList : h;
        return !(h.contains('layout-tv') || h.contains('layout-mobile') || b.contains('layout-tv') || b.contains('layout-mobile'));
    }

    /* Anything that cuts off content: overflow, paint containment, content-visibility, clip-path. */
    function clips(cs) {
        return cs.overflowX !== 'visible' || cs.overflowY !== 'visible' ||
            /paint|strict|content/.test(cs.contain || '') ||
            (cs.contentVisibility && cs.contentVisibility !== 'visible') ||
            (cs.clipPath && cs.clipPath !== 'none');
    }

    var PAGE_LEVEL = '.homeSectionsContainer, .tabContent, .page, .mainAnimatedPage, .mainAnimatedPages, .skinBody, ' +
        '.detailPageContent, .detailPagePrimaryContainer, .detailPageSecondaryContainer';

    /* Give every clipping container above the row extra room (layout-neutral). Page-level containers are never
       resized; if one of them clips by containment, only that containment is lifted. */
    function prepareRow(slider) {
        if (slider.__hcReady) return;
        slider.__hcReady = true;
        slider.classList.add('hc-row');
        var el = slider;
        for (var i = 0; el && el !== document.body && el !== document.documentElement && i < 14; i++) {
            var cs = getComputedStyle(el);
            if (clips(cs)) el.classList.add(el.matches(PAGE_LEVEL) ? 'hc-unclip' : 'hc-room');
            el = el.parentElement;
        }
    }

    function inside(r, x, y) { return x >= r.left && x < r.right && y >= r.top && y < r.bottom; }

    /* Card under (x, y) using untransformed layout positions. */
    function cardAt(slider, x, y) {
        var r = slider.getBoundingClientRect();
        var kids = slider.children;
        for (var i = 0; i < kids.length; i++) {
            var c = kids[i];
            if (!c.classList.contains('card')) continue;
            var left, top;
            if (c.offsetParent === slider) {
                left = r.left + slider.clientLeft + c.offsetLeft;
                top = r.top + slider.clientTop + c.offsetTop;
            } else {
                left = r.left - slider.offsetLeft + c.offsetLeft;
                top = r.top - slider.offsetTop + c.offsetTop;
            }
            if (x >= left && x < left + c.offsetWidth && y >= top && y < top + c.offsetHeight) return c;
        }
        return null;
    }

    function setActive(card) {
        if (active === card) return;
        if (active) active.classList.remove('hc-active');
        if (activeRow && (!card || card.parentElement !== activeRow)) activeRow.classList.remove('hc-has-active');
        active = card;
        activeRow = card ? card.parentElement : null;
        if (card) {
            activeRow.classList.add('hc-has-active');
            card.classList.add('hc-active');
        }
    }

    function commit() {
        clearTimeout(timer);
        var c = pending;
        pending = undefined;
        if (c && !c.isConnected) c = null;
        setActive(c);
    }

    function schedule(cand, x, y) {
        if (cand === active) {                      // already showing the right state
            clearTimeout(timer);
            pending = undefined;
            return;
        }
        var now = performance.now();
        if (cand === pending) {
            var waited = now - pendingSince;
            if (waited >= MAX_WAIT && speed < SLOW_SPEED) { commit(); return; } // gliding slowly: grow anyway
            if (Math.abs(x - sx) <= MOVE_TOLERANCE && Math.abs(y - sy) <= MOVE_TOLERANCE) return; // resting
        } else {
            pending = cand;                          // new candidate
            pendingSince = now;
        }
        // Mouse still travelling: (re)start the rest timer, but never beyond MAX_WAIT.
        clearTimeout(timer);
        sx = x; sy = y;
        var delay = cand ? (active ? SWITCH_DELAY : ENTER_DELAY) : LEAVE_DELAY;
        if (cand) delay = Math.min(delay, Math.max(0, MAX_WAIT - (now - pendingSince)));
        timer = setTimeout(commit, delay);
    }

    function evaluate() {
        raf = 0;
        if (active && !active.isConnected) setActive(null);
        if (!enabled()) { if (active) setActive(null); return; }

        // Keep the grown card while the mouse is anywhere on its enlarged area.
        if (active) {
            var box = active.querySelector('.cardBox') || active;
            if (inside(box.getBoundingClientRect(), lx, ly)) { schedule(active, lx, ly); return; }
        }

        var slider = lt && lt.closest ? lt.closest('.scrollSlider') : null;
        var cand = null;
        if (slider) {
            prepareRow(slider);
            cand = cardAt(slider, lx, ly);
        }
        schedule(cand, lx, ly);
    }

    function queue() { if (!raf) raf = requestAnimationFrame(evaluate); }

    document.addEventListener('mousemove', function (e) {
        lx = e.clientX; ly = e.clientY; lt = e.target;
        var now = performance.now(), dt = now - pt;
        if (px >= 0 && dt > 0 && dt < 200) {
            var v = Math.sqrt((lx - px) * (lx - px) + (ly - py) * (ly - py)) / dt * 1000;
            speed = speed * 0.6 + v * 0.4;
        } else speed = 0;
        px = lx; py = ly; pt = now;
        queue();
    }, { passive: true, capture: true });

    document.addEventListener('mouseout', function (e) {
        if (!e.relatedTarget) { lt = null; lx = ly = -1; queue(); }   // mouse left the window
    }, true);

    // Rows scrolled under a resting mouse: re-check what is under it.
    document.addEventListener('scroll', function () {
        if (lx < 0) return;
        lt = document.elementFromPoint(lx, ly);
        queue();
    }, { passive: true, capture: true });

    function reset() { clearTimeout(timer); pending = undefined; setActive(null); }
    document.addEventListener('viewshow', reset, true);
    window.addEventListener('hashchange', reset);
    window.addEventListener('popstate', reset);
})();
