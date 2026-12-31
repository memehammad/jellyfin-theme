/* =====================================================================================================================
   PLAYER on touch screens. Looks are in theme.css ("PLAYER"), which also puts play and skip in the middle of the picture.
   Tapping twice on the left or right of the picture skips back or ahead, every further tap skips again. It presses
   Jellyfin's own buttons, so the lengths set in the playback settings count. Twice in the middle is still full screen.
   Loaded by glass/glass.js. Works without the glass.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfPlayer) return;
    window.__jfPlayer = true;

    var AGAIN = 300, REST = 650;
    var last = null, run = null, down = null;

    function page() { return document.querySelector('#videoOsdPage:not(.hide)'); }
    function onControl(e) { return !!e.target.closest('button, input, a, .osdControls, .upNextContainer, .skinHeader, .dialogContainer, .dialogBackdrop, .actionSheet, .MuiModal-root'); }
    /* Left and right third of the picture */
    function side(x) { var w = window.innerWidth; return x < w * .36 ? -1 : x > w * .64 ? 1 : 0; }
    function seconds(way) {
        var a = window.ApiClient, user = a && a.getCurrentUserId && a.getCurrentUserId();
        var set = parseInt(localStorage.getItem(user + (way > 0 ? '-skipForwardLength' : '-skipBackLength')), 10);
        return Math.round((set || (way > 0 ? 30000 : 10000)) / 1000);
    }

    function skip(way, x, y) {
        var p = page(), button = p && p.querySelector(way > 0 ? '.btnFastForward' : '.btnRewind');
        if (!button || button.disabled) return;
        button.click();
        if (!run || run.way !== way) {
            if (run) end();
            var box = document.createElement('div');
            box.className = 'jf-skip ' + (way > 0 ? 'jf-ahead' : 'jf-back');
            box.innerHTML = '<i></i><span class="material-icons ' + (way > 0 ? 'fast_forward' : 'fast_rewind') + '" aria-hidden="true"></span><b></b>';
            document.body.appendChild(box);
            run = { way: way, box: box, sum: 0 };
        }
        run.sum += seconds(way);
        run.at = Date.now();
        run.box.lastChild.textContent = run.sum + ' s';
        var r = run.box.getBoundingClientRect(), wave = run.box.firstChild.cloneNode();
        wave.style.left = x - r.left + 'px';
        wave.style.top = y - r.top + 'px';
        run.box.replaceChild(wave, run.box.firstChild);
        clearTimeout(run.timer);
        run.timer = setTimeout(end, REST);
    }
    function end() {
        if (!run) return;
        var box = run.box;
        clearTimeout(run.timer);
        run = null;
        box.classList.add('jf-gone');
        setTimeout(function () { box.remove(); }, 220);
    }

    /* While skipping, further taps are not taps that show or hide the controls */
    window.addEventListener('pointerdown', function (e) {
        down = null;
        if (e.pointerType !== 'touch' || !e.isPrimary || !page() || onControl(e)) return;
        down = { x: e.clientX, y: e.clientY, t: Date.now() };
        if (run && side(e.clientX) === run.way) e.stopPropagation();
    }, true);
    window.addEventListener('pointerup', function (e) {
        var d = down;
        down = null;
        if (!d || !page() || Math.abs(e.clientX - d.x) > 14 || Math.abs(e.clientY - d.y) > 14 || Date.now() - d.t > 350) { last = null; return; }
        var way = side(e.clientX), now = Date.now();
        if (way && (run && run.way === way || last && last.way === way && now - last.t < AGAIN)) {
            last = null;
            skip(way, e.clientX, e.clientY);
        } else last = { way: way, t: now };
    }, true);
    /* A phone reports two taps as a double click too, which would mean full screen */
    document.addEventListener('dblclick', function (e) {
        if (page() && !onControl(e) && run) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener('hashchange', end);
}());
